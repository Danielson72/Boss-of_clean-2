# Auto-merge loop

Source: Open Brain 10b1b16a (Dec 17, 2026). Claude Code builds, Codex reviews, GitHub merges when every gate is green.

## Gates on `main` (required checks; the merge rule allows no direct pushes)
| Check | What it does |
|---|---|
| `ci` | Lint / typecheck / tests (`.github/workflows/ci.yml`) |
| `codex-review` | Codex reviews the diff; fails on a P0/P1 or `request_changes`. After 3 failed rounds the PR gets `needs-daniel` |
| `hold-lane` | Runs from main. Fails if the PR touches `.github/hold-paths.txt` paths, risky SQL (DROP, RENAME, TRUNCATE, DELETE, policies, RLS, GRANT, auth), or has `needs-daniel` |
| `sabbath-freeze` | Fails from Friday sunset to Saturday sunset (Orlando time) |
| Netlify deploy preview | The build, with real env vars (ACL, BOC, SOTSVC) |

After merge, `smoke.yml` probes the live site and pushes a revert branch and opens a `needs-daniel` issue linking it if it fails.

## For agents
1. Work on a feature branch. Open the PR with tests, then turn on auto-merge: `gh pr merge <n> --auto --squash`.
2. If `codex-review` fails, read its PR comment, fix on the same branch, and push. Each push re-runs the review. Stop after 3 rounds.
3. Never add `daniel-approved`, never `--admin`, never push to `main`, never edit or disable the gates to get a PR through.

## For Daniel
A held PR shows a red `hold-lane` and the `needs-daniel` label. Review it and add the `daniel-approved` label: that is the one click, and auto-merge does the rest. A new push removes the label.
