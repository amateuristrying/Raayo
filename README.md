# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Verification

Run `npm run build` and `npm run test:ui`. Browser tests use an installed Google
Chrome and start the local Vite server on port 5178 when needed. Hero rendering
requires WebGPU support. See `CHANGELOG.md` for this update and `BACKEND_PLAN.md`
for the current backend assessment and proposed delivery sequence.

## Backend Work

The standalone Fastify API foundation is under [`services/api`](services/api/README.md).
It includes validated configuration, health/readiness, generated OpenAPI,
restricted database roles and explicit migrations. Normal frontend discovery now
uses published categories, events, markets and resolution rules from the API.
Authentication UI, reviewer UI and server-authoritative predictions/portfolio
remain incomplete; this is not yet a finished MVP.

Set `VITE_API_URL=http://127.0.0.1:3001` for the frontend and follow the API
README for the disposable local database and explicit migrations. Seed fixtures
remain private, so an uncurated database correctly returns empty catalog lists.
There is no mock-data fallback when the API is unavailable. The original demo
is available only with `VITE_DEMO_MODE=true npm run dev`; production builds
ignore that flag.

`CI=true npx playwright test --config=playwright.catalog.config.ts` runs the
connected discovery journeys against a real disposable database and local API.
The existing `npm run test:ui` suite explicitly exercises the preserved demo.

- [Repository audit and baseline checks](docs/backend/REPOSITORY_AUDIT.md)
- [Proposed domain model and fixture migration](docs/backend/DOMAIN_MODEL.md)
- [Implementation status and next acceptance gate](docs/backend/IMPLEMENTATION_STATUS.md)
- [Dependency and security remediation report](docs/backend/DEPENDENCY_SECURITY_REPORT.md)

These documents supersede earlier API suggestions where they differ. Current
verification and remaining acceptance gates are recorded in the status ledger.
