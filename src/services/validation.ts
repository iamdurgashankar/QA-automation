import { readFile } from "node:fs/promises";
import { chromium, type BrowserContext, type BrowserContextOptions } from "playwright";
import { createSecureProxy } from "./secure-proxy";
import { inspectPageSections } from "./page-sections";

type Issue = { type: string; severity: string; message: string; url?: string };
export type PageOutcome = {
  finalUrl: string | null;
  httpStatus: number | null;
  redirectStatus: string | null;
  title: string | null;
  h1: string | null;
  loadTimeMs: number | null;
  sectionContent: string | null;
  status: string;
  issues: Issue[];
  screenshot: Buffer | null;
  sectionScreenshot: Buffer | null;
};

function validHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && (!url.port || ["80", "443"].includes(url.port));
  } catch { return false; }
}

async function readStorageState(path: string): Promise<NonNullable<BrowserContextOptions["storageState"]>> {
  const source = (await readFile(path, "utf8")).replace(/^\uFEFF/, "");
  let value: unknown;
  try { value = JSON.parse(source); }
  catch { throw new Error("QA_STORAGE_STATE_PATH must contain valid JSON."); }
  if (!value || typeof value !== "object" || !("cookies" in value) || !Array.isArray(value.cookies) ||
      !("origins" in value) || !Array.isArray(value.origins)) {
    throw new Error("QA_STORAGE_STATE_PATH must contain Playwright cookies and origins arrays.");
  }
  return value as NonNullable<BrowserContextOptions["storageState"]>;
}

