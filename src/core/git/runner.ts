import { spawn } from 'node:child_process'

export class GitError extends Error {
  constructor(
    message: string,
    readonly args: readonly string[],
    readonly exitCode: number | null,
    readonly stderr: string,
  ) {
    super(message)
    this.name = 'GitError'
  }
}

export interface RunOptions {
  /** Exit codes treated as success (default `[0]`). */
  readonly okExitCodes?: readonly number[]
  /** Written to stdin, then stdin is closed. */
  readonly stdin?: string
  /** Extra environment variables. */
  readonly env?: Readonly<Record<string, string>>
}

/**
 * Settings forced on every invocation so user/repo config can't change the
 * output format we parse (colors, quoting, prefixes are handled per command).
 */
const FORCED_CONFIG = ['-c', 'core.quotePath=false', '-c', 'color.ui=false', '-c', 'log.showSignature=false']

/**
 * Runs git in a fixed working directory. Read-only by convention: this app
 * never issues commands that modify the repository.
 */
export class GitRunner {
  constructor(
    readonly cwd: string,
    private readonly gitBinary: string,
  ) {}

  async text(args: readonly string[], options: RunOptions = {}): Promise<string> {
    return (await this.buffer(args, options)).toString('utf8')
  }

  buffer(args: readonly string[], options: RunOptions = {}): Promise<Buffer> {
    const okExitCodes = options.okExitCodes ?? [0]
    const fullArgs = [...FORCED_CONFIG, ...args]

    return new Promise((resolve, reject) => {
      const child = spawn(this.gitBinary, fullArgs, {
        cwd: this.cwd,
        env: {
          ...process.env,
          // Never take locks (e.g. refreshing the index) — we're a passive viewer.
          GIT_OPTIONAL_LOCKS: '0',
          GIT_TERMINAL_PROMPT: '0',
          LC_ALL: 'C',
          ...options.env,
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      })

      const stdout: Buffer[] = []
      const stderr: Buffer[] = []
      child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk))
      child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk))
      child.on('error', (error) => reject(new GitError(`Failed to run git: ${error.message}`, args, null, '')))
      child.on('close', (code) => {
        if (code !== null && okExitCodes.includes(code)) {
          resolve(Buffer.concat(stdout))
          return
        }
        const err = Buffer.concat(stderr).toString('utf8').trim()
        reject(new GitError(err || `git ${args[0] ?? ''} exited with code ${code}`, args, code, err))
      })

      child.stdin.end(options.stdin ?? '')
    })
  }
}
