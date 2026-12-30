# HomeAsset Security Review

## Scope and result

Reviewed the local browser app, PWA service worker, Static Web Apps config, Docker image definition, future FastAPI API, Android CI definition, and Bicep resources. Six API/auth-boundary tests pass; Ruff and formatting pass; `pip-audit` reports no known Python dependency vulnerabilities. Both static-site and Container Apps Bicep compile. A browser XSS probe stored an `<img onerror>` payload in a property name; it rendered literally and did not execute. Static Web Apps is not yet deployed, so live Entra authorization, deployment checks, npm audit, Android build, and Docker image build remain unverified in this workspace.

## Findings

### High: the local PIN is not an authentication boundary

The 4-digit PIN has only 10,000 possible values. Its PBKDF2 hash and salt are in `localStorage`, with no lockout or server-side verification. The PIN gates rendering only; anyone with browser developer tools or same-origin script execution can read IndexedDB directly. Do not treat it as encryption or cloud authorization.

The deployed MVP's Static Web Apps `owner` role gates the static app, but household data is not stored in Azure. The role invitation and unauthenticated redirect need verification after deployment. The later Container Apps API adds a server-side owner-object-ID check and managed-identity storage partitioning; that API is built by CI but not deployed in the free MVP.

### Medium: offline browser cache is not encrypted

Properties, assets, and downloaded attachments remain in IndexedDB to support offline use. Browser/device storage encryption is outside the app's control. The local PIN does not protect this cache at rest. Use an OS-locked device; a stronger passphrase and encrypted-cache design is required if the threat model includes an attacker with access to the browser profile.

### Medium: local attachment policy is broader than cloud policy

Azure uploads are limited to PDF, JPEG, or PNG, capped at 8 MiB, and checked against file signatures in the API. Local-only mode still accepts other file types (with the same size cap); files are downloaded as attachments and never rendered inline. IndexedDB quota exhaustion remains possible on a device.

## Controls added

- Static Web Apps routes require the custom `owner` role and redirect unauthenticated visitors to Entra sign-in.
- Static responses set CSP, HSTS, `X-Content-Type-Options: nosniff`, frame denial, cross-origin isolation headers, and a restrictive Permissions Policy.
- The static MVP sends no asset records or attachments to an API or storage service.
- The retained future API disables Azure Storage account keys, uses a private Blob container and managed identity, validates owner identity and file signatures, and returns `no-store` responses.

## Verification still required

- Deploy the Free SWA and verify anonymous access redirects, the invited owner can sign in, and a second account is denied.
- Run the end-to-end CI workflow, Python/npm dependency audits, Android debug APK build, static deploy, and owner-redirect check in GitHub Actions.
- Install the debug APK on a device/emulator and verify local data persistence.
- Before enabling cloud persistence later, test cross-owner access, malformed principals, file limits/signatures, offline reconciliation, reset, and storage outages against the deployed API.
- Add native Entra sign-in and a secure cloud API client before enabling cloud sync in Android.