# Easy Git Diff

A read-only Mac app that shows everything a branch changes, laid out like the **Files changed** tab of a GitHub pull request. It works with any repository on your machine, and you don't need to push anything.

![Reviewing a branch in Easy Git Diff](docs/screenshots/diff.png)

## Setup

You need a Mac, [Node.js](https://nodejs.org) (tested on Node 24) and `git` (Homebrew, the Xcode Command Line Tools, or anything else on your `PATH`).

```sh
git clone https://github.com/Krevalz/easy-git-diff.git
cd easy-git-diff
npm i
npm run dist
```

`npm run dist` builds the app into the `dist` folder:

- Apple Silicon: `dist/mac-arm64/Easy Git Diff.app`
- Intel: `dist/mac/Easy Git Diff.app`

### Opening the app

Either:

- **Double-click the app** inside `dist/mac-arm64/` (or `dist/mac/`), or
- **Wait a minute, then use Spotlight.** It takes macOS a little while to index a new app. After that, press `⌘ Space` and type **Easy Git Diff**.

<img src="docs/screenshots/spotlight.png" alt="Easy Git Diff in Spotlight search" width="560">

### Should I move it to Applications?

**We recommend leaving it in `dist`.** Each `npm run dist` rebuilds the app in the same place, so Spotlight keeps showing one up-to-date **Easy Git Diff**.

If you copy it to `/Applications` and then run `npm run dist` again, you'll have two copies, and Spotlight will show two **Easy Git Diff** results. Only move it to Applications if you don't plan to rebuild.

### Updating

```sh
git pull
npm i
npm run dist
```

## Using it

Open a repository from the start screen with **Open repository…** (`⌘O`), drag a folder onto the window, or pick a recent one (`⌘1`–`⌘9`).

![Start screen with recent repositories](docs/screenshots/start.png)

Choose a **base** branch (usually `main`) and a **compare** branch. You'll see only what the compare branch added since it split off from the base, which is the same diff a pull request shows.

**Unified** and **Split** layouts:

![Split view](docs/screenshots/split.png)

Jump to any changed file with `⌘P`:

![Go to file](docs/screenshots/quick-open.png)

### Features

- Diffs from the **merge-base** (`base...compare`), so you see only what the branch introduced
- Unified or split layouts, syntax highlighting, and expandable context
- Word-level highlighting: the exact words that changed within a line stand out, as on GitHub
- A file tree with a filter, plus **Viewed** checkboxes that clear automatically when a file changes again
- **Uncommitted** mode, which adds staged, unstaged and untracked changes on top of the branch
- Renames, before/after image previews, and hide-whitespace. Lockfiles, generated files and very large diffs start collapsed
- Refreshes automatically when the repository changes on disk
- Never runs a git command that changes anything

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `j` / `k` | Next / previous file |
| `n` / `p` | Next / previous hunk |
| `v` | Toggle **Viewed** on the current file |
| `y` | Copy the current file's path |
| `⌘P` | Go to file |
| `⌘O` | Open repository |
| `⌘1`–`⌘9` | Open a recent repository (start screen) |

## Development

```sh
npm run dev         # run with hot reload
npm test            # unit and integration tests (against real temp git repos)
npm run typecheck
npm run icon        # re-render build/icon.{png,icns} from src/renderer/src/assets/icon.svg
```

### Architecture

```
src/
  shared/     Domain types + the typed IPC contract. Pure data, imported by every layer.
  core/       Node-only, no Electron. All git knowledge lives here.
    git/        GitRunner (spawn wrapper), GitRepository (refs, diff, file reads)
    diff/       Unified-diff parser, path unquoting, collapse rules
  main/       Electron main: windows (one per repo), IPC handlers, file watcher, recent repos
  preload/    Exposes the contract as `window.api` (sandboxed, context-isolated)
  renderer/   React UI
    lib/        Pure presentation logic: rows/gaps/split pairing, file tree, fuzzy match
    highlight/  Lazy Shiki (JS regex engine — no WASM, strict CSP)
    features/   start · repo (toolbar, refs, data hooks) · diff · tree · quickOpen
```

Boundaries:

- **The renderer never sees a filesystem path or a git command.** It calls typed channels; main resolves the
  repository from the requesting window, so a window can only read its own repo. Payloads are validated in main.
- **`core` has no Electron imports**, so it's tested directly against throwaway git repositories.
- **The UI never parses git output** — it renders the `DiffResult` model from `shared/domain.ts`.

Uncommitted mode copies the index to a temp file and marks untracked files intent-to-add there, then diffs the
merge-base against the working tree. The real index is never touched, and moved-but-unstaged files still show as renames.
