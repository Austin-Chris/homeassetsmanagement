# HomeAsset

HomeAsset is a local-first home inventory for properties, room layouts, assets, project budgets and maintenance alerts. The MVP stores all records and files in local IndexedDB. Azure Static Web Apps Free hosts the PWA and Entra owner-role access protects the site; no household data is sent to Azure.

## Web and PWA

For local development, serve this directory from localhost (service workers require localhost or HTTPS):

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

Open `http://127.0.0.1:4173`. The app shell is cached by the service worker after its first load; inventory stays in IndexedDB. Cloud sync is disabled in this MVP.

## Android

Install Node.js, npm, Android Studio and the Android SDK, then run from this directory:

```powershell
npm install
npm run android:add
npm run android:run
```

`npm run android:sync` builds the static app into `dist/` and syncs it into Capacitor. `npm run android:open` opens the Android project in Android Studio.

The Capacitor wrapper is local-only. Android data lives separately from browser data; native Entra sign-in and sync are not configured. The `HomeAsset CI` workflow uploads a debug APK artifact after the Android build succeeds.

## Local data and PIN

The 4-digit PIN is a local UI gate, not authentication or encryption. IndexedDB is unencrypted by the app. Keep devices OS-locked. Clearing browser/app storage removes local records.

The local database has six stores: properties, rooms, items, projects, files and alerts. The Dockerized API and managed-identity storage template are retained for a future production tier, but are not deployed by the MVP workflow. For Azure deployment, follow [the migration guide](../docs/azure-migration.md) and [security review](../docs/security-review.md).