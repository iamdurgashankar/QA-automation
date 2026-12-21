# Website QA & Multi-Region Validation Tool

Local QA workspace for configuring websites and regions, generating URLs, and saving browser validation results in PostgreSQL.

## Setup

Requirements: Node.js 20.9 or newer and npm. For local use, the app starts an embedded PostgreSQL instance automatically and stores it in `.data/postgres`.

1. Run `npm install`.
2. Run `npx playwright install chromium`.
3. Run `npm run dev` and open `http://127.0.0.1:3000`. The first start creates the local PostgreSQL cluster, runs migrations, and starts the app.

To use an existing PostgreSQL server instead, copy `.env.example` to `.env` and set `DATABASE_URL`; the automatic database start and migration apply are skipped for external databases.

Validation runs in a separate Chromium process in the background; it never opens a tab in the user's current browser. On Windows the process uses an off-screen window because several regional storefronts reject Chromium's headless mode. Set `QA_HEADLESS=true` to force headless mode.

## Chrome side-panel extension

A companion MV3 extension is available in [`extension`](./extension). It reuses the websites and regions from this app but validates directly in the active Chrome tab, preserving the user's normal page session. See [`extension/README.md`](./extension/README.md) for installation and usage.

Run `npm run extension:check` to validate the extension JavaScript and manifest.

## GitHub Pages configuration

The regional catalog can be published as a static GitHub Pages site:

1. Push the repository to GitHub.
2. In the repository, open **Settings → Pages → Build and deployment** and choose **GitHub Actions**.
3. The workflow at `.github/workflows/deploy-pages.yml` builds `dist-pages` and deploys `websites.json`.
4. The extension defaults to `https://iamdurgashankar.github.io/QA-automation`. If the repository name or owner differs, update `extension/config.js` before distributing the extension.

Run `npm run pages:build` locally to generate and inspect the static site. The Pages deployment contains the shared region/store configuration only; PostgreSQL, private validation history, and Playwright server execution remain in the local hosted app.

## Browser compatibility modes

The validator can use the regular Playwright browser, an approved persistent profile, a saved Playwright storage state, or a locally installed Chromium-compatible browser. Configure these optional environment variables:

- `QA_HEADLESS=true` for strict headless mode, or leave it false for the Windows off-screen browser.
- `QA_BROWSER_PROFILE_DIR` for an approved persistent Chromium profile containing site cookies/session data.
- `QA_STORAGE_STATE_PATH` for a Playwright `storageState` JSON file when a persistent profile is unnecessary.
- `QA_BROWSER_EXECUTABLE_PATH` for an installed Chrome/Edge executable.
- `QA_USER_AGENT` only when the target site's QA team explicitly requires a specific approved user agent.

Profile and storage-state files may contain credentials. Keep them outside source control and use only accounts/network access approved by the target website. This supports sites that require an existing session or use different client-rendering behavior; it does not bypass CAPTCHA, bot protection, IP blocking, or access controls.

For a production build, run `npm run build` followed by `npm start`. The default scripts listen only on `127.0.0.1`. On networks using a trusted enterprise TLS interception certificate, Node may require `NODE_USE_SYSTEM_CA=1` when downloading Prisma/Playwright components or checking links.

## Validate regional stores

1. On the **Dashboard**, use the vertical region tabs to select individual predefined stores or select an entire region. Selections are retained when switching tabs.
2. Paste relative paths, one per line (use `/` for the store homepage), then click **Generate URLs**. Each path is appended to the selected store's base URL, including its locale prefix. Review or edit the generated URLs.
3. Optionally paste a CSS selector such as `[data-component="hero"]` or an HTML block in **Section check**. Chromium reports whether a matching visible block loads on each page. An absent or hidden required block fails that page.
4. Click **Run validation**. Chromium checks the pages in the background; the run detail page shows progress, results, section-check results, issues and screenshots. Running requires a configured database and applied migration.

Use **Advanced options** to select a custom website or import paths from CSV or XLSX.
While a run is active, use **Stop validation** to cancel the background browser process. Completed pages remain saved and pending pages are marked skipped. Interrupted runs are recovered as canceled when the app starts again.

The first run adds missing presets to a `Regional stores` website without overwriting existing store edits. Store settings can then be edited in **Websites & regions**. The dashboard can preview the predefined URLs without a database, but validation and saved results require PostgreSQL. The supplied list labels the `at.farnell.com` entries as Argentina; these presets use **Austria** to match the `AT` locale and domain. The Slovenia locale is retained as `si_SI` from the supplied list; verify it against your source.

## Current functionality

- Add, edit and delete websites and regions. Websites with saved runs cannot be deleted.
- Enter slugs or import the first column of a CSV or XLSX file. Select active regions, generate URLs and edit them before running.
- Run up to 100 URLs at a time in the background using Chromium. Results, issues and viewport screenshots are stored in PostgreSQL. You can navigate away and return to the run in History; its detail page refreshes automatically while it is running.
- Review dashboard metrics, seven-day trends, run history, and regional results for a run.

Checks include HTTP errors, redirects, missing titles or H1s, blank text, a heuristic soft-404 warning, failed requests, rendered broken images and up to 50 unique HTTP(S) links per page. Link checks use HEAD, falling back to GET on 405 or 501. Sites can reject automated requests or require authentication. The load time measures navigation to DOM content loaded, not a full performance audit. Dynamic content and lazy images may not be fully loaded. A warning identifies incomplete image checks or a link limit. Soft-404 detection is heuristic and warnings do not fail a page.

New runs also report whether Chromium found visible header, main and footer HTML landmarks. These are informational checks, not proof that the content is correct or missing: sites can implement sections without standard landmarks. Older runs do not have section results.

If a destination serves an explicit access-denied 403 page, validation stops section analysis and reports that the destination security system blocked the automated browser. This is different from a missing section and is not bypassed; use an approved allowlisted network or authenticated validation environment for such targets.

## Operational and security limits

This is an unauthenticated, single-process local tool, not a multi-user or internet-facing service. Do not expose it on a network or use it for untrusted users. Rate limiting and the single-run lock are in memory and do not coordinate across processes. A process interruption can leave a run marked `RUNNING`.

The browser uses an authenticated local proxy intended to reject private and loopback IPs, resolve destinations before connecting, and restrict traffic to ports 80 and 443. Local-host blocking has focused tests, but redirect, DNS rebinding and every browser network path have not been independently security-audited. Do not rely on this as the only isolation boundary; use an isolated host and network egress controls when validating untrusted websites.

Imports accept CSV and XLSX only, at most 2 MB and 5,000 rows. A run can take several minutes. Keep the application server running until it finishes; background work does not survive a server restart. Screenshots are stored in the database, so monitor storage.

Visual overlays and section comparisons, document-driven content validation, report exports, history re-runs and comparison between previous runs are not implemented. Full PostgreSQL-backed end-to-end testing requires a configured database.

Run `npm test` for the focused URL and proxy tests. Dependency audit currently reports advisories; review `npm audit --omit=dev` before deployment.