export async function validatePage(context: BrowserContext, url: string, sectionCode?: string, expectedText?: string): Promise<PageOutcome> {
  const issues: Issue[] = [];
  const seenFailures = new Set<string>();
  const page = await context.newPage();
  let finalUrl: string | null = null;
  let httpStatus: number | null = null;
  let redirectStatus: string | null = null;
  let title: string | null = null;
  let h1: string | null = null;
  let loadTimeMs: number | null = null;
  let screenshot: Buffer | null = null;
  let sectionScreenshot: Buffer | null = null;
  let sectionContent: string | null = null;
  page.on("requestfailed", (request) => {
    const message = request.failure()?.errorText ?? "Request failed";
    const key = `${request.url()} ${message}`;
    if (!seenFailures.has(key) && issues.length < 200) {
      seenFailures.add(key);
      issues.push({ type: "NETWORK", severity: "warning", message, url: request.url() });
    }
  });
  try {
    const start = Date.now();
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    loadTimeMs = Date.now() - start;
    finalUrl = page.url();
    httpStatus = response?.status() ?? null;
    let redirects = 0;
    let request = response?.request();
    while (request?.redirectedFrom()) { redirects++; request = request.redirectedFrom()!; }
    redirectStatus = redirects ? `${redirects} redirect${redirects === 1 ? "" : "s"}` : "None";
    if (!response) issues.push({ type: "HTTP", severity: "error", message: "No HTTP response was received." });
    else if (httpStatus! >= 400) issues.push({ type: "HTTP", severity: "error", message: `HTTP ${httpStatus}` });
    try { await page.waitForLoadState("load", { timeout: 15000 }); }
    catch { issues.push({ type: "LOAD_INCOMPLETE", severity: "warning", message: "The page did not reach the load event within 15 seconds; checks may be incomplete." }); }
    try { await page.waitForLoadState("networkidle", { timeout: 10000 }); }
    catch { issues.push({ type: "NETWORK_QUIET", severity: "info", message: "The page remained active after the load event; validation continued with the rendered content." }); }
    await page.evaluate(async () => {
      await document.fonts.ready;
      const step = Math.max(600, window.innerHeight);
      for (let y = 0; y < Math.max(document.body.scrollHeight, document.documentElement.scrollHeight); y += step) {
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(500);
    title = await page.title();
    h1 = await page.locator("h1").first().count() ? await page.locator("h1").first().textContent({ timeout: 5000 }) : null;
    const bodyPreview = (await page.locator("body").innerText().catch(() => "")).slice(0, 3000);
    if (httpStatus === 403 && /access denied|forbidden|security software|unauthorized access|bot detection/i.test(`${title} ${h1 ?? ""} ${bodyPreview}`)) {
      issues.push({
        type: "ACCESS_DENIED",
        severity: "error",
        message: "The destination security system blocked the automated browser and served an access-denied page. The requested page and pasted section could not be inspected.",
      });
      screenshot = await page.screenshot({ type: "png", fullPage: false, timeout: 10000 }).catch(() => null);
      return {
        finalUrl,
        httpStatus,
        redirectStatus,
        title: title?.trim() || null,
        h1: h1?.trim() || null,
        loadTimeMs,
        status: "FAILED",
        issues,
        screenshot,
        sectionScreenshot,
        sectionContent,
      };
    }
    if (!title.trim()) issues.push({ type: "TITLE", severity: "warning", message: "Page title is missing." });
    if (!h1?.trim()) issues.push({ type: "H1", severity: "warning", message: "H1 was not detected; review the page structure." });
    const text = (await page.locator("body").innerText().catch(() => "")).trim();
    if (!text) issues.push({ type: "BLANK_PAGE", severity: "error", message: "Page has no visible text content." });
    if (httpStatus === 200 && /\b(page not found|404 not found|no results found)\b/i.test(`${title} ${h1 ?? ""} ${text.slice(0, 1500)}`)) {
      issues.push({ type: "SOFT_404", severity: "warning", message: "Page content suggests a 404 or search fallback; review manually." });
    }
    for (const section of await inspectPageSections(page)) {
      issues.push({ type: "PAGE_SECTION", severity: "info", message: `${section.name}: ${section.detected ? "Detected" : "Not detected"}` });
      if (section.name === "Main content") {
        issues.push({
          type: "MAIN_CONTENT",
          severity: section.detected ? "info" : "warning",
          message: section.detected ? "Main content is fully rendered and visible." : "A visible main-content landmark was not detected.",
        });
      }
    }
    if (sectionCode?.trim()) {
      const snippet = sectionCode.trim();
      if (snippet.startsWith("<")) {
        const result = await page.evaluate((source) => {
          const template = document.createElement("template");
          template.innerHTML = source;
          const root = template.content.firstElementChild;
          if (!root) return { found: false, reason: "HTML snippet is empty." };
          const expectedText = (root.textContent ?? "").replace(/\s+/g, " ").trim();
          const tag = root.tagName.toLowerCase();
          const candidates = Array.from(document.querySelectorAll<HTMLElement>(tag));
          const matched = candidates.some(function (element) {
            if (element.offsetWidth === 0 && element.offsetHeight === 0) return false;
            const actualText = (element.textContent ?? "").replace(/\s+/g, " ").trim();
            return !expectedText || actualText.includes(expectedText);
          });
          if (!matched) return { found: false, reason: `No visible <${tag}> matched the snippet text.`, content: null };
          const match = candidates.find(function (element) {
            if (element.offsetWidth === 0 && element.offsetHeight === 0) return false;
            const actualText = (element.textContent ?? "").replace(/\s+/g, " ").trim();
            return !expectedText || actualText.includes(expectedText);
          });
          match?.setAttribute("data-qa-section-match", "true");
          return { found: true, reason: "", content: match?.textContent?.replace(/\s+/g, " ").trim().slice(0, 5000) ?? "" };
        }, snippet);
        sectionContent = result.content ?? null;
        if (result.found) {
          const matched = page.locator('[data-qa-section-match="true"]').first();
          await matched.scrollIntoViewIfNeeded();
          sectionScreenshot = await matched.screenshot({ type: "png", timeout: 10000 });
        }
        issues.push({
          type: "CODE_SECTION",
          severity: result.found ? "info" : "error",
          message: result.found ? "Pasted HTML section is present and visible." : result.reason,
        });
      } else {
        const locator = page.locator(snippet);
        try {
          const count = await locator.count();
          let visible = false;
          let textMatched = !expectedText;
          let matchedIndex = -1;
          for (let index = 0; index < count; index++) {
            const item = locator.nth(index);
            if (!(await item.isVisible())) continue;
            visible = true;
            const itemContent = (await item.innerText().catch(() => "")).replace(/\s+/g, " ").trim();
            if (!sectionContent) sectionContent = itemContent.slice(0, 5000);
            if (!expectedText) {
              matchedIndex = index;
              break;
            }
            const container = item.locator("xpath=ancestor::*[contains(@class, 'jumbotron')][1]");
            const actual = (await (await container.count() ? container : item).innerText().catch(() => "")).replace(/\s+/g, " ").trim();
            if (visible && !sectionContent) sectionContent = actual.slice(0, 5000);
            if (actual.includes(expectedText.replace(/\s+/g, " ").trim())) {
              textMatched = true;
              matchedIndex = index;
              break;
            }
          }
          if (visible && matchedIndex >= 0) {
            const matched = locator.nth(matchedIndex);
            await matched.scrollIntoViewIfNeeded();
            sectionScreenshot = await matched.screenshot({ type: "png", timeout: 10000 });
          }
          issues.push({
            type: "CODE_SECTION",
            severity: visible && textMatched ? "info" : "error",
            message: visible && textMatched
              ? `Pasted selector found ${count} matching element${count === 1 ? "" : "s"}, is visible${expectedText ? ", and contains the expected text" : ""}.`
              : !visible
                ? `Pasted selector found ${count ? "matching elements, but none are visible" : "no matching elements"}.`
                : "The section is visible, but its content does not match the expected text.",
          });
        } catch {
          issues.push({ type: "CODE_SECTION", severity: "error", message: "The pasted section selector is not valid CSS." });
        }
      }
    }
    const assets = await page.evaluate(() => ({
      links: Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]")).map((a) => a.href),
      images: Array.from(document.images).map((img) => {
        const url = img.currentSrc || img.getAttribute("src") || "";
        const visible = img.getBoundingClientRect().width > 0 && img.getBoundingClientRect().height > 0 &&
          getComputedStyle(img).display !== "none" && getComputedStyle(img).visibility !== "hidden";
        return { url, broken: Boolean(url) && visible && img.complete && img.naturalWidth === 0, pending: Boolean(url) && visible && !img.complete };
      }),
    }));
    for (const image of assets.images.filter((image) => image.broken)) {
      issues.push({ type: "BROKEN_IMAGE", severity: "error", message: "Image failed to load.", url: image.url });
    }
    if (assets.images.some((image) => image.pending)) issues.push({ type: "IMAGE_CHECK_INCOMPLETE", severity: "warning", message: "Some images had not finished loading." });
    const links = [...new Set(assets.links.filter(validHttpUrl))];
    if (links.length > 50) issues.push({ type: "LINK_LIMIT", severity: "warning", message: `Checked 50 of ${links.length} unique links.` });
    const checkLink = async (link: string): Promise<Issue | null> => {
      try {
        let result = await context.request.head(link, { timeout: 5000, maxRedirects: 5 });
        if (result.status() >= 400) {
          result = await context.request.get(link, {
            timeout: 10000,
            maxRedirects: 5,
            headers: { "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
          });
        }
        const status = result.status();
        if ([400, 404, 410].includes(status) || status >= 500) return { type: "BROKEN_LINK", severity: "error", message: `Link returned HTTP ${status}.`, url: link };
        if (status >= 400) return { type: "LINK_CHECK_WARNING", severity: "warning", message: `Link returned HTTP ${status} and could not be confirmed by an automated request.`, url: link };
        return null;
      } catch (error) {
        return { type: "LINK_CHECK_WARNING", severity: "warning", message: `Link could not be verified: ${error instanceof Error ? error.message.split("\n")[0] : "unknown error"}`, url: link };
      }
    };
    const checkedLinks = links.slice(0, 50);
    for (let i = 0; i < checkedLinks.length; i += 5) {
      const results = await Promise.all(checkedLinks.slice(i, i + 5).map(checkLink));
      issues.push(...results.filter((result): result is Issue => result !== null));
    }
    screenshot = await page.screenshot({ type: "png", fullPage: true, timeout: 15000 });
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : "Unknown validation error";
    issues.push({ type: /timeout/i.test(message) ? "TIMEOUT" : /cert|ssl/i.test(message) ? "SSL" : "VALIDATION", severity: "error", message });
    finalUrl = page.url() === "about:blank" ? null : page.url();
  } finally {
    await page.close();
  }
  return { finalUrl, httpStatus, redirectStatus, title: title?.trim() || null, h1: h1?.trim() || null, loadTimeMs, sectionContent, status: issues.some((issue) => issue.severity === "error") ? "FAILED" : "PASSED", issues, screenshot, sectionScreenshot };
}

export async function withValidationBrowser<T>(fn: (context: BrowserContext) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const proxy = await createSecureProxy();
  try {
    const headless = process.env.QA_HEADLESS === "true";
    const executablePath = process.env.QA_BROWSER_EXECUTABLE_PATH?.trim() || undefined;
    const profile = process.env.QA_BROWSER_PROFILE_DIR?.trim() || undefined;
    const storageState = process.env.QA_STORAGE_STATE_PATH?.trim() || undefined;
    const userAgent = process.env.QA_USER_AGENT?.trim() ||
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
    const offscreenArgs = !headless && process.platform === "win32"
      ? ["--window-position=-32000,-32000", "--window-size=1440,900"]
      : [];
    const launchOptions: NonNullable<Parameters<typeof chromium.launchPersistentContext>[1]> = {
      headless,
      proxy: { server: proxy.server, username: proxy.username, password: proxy.password },
      executablePath,
      acceptDownloads: false,
      serviceWorkers: "block",
      viewport: { width: 1440, height: 900 },
      userAgent,
      args: [
        "--disable-quic",
        "--disable-background-networking",
        "--disable-features=AsyncDns",
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--proxy-bypass-list=<-loopback>",
        ...offscreenArgs,
      ],
    };
    const context = profile
      ? await chromium.launchPersistentContext(profile, launchOptions)
      : await (async () => {
          const browser = await chromium.launch(launchOptions);
          try {
            return await browser.newContext({
              serviceWorkers: "block",
              acceptDownloads: false,
              viewport: { width: 1440, height: 900 },
              userAgent,
              ...(storageState ? { storageState: await readStorageState(storageState) } : {}),
            });
          } catch (error) {
            await browser.close();
            throw error;
          }
        })();
    const owner = context.browser();
    const close = async () => {
      if (profile) await context.close();
      else await owner?.close();
    };
    const abortBrowser = () => {
      void close().catch(() => undefined);
    };
    if (signal?.aborted) abortBrowser();
    else signal?.addEventListener("abort", abortBrowser, { once: true });
    try {
      await context.route("**/*", (route) => validHttpUrl(route.request().url()) ? route.continue() : route.abort("blockedbyclient"));
      return await fn(context);
    } finally {
      signal?.removeEventListener("abort", abortBrowser);
      await close();
    }
  } finally { await proxy.close(); }
}
