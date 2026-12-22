# Bundle budgets

## Per-route budgets (#1163)

`route-budgets.json` holds a first-load JS budget (KB, raw) for each route.
`scripts/route-budgets.js` reads `.next/app-build-manifest.json` after
`npm run build`, sums each route's JS, prints a table (also written to the
GitHub job summary by `.github/workflows/route-budgets.yml`) and exits non-zero
when a route is over budget. Set `ROUTE_BUDGET_BASELINE` to a JSON file of
`{route: bytes}` to show deltas.

Initial values are seeded from the global 700 KB initial-JS ratchet; they were
not measured when added. Ratchet each down after the first CI run. To verify
failure, lower one route to e.g. 1 KB on a test branch.

Limits: deltas are in the job summary, not a PR comment; base-branch baseline
capture is not automated.
