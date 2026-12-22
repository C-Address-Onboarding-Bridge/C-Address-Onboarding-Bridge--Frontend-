# Contributing

Thank you for contributing to C-Address Bridge. This guide covers the setup, workflow, and testing expectations for all contributors.

## Prerequisites

- **Node.js 22** (the version used by CI)
- **npm** (bundled with Node.js)

## Setup

1. Clone the repository and install dependencies:

   ```bash
   git clone <repo-url>
   cd c-address-bridge
   npm ci
   ```

2. Configure environment variables:

   ```bash
   cp .env.example .env.local
   ```

   The [README environment table](README.md#getting-started) is the single, canonical reference for every variable — it is not duplicated here, so it can't drift. For local development you only need `NEXT_PUBLIC_STELLAR_NETWORK=TESTNET`; note that `npm run build` (which must pass before you push) also needs `NEXT_PUBLIC_API_URL` set (#675), and that onramp work needs the server-only `MOONPAY_SECRET_KEY` / `TRANSAK_SECRET_KEY` in addition to the publishable `NEXT_PUBLIC_*_API_KEY`s. Never give a secret a `NEXT_PUBLIC_` prefix.

3. Run the development server:

   ```bash
   npm run dev
   ```

## Running CI Checks Locally

CI runs the following blocking gates on every push and pull request. Run each locally before pushing:

| Check | Command | What it does |
|---|---|---|
| Lockfile sync | `npx npm@10 install --package-lock-only --ignore-scripts` | Fails if `package-lock.json` differs from what npm 10 would write |
| Audit | `npm audit --audit-level=high` | Fails on high or critical vulnerabilities |
| Lint | `npm run lint` | Runs ESLint with `--max-warnings=0`: a warning (unused variable, missing hook dependency, stray `console.log`, `any`) fails the check just like an error |
| Typecheck | `npm run typecheck` | Runs TypeScript type checking with `tsc --noEmit` |
| Test | `npm run test` | Runs the Vitest test suite with coverage |
| Build | `ENFORCE_BUDGET=true npm run build` | Produces a production build and enforces the bundle budget |
| E2E | `npx playwright install --with-deps && npm run test:e2e` | Runs the Playwright end-to-end suite |

All of these must pass before opening a pull request.

**Lint warnings fail CI.** `npm run lint` is `eslint --max-warnings=0`, so CI, the pre-commit hook and your editor all use the same gate. Rules such as `react-hooks/exhaustive-deps` and `no-console` stay at `"warn"` in `eslint.config.mjs` only so editors show them as warnings; they still fail the build. If a warning really is a false positive, silence it on that line with a reason, for example `// eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only effect`, instead of a file-wide disable.


> **Lockfile gotcha:** running `npm install` with npm 11 rewrites `package-lock.json` differently from npm 10 and fails the lockfile-sync check. If that happens, regenerate it with `npx npm@10 install --package-lock-only --ignore-scripts` and commit the result.

## Git hooks

### Pre-commit

The `.husky/pre-commit` hook runs the **entire** Vitest suite (`npm test`) on every commit. Because the suite currently has pre-existing failures, this can reject commits that don't touch the failing tests. Avoid reaching for `--no-verify` blindly — it also skips the pre-push build below.

### Pre-push

The `.husky/pre-push` hook runs `npm run build` against the frontend before every `git push`. This catches build-breaking changes before they reach CI.

The hook resolves the repo root via `git rev-parse --show-toplevel` so it stays correct regardless of which directory you run `git push` from. It only covers this frontend repository — the backend and contracts live in separate repos and are not built here.

If you need to push a work-in-progress branch that doesn't build yet (e.g. a draft PR or a checkpoint commit), you can skip the hook with:

```bash
git push --no-verify
```

Use this sparingly. Note that `--no-verify` skips **both** the pre-commit and pre-push hooks, so all CI gates (including the build) must still pass before a PR can be merged.

## Visual Testing Decision

The repository does not currently run visual-baseline comparisons. The parked
Storybook/Percy workflow, its unused stories, and its capture tooling were
removed because Storybook and Percy are not configured project dependencies and
CI has no Percy token. Keeping a manually dispatched workflow that cannot run
would imply coverage the project does not have.

Playwright E2E tests remain the browser-based check. They capture screenshots
and videos when a test fails for debugging; these artifacts are not approved
visual baselines and do not detect visual changes on their own. For UI changes,
include screenshots in the pull request as described by the PR template.

## Branch Naming

Use a descriptive prefix followed by the issue number and a short slug:

- `feat/250-add-contributing-md`
- `fix/249-resolve-balance-display`
- `docs/250-contributing-guide`

## Commit Conventions

Use conventional commit format:

- `feat: Add Max button to Bridge amount field`
- `fix: Correct network-mismatch banner dismissal`
- `docs: Update README with setup instructions`

## Translations

Adding or fixing translations is a great first contribution. See the **[Translation Contribution Guide](docs/TRANSLATION_GUIDE.md)** for:

- File layout and key naming conventions
- How to add a new locale
- Pluralization and variable interpolation
- How to run the missing-key CI check locally

## Pull Request Expectations

- **One issue per PR** — Keep PRs focused on a single issue or concern.
- **Bug fixes must include a regression test** — If your PR fixes a bug, add a test that reproduces the bug and verifies the fix.
- **All CI checks must pass locally** before pushing — Run the lockfile-sync, audit, lint, typecheck, test, build, and e2e commands listed above.
- **Link the issue** you are closing in the PR description (e.g., `Closes #250`).

## Source of Truth for CI

The CI configuration is defined in `.github/workflows/ci.yml`. This file is the authoritative reference for which checks are required and how they are run in CI.

## Questions?

If you have questions about the contributing process, open a discussion or reach out to a maintainer.
