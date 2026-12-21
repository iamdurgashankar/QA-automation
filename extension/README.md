# Website QA Chrome extension

This companion extension opens as a Chrome side panel and validates pages directly in the active browser tab/session.

## Install

1. Optional for local-only setup: start the web app with `npm run dev`. By default, the extension loads the published GitHub Pages configuration.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select this `extension` folder.
5. Open a normal website tab, click the Website QA extension action, and choose **Open side panel**.

When updating from an older extension build, return to `chrome://extensions`, click **Remove** or **Reload**, and approve the extension's **Access your data on all websites** permission. Manifest changes do not take effect until the extension is reloaded.

## Use

1. Confirm the configuration URL and click **Reload**. The default is `https://iamdurgashankar.github.io/QA-automation`; local `http://127.0.0.1:3000` is used as a fallback.
2. Choose a website, select EMEA/APAC/NA, and choose one or more stores. Selections are retained while switching between region tabs.
3. Enter relative paths, an optional CSS selector or HTML snippet, and optional expected text. When no selector is supplied, the extension still performs full page checks and validates every unique HTTP(S) link.
   When a selector or HTML snippet is supplied, validation is scoped to the matched visible section: its text, expected text, images, and hyperlinks only.
4. Click **Generate URLs**, then **Run in this tab**.
5. After the run completes, click **Export detailed report** to download a self-contained HTML report with checks, errors, detected text, and screenshots.

The extension navigates the same tab through the generated URLs. For each page it waits for the document, verifies main content, checks the selected section, looks for visible broken images, captures the visible-tab screenshot, and records the HTTP status observed by the browser.

## Important limitations

- Validation navigates the current active tab away from its existing page.
- The active tab must remain visible because Chrome only permits screenshot capture of the visible tab.
- Content blocked by the destination's own access policy may still return 403. An approved login/session or allowlisted network is required; the extension does not bypass site security.
- Results are displayed in the panel for the current run. Use **Export detailed report** to retain the complete evidence. Permanent team history and cross-region reporting remain in the web app.
