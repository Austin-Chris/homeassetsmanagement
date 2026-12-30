# HomeAsset

HomeAsset is a local-first home appliance and asset manager. The MVP deploys its static PWA to Azure Static Web Apps Free, protects the site with an Entra owner role, and keeps household records in browser IndexedDB.

The MVP uses Free Static Web Apps hosting with local-only household data. CI runs API security tests, Ruff, dependency audit, static build, and a Docker build; deployment happens only after CI passes. See [frontend/README.md](frontend/README.md), the [Azure deployment guide](docs/azure-migration.md), and [security review](docs/security-review.md).

CI also builds a Dockerized FastAPI/storage path, retained for a later production upgrade but not deployed in the free-tier MVP. The legacy `/message` endpoint was only an echo scaffold.
