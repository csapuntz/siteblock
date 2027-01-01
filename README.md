# SiteBlock

A Chrome extension that blocks websites to discourage procrastination.

## Running the Tests

Tests use [Vitest](https://vitest.dev/) and run from the command line via Node.js.

### Prerequisites

Node.js and npm must be on your `PATH`.

Install dependencies once (creates `node_modules/`):

```bash
npm install
```

### Run

```bash
npm test
```

All tests in `js/siteblock.test.js` will run and results are printed to the
terminal.

## Checking dependency versions

Run `npm run check:lockfile` in CI after setting up Node and before `npm ci`.
The check reads `package-lock.json` without installing dependencies and fails
if any copy of a listed package is below its minimum version. Add new package
minimums to the `versionFloors` table in `scripts/check-lockfile.mjs`.
