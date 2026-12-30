# HomeAsset Azure Migration

## Architecture

- Azure Static Web Apps Free hosts the static PWA. No API or household records are deployed to Azure in the MVP.
- `staticwebapp.config.json` restricts the site to the custom `owner` role and applies security headers. Invite only the intended Microsoft Entra account to that role.
- Properties, assets, alerts, and attachments stay in browser IndexedDB. The 4-digit PIN is a local UI gate, not encryption.
- The Dockerized FastAPI API and Container Apps Bicep are retained as a future production path; they are built in CI but are not deployed by the free-tier workflow.

## Cost and security trade-off

The MVP uses Static Web Apps Free and incurs no Container Apps, ACR, database, or Blob Storage costs for HomeAsset. Azure usage and quotas can change; confirm current plan limits in the portal. The retained Container Apps path is a later paid/usage-based upgrade and must not be deployed as part of this MVP.

## One-time setup

1. Re-authenticate Azure CLI with `az login` if its cached credentials have expired.
2. Deploy the Free Static Web App resource:

	```powershell
	az group create --name rg-homeasset-dev --location eastasia
	az deployment group create --resource-group rg-homeasset-dev --template-file infra/homeasset/static-web-app.bicep
	```

3. Retrieve the Static Web Apps deployment token with `az staticwebapp secrets list`, then save it as the GitHub Actions secret `AZURE_STATIC_WEB_APPS_API_TOKEN`. Never commit or paste the token into chat.
4. Set the GitHub Actions variable `HOMEASSET_SWA_URL` to the deployed `https://<hostname>`; CI uses it to verify the unauthenticated redirect.
5. In the Static Web App's Role Management, invite only the intended Entra account with the custom role `owner`. Verify the invitation and role before sharing the URL.

## Deployment

`HomeAsset CI` runs Ruff, format checks, API security tests, Python dependency audit, static build, Docker build, Android dependency audit, and a debug APK build. The APK is uploaded as the `homeasset-android-debug` workflow artifact. The deploy job runs only on `main`, after both web/API checks and Android packaging pass, then uploads `frontend/dist` to Static Web Apps Free and checks the owner-login redirect. No ACR, Container App, or household-data storage deployment occurs.

## Data migration and platform limits

The MVP does not sync data to Azure. IndexedDB is browser-origin/profile scoped; records are not shared across browsers or devices. Export/import and cloud sync are future features and need a reviewed migration and conflict-resolution design before use with real household data.

The Capacitor Android build is local-only. Native Entra sign-in and cloud sync are not configured; Android data lives separately from browser data. The workflow currently resolves npm ranges at install time because no lockfile was generated in this environment; generate and commit `package-lock.json` once Node/npm are available before treating Android builds as reproducible production artifacts.