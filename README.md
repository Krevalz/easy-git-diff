# Easy Git Diff

A read-only desktop viewer for a branch's whole diff — the GitHub PR "Files changed" view, for any local repo.

- Diffs from the **merge-base** (`base...compare`), so you see only what the branch introduced
- Unified / split layouts, syntax highlighting, expandable context
- File tree with filter, "viewed" checkboxes (reset automatically when a file changes)
- Optional **uncommitted** mode: staged, unstaged and untracked changes on top of the branch
- Renames, image before/after previews, collapsed lockfiles / generated / huge diffs, hide-whitespace
- Auto-refreshes when the repo changes on disk
- Keyboard: `j`/`k` files · `n`/`p` hunks · `v` toggle viewed · `y` copy file path · `⌘P` go to file · `⌘O` open repo · `⌘1–9` recent repo (start screen)
- Custom title bar with a repository switcher; drop a folder on the start screen to open it

It never runs a git command that modifies anything.

## Usage

```sh
pnpm install
pnpm dev          # run in development
pnpm test         # unit + integration tests (real temp git repos)
pnpm typecheck
pnpm dist         # build dist/mac-arm64/Easy Git Diff.app (unsigned)
pnpm icon         # re-render build/icon.{png,icns} from src/renderer/src/assets/icon.svg
```

Requires `git` on the machine (Homebrew, Xcode CLT or anything on `PATH`).

## Architecture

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
