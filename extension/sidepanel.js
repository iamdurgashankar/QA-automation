const $ = (id) => document.getElementById(id);
const state = { websites: [], generated: [], results: [], running: false, stop: false, activeRegion: "EMEA", selectedRegionIds: new Set() };

function appBase() {
  return $("backend").value.trim().replace(/\/$/, "");
}

function setBackendBadge(text, tone) {
  const element = $("backend-state");
  element.textContent = text;
  element.className = `badge ${tone}`;
}

async function loadWebsites() {
  setBackendBadge("Connecting", "pending");
  try {
    const permission = await chrome.permissions.contains({ origins: ["<all_urls>"] });
    if (!permission) throw new Error('Website access is disabled. Reload this extension and approve "Access your data on all websites".');
    const requested = appBase();
    const published = globalThis.QA_DEFAULT_CONFIG_URL?.replace(/\/$/, "");
    const candidates = [...new Set([requested, published, "http://127.0.0.1:3000"].filter(Boolean))];
    let loaded = null;
    let lastError = null;
    for (const candidate of candidates) {
      for (const path of ["/api/websites", "/websites.json"]) {
        try {
          const response = await fetch(`${candidate}${path}`, { cache: "no-store" });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          loaded = { base: candidate, websites: await response.json() };
          break;
        } catch (error) {
          lastError = error;
        }
      }
      if (loaded) break;
    }
    if (!loaded) throw new Error(`Configuration unavailable. ${lastError?.message ?? "Check the URL."}`);
    $("backend").value = loaded.base;
    state.websites = loaded.websites;
    const select = $("website");
    select.replaceChildren();
    for (const website of state.websites) {
      const option = document.createElement("option");
      option.value = website.id;
      option.textContent = website.name;
      select.append(option);
    }
    if (!state.websites.length) throw new Error("No websites are configured.");
    await chrome.storage.local.set({ backend: loaded.base });
    state.activeRegion = "EMEA";
    state.selectedRegionIds.clear();
    renderRegionTabs();
    renderRegions();
    setBackendBadge("Connected", "ready");
  } catch (error) {
    setBackendBadge("Unavailable", "error");
    $("website").replaceChildren(new Option(error.message, ""));
    $("regions").replaceChildren();
  }
}

function selectedRegions() {
  const website = state.websites.find((item) => item.id === $("website").value);
  return website?.regions.filter((region) => state.selectedRegionIds.has(region.id) && region.active) ?? [];
}

function regionName(region) {
  return /^(EMEA|APAC|NA)_/i.test(region.code) ? region.code.split("_", 1)[0].toUpperCase() : "Other";
}

function groupedRegions() {
  const website = state.websites.find((item) => item.id === $("website").value);
  const regions = website?.regions.filter((item) => item.active) ?? [];
  return ["EMEA", "APAC", "NA", "Other"].map((name) => ({
    name,
    regions: regions.filter((region) => regionName(region) === name),
  })).filter((group) => group.regions.length);
}

function renderRegionTabs() {
  const groups = groupedRegions();
  if (!groups.some((group) => group.name === state.activeRegion)) state.activeRegion = groups[0]?.name ?? "EMEA";
  const tabs = $("region-tabs");
  tabs.replaceChildren(...groups.map((group) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `region-tab ${group.name === state.activeRegion ? "active" : ""}`;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(group.name === state.activeRegion));
    const label = document.createElement("span");
    label.textContent = group.name;
    const count = document.createElement("small");
    count.textContent = `${group.regions.filter((region) => state.selectedRegionIds.has(region.id)).length} selected`;
    button.append(label, count);
    button.addEventListener("click", () => {
      state.activeRegion = group.name;
      renderRegionTabs();
      renderRegions();
    });
    return button;
  }));
}

function renderRegions() {
  const group = groupedRegions().find((item) => item.name === state.activeRegion);
  const regions = group?.regions ?? [];
  $("region-title").textContent = `${state.activeRegion} stores`;
  $("selected-count").textContent = `${state.selectedRegionIds.size} selected`;
  $("select-all").checked = regions.length > 0 && regions.every((region) => state.selectedRegionIds.has(region.id));
  const container = $("regions");
  container.replaceChildren();
  for (const region of regions) {
    const label = document.createElement("label");
    label.className = "region";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = region.id;
    input.checked = state.selectedRegionIds.has(region.id);
    input.addEventListener("change", () => {
      if (input.checked) state.selectedRegionIds.add(region.id);
      else state.selectedRegionIds.delete(region.id);
      renderRegionTabs();
      renderRegions();
    });
    const text = document.createElement("span");
    const name = document.createElement("strong");
    name.textContent = `${region.name} · ${region.locale}`;
    const url = document.createElement("small");
    url.textContent = region.baseUrl;
    text.append(name, url);
    label.append(input, text);
    container.append(label);
  }
}

function generateUrl(region, path) {
  const base = new URL(region.baseUrl);
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("//")) throw new Error("Paths must be relative.");
  const [pathname, ...query] = path.trim().split("?");
  if (pathname.split("/").some((part) => part === "." || part === ".." || /%2e/i.test(part))) throw new Error("Paths cannot contain traversal.");
  base.pathname = [base.pathname, region.urlPrefix || "", pathname].join("/").replace(/\/+/g, "/");
  if (region.suffix && pathname !== "/") base.pathname += region.suffix;
  if (query.length) base.search = query.join("?");
  return base.toString();
}

function generatePreview() {
  const paths = [...new Set($("paths").value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean))];
  const regions = selectedRegions();
  if (!paths.length || !regions.length) return showError("Select at least one region and enter one relative path.");
  try {
    state.generated = paths.flatMap((path) => regions.map((region) => ({
      region: `${region.name} · ${region.locale}`,
      path,
      url: generateUrl(region, path),
    })));
    if (state.generated.length > 100) return showError("Generate no more than 100 URLs.");
    $("url-list").className = "url-list";
    $("url-list").replaceChildren(...state.generated.map((item) => {
      const row = document.createElement("div");
      row.className = "url-row";
      row.textContent = `${item.region} — ${item.url}`;
      return row;
    }));
    $("preview-count").textContent = `${state.generated.length} URL${state.generated.length === 1 ? "" : "s"} ready.`;
    $("run").disabled = false;
    setResultsMessage("Ready to validate in the active tab.");
  } catch (error) {
    showError(error.message);
  }
}

function showError(message) {
  setResultsMessage(message, true);
}

function setResultsMessage(message, failed = false) {
  $("results").className = "results empty";
  $("results").textContent = message;
  $("progress").textContent = failed ? "Needs attention." : message;
}

async function waitForTab(tabId, expectedUrl, timeoutMs = 45000) {
  const expected = new URL(expectedUrl);
  const sameDestination = (candidate) => {
    try {
      const actual = new URL(candidate);
      return actual.origin === expected.origin &&
        actual.pathname.replace(/\/+$/, "") === expected.pathname.replace(/\/+$/, "") &&
        actual.search === expected.search;
    } catch {
      return false;
    }
  };
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete" && sameDestination(tab.url)) {
      const [settled] = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => ({
          ready: document.readyState === "complete",
          text: document.body?.innerText.trim().length ?? 0,
          mainVisible: [...document.querySelectorAll("main, [role='main']")].some((element) => {
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && getComputedStyle(element).display !== "none";
          }),
        }),
      }).catch(() => []);
      if (settled?.result.ready && settled.result.text > 0) return;
    }
    if (state.stop) throw new Error("Validation stopped.");
    await sleep(350);
  }
  throw new Error("Page did not finish loading within 45 seconds.");
}

async function inspectTab(tabId, selector, expectedText) {
  return chrome.tabs.sendMessage(tabId, { type: "inspect-page", selector, expectedText });
}

async function captureScreenshot(windowId) {
  try {
    return await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  } catch (error) {
    if (/permission|<all_urls>|activeTab/i.test(error.message)) {
      throw new Error(`Screenshot permission is required. Reload the extension from chrome://extensions and confirm "Access your data on all websites". Original: ${error.message}`);
    }
    throw error;
  }
}

async function runValidation() {
  if (!state.generated.length || state.running) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || tab.url?.startsWith("chrome:") || tab.url?.startsWith("chrome-extension:")) {
    return showError("Open a normal website tab before running validation.");
  }
  state.running = true;
  state.stop = false;
  $("run").disabled = true;
  $("stop").hidden = false;
  $("results").replaceChildren();
  $("results").className = "results";
  state.results = [];
  $("export").disabled = true;
  const originalUrl = tab.url;
  let completed = 0;

  for (const item of state.generated) {
    if (state.stop) break;
    $("progress").textContent = `Checking ${completed + 1} of ${state.generated.length}: ${item.region}`;
    try {
      await chrome.tabs.update(tab.id, { url: item.url, active: true });
      await waitForTab(tab.id, item.url);
      await sleep(1200);
      const inspection = await inspectTab(tab.id, $("selector").value, $("expected").value);
      $("progress").textContent = `Checking ${inspection.links.length} link(s) in ${inspection.mode === "section" ? "the selected section" : "the full page"} on ${item.region}`;
      const { results: links } = await chrome.runtime.sendMessage({ type: "check-links", urls: inspection.links });
      inspection.links = links;
      const status = await chrome.runtime.sendMessage({ type: "get-tab-status", tabId: tab.id });
      const screenshot = await captureScreenshot(tab.windowId);
      renderResult(item, inspection, status?.status ?? null, screenshot);
    } catch (error) {
      renderErrorResult(item, error.message);
    }
    completed += 1;
  }

  state.running = false;
  $("stop").hidden = true;
  $("run").disabled = false;
  $("export").disabled = state.results.length === 0;
  $("progress").textContent = state.stop ? `Stopped after ${completed} page(s).` : `Completed ${completed} page(s).`;
  if (originalUrl) await chrome.storage.session.set({ lastOriginalUrl: originalUrl });
}

function renderResult(item, inspection, network, screenshot) {
  state.results.push({
    region: item.region, path: item.path, url: item.url, httpStatus: network?.status ?? null,
    networkError: network?.error ?? "", completedAt: new Date().toISOString(),
    title: inspection.title, h1: inspection.h1, bodyTextLength: inspection.bodyTextLength, mainDetected: inspection.mainDetected,
    mainText: inspection.mainText, selector: $("selector").value.trim(),
    expectedText: $("expected").value.trim(), sectionFound: inspection.sectionFound,
    sectionVisible: inspection.sectionVisible, sectionText: inspection.sectionText,
    sectionError: inspection.selectorError, accessDenied: inspection.accessDenied,
    mode: inspection.mode, brokenImages: inspection.images, links: inspection.links, screenshot,
  });
  const node = $("result-template").content.firstElementChild.cloneNode(true);
  const sectionRequired = Boolean($("selector").value.trim());
  const brokenLinks = inspection.links.filter((link) => link.result === "fail");
  const blockedLinks = inspection.links.filter((link) => link.result === "blocked");
  const fullPageMode = !sectionRequired;
  const hasError = inspection.accessDenied || (fullPageMode && (!inspection.title || !inspection.h1 || inspection.bodyTextLength === 0 || !inspection.mainDetected)) ||
    (sectionRequired && (!inspection.sectionFound || !inspection.sectionVisible || inspection.selectorError)) ||
    brokenLinks.length > 0 || inspection.images.length > 0;
  const hasWarnings = blockedLinks.length > 0 || !network?.status;
  node.querySelector("strong").textContent = item.region;
  const status = node.querySelector(".status");
  status.textContent = inspection.accessDenied ? "Access denied" : hasError ? "Failed" : hasWarnings ? "Passed with warnings" : "Passed";
  status.className = `status ${hasError && !inspection.accessDenied ? "fail" : hasWarnings || inspection.accessDenied ? "warn" : "pass"}`;
  const url = node.querySelector(".result-url");
  url.href = item.url;
  url.textContent = item.url;
  const checks = [
    [`Mode: ${sectionRequired ? "selected section" : "full page"}`, true],
    [`HTTP status: ${network?.status ?? "Unavailable"}`, network?.status && network.status < 400],
    [`Broken ${sectionRequired ? "section" : "visible"} images: ${inspection.images.length}`, inspection.images.length === 0],
    [`Links checked: ${inspection.links.length}`, true],
    [`Broken links: ${brokenLinks.length}`, brokenLinks.length === 0],
    [`Blocked/unverifiable links: ${blockedLinks.length} (review required)`, true],
  ];
  if (fullPageMode) {
    checks.splice(2, 0,
      [`Page title: ${inspection.title || "Missing"}`, Boolean(inspection.title)],
      [`H1: ${inspection.h1 || "Missing"}`, Boolean(inspection.h1)],
      [inspection.bodyTextLength ? `Visible page text: ${inspection.bodyTextLength} characters` : "Page has no visible text", inspection.bodyTextLength > 0],
      [inspection.mainDetected ? "Main content: detected" : "Main content: not detected", inspection.mainDetected],
    );
  }
  if (sectionRequired) {
    checks.splice(2, 0,
      [inspection.sectionFound ? "Section: found" : "Section: not found", inspection.sectionFound],
      [inspection.sectionVisible ? "Section: visible" : "Section: not visible", inspection.sectionVisible],
    );
  }
  if ($("expected").value.trim()) checks.push([inspection.selectorError || "Expected text: found", !inspection.selectorError]);
  node.querySelector(".checks").replaceChildren(...checks.map(([message, pass]) => {
    const check = document.createElement("div");
    check.className = `check ${pass ? "pass" : "fail"}`;
    check.textContent = `${pass ? "Pass" : "Fail"} · ${message}`;
    return check;
  }));
  if (inspection.sectionText) {
    const content = node.querySelector(".section-content");
    content.className = "section-content visible";
    content.textContent = inspection.sectionText;
  }
  if (screenshot) {
    const image = node.querySelector(".screenshot");
    image.src = screenshot;
    image.className = "screenshot visible";
  }
  $("results").append(node);
}

function renderErrorResult(item, message) {
  state.results.push({
    region: item.region, path: item.path, url: item.url, httpStatus: null, networkError: message,
    completedAt: new Date().toISOString(), title: "", h1: "", bodyTextLength: 0, mainDetected: false, mainText: "",
    selector: $("selector").value.trim(), expectedText: $("expected").value.trim(),
    sectionFound: false, sectionVisible: false, sectionText: "", sectionError: message,
    accessDenied: false, mode: "page", brokenImages: [], links: [], screenshot: "",
  });
  const node = $("result-template").content.firstElementChild.cloneNode(true);
  node.querySelector("strong").textContent = item.region;
  const status = node.querySelector(".status");
  status.textContent = "Failed";
  status.className = "status fail";
  const link = node.querySelector(".result-url");
  link.href = item.url;
  link.textContent = item.url;
  const check = document.createElement("div");
  check.className = "check fail";
  check.textContent = `Fail · ${message}`;
  node.querySelector(".checks").append(check);
  $("results").append(node);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

function passedResult(result) {
  return result.httpStatus !== null && result.httpStatus < 400 && !result.networkError &&
    !result.accessDenied &&
    (result.mode === "section" || (Boolean(result.title) && Boolean(result.h1) && result.mainDetected)) &&
    (!result.selector || (result.sectionFound && result.sectionVisible && !result.sectionError)) &&
    result.brokenImages.length === 0 &&
    !(result.links ?? []).some((link) => link.result === "fail");
}

function exportReport() {
  if (!state.results.length) return;
  const passed = state.results.filter(passedResult).length;
  const failed = state.results.length - passed;
  const rows = state.results.map((result, index) => {
    const verdict = passedResult(result);
    const checks = [
      ["Validation mode", result.mode === "section" ? "Selected section only" : "Full page", true],
      ["HTTP status", result.httpStatus ?? "Unavailable", result.httpStatus !== null && result.httpStatus < 400],
      ["Access denied", result.accessDenied ? "Detected" : "No", !result.accessDenied],
      ["Broken visible images", String(result.brokenImages.length), result.brokenImages.length === 0],
      ["Links checked", String(result.links?.length ?? 0), true],
      ["Broken links", String((result.links ?? []).filter((link) => link.result === "fail").length), !(result.links ?? []).some((link) => link.result === "fail")],
      ["Blocked/unverifiable links", String((result.links ?? []).filter((link) => link.result === "blocked").length), true],
    ];
    if (result.mode !== "section") {
      checks.splice(2, 0,
        ["Page title", result.title || "Missing", Boolean(result.title)],
        ["H1", result.h1 || "Missing", Boolean(result.h1)],
        ["Visible page text", result.bodyTextLength ? `${result.bodyTextLength} characters` : "None", result.bodyTextLength > 0],
        ["Main content", result.mainDetected ? "Detected" : "Not detected", result.mainDetected],
      );
    }
    if (result.selector) {
      checks.splice(2, 0,
        ["Section found", result.sectionFound ? "Yes" : "No", result.sectionFound],
        ["Section visible", result.sectionVisible ? "Yes" : "No", result.sectionVisible],
        ["Expected text", result.sectionError || (result.expectedText ? "Found" : "Not required"), !result.sectionError],
      );
    }
    return `<article class="case ${verdict ? "pass" : "fail"}">
      <header><div><span class="eyebrow">Result ${index + 1}</span><h2>${escapeHtml(result.region)}</h2><p>${escapeHtml(result.path)}</p></div><span class="badge">${verdict ? "PASS" : "FAIL"}</span></header>
      <a class="target" href="${escapeHtml(result.url)}">${escapeHtml(result.url)}</a>
      <dl class="meta"><div><dt>Completed</dt><dd>${escapeHtml(new Date(result.completedAt).toLocaleString())}</dd></div>
      <div><dt>Page title</dt><dd>${escapeHtml(result.title || "Unavailable")}</dd></div><div><dt>H1</dt><dd>${escapeHtml(result.h1 || "Unavailable")}</dd></div>
      <div><dt>HTTP status</dt><dd>${escapeHtml(result.httpStatus ?? "Unavailable")}</dd></div><div><dt>Section selector</dt><dd><code>${escapeHtml(result.selector || "Not provided")}</code></dd></div>
      <div><dt>Expected text</dt><dd>${escapeHtml(result.expectedText || "Not provided")}</dd></div></dl>
      <table><thead><tr><th>Check</th><th>Result</th><th>Status</th></tr></thead><tbody>${checks.map(([name, value, pass]) => `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(value)}</td><td class="${pass ? "ok" : "bad"}">${pass ? "PASS" : "FAIL"}</td></tr>`).join("")}</tbody></table>
      ${result.networkError ? `<div class="error"><strong>Error</strong><pre>${escapeHtml(result.networkError)}</pre></div>` : ""}
      ${result.sectionError ? `<div class="error"><strong>Section error</strong><pre>${escapeHtml(result.sectionError)}</pre></div>` : ""}
      ${result.brokenImages.length ? `<div class="error"><strong>Broken images</strong><pre>${escapeHtml(result.brokenImages.join("\n"))}</pre></div>` : ""}
      ${(result.links ?? []).some((link) => link.result !== "pass") ? `<div class="link-report"><strong>Link issues</strong><table><thead><tr><th>URL</th><th>Status</th><th>Result</th></tr></thead><tbody>${(result.links ?? []).filter((link) => link.result !== "pass").map((link) => `<tr><td>${escapeHtml(link.url)}</td><td>${escapeHtml(link.status ?? link.error ?? "Unavailable")}</td><td class="${link.result === "fail" ? "bad" : "warn"}">${escapeHtml(link.result)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${(result.links ?? []).length ? `<details class="link-report"><summary>All checked hyperlinks (${result.links.length})</summary><table><thead><tr><th>URL</th><th>Status</th><th>Final URL</th><th>Result</th></tr></thead><tbody>${(result.links ?? []).map((link) => `<tr><td>${escapeHtml(link.url)}</td><td>${escapeHtml(link.status ?? link.error ?? "Unavailable")}</td><td>${escapeHtml(link.finalUrl || "")}</td><td class="${link.result === "pass" ? "ok" : link.result === "fail" ? "bad" : "warn"}">${escapeHtml(link.result)}</td></tr>`).join("")}</tbody></table></details>` : ""}
      ${result.sectionText ? `<section class="evidence"><h3>Detected section content</h3><pre>${escapeHtml(result.sectionText)}</pre></section>` : ""}
      ${result.mainText ? `<details><summary>Main content text</summary><pre>${escapeHtml(result.mainText)}</pre></details>` : ""}
      ${result.screenshot ? `<section class="evidence"><h3>Visible-tab screenshot</h3><img src="${result.screenshot}" alt="Screenshot of ${escapeHtml(result.region)}"></section>` : ""}
    </article>`;
  }).join("");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Website QA validation report</title><style>
  *{box-sizing:border-box}body{margin:0;background:#f4f5f7;color:#20252d;font:13px/1.55 Inter,system-ui,sans-serif}.shell{max-width:1180px;margin:auto;padding:28px}header{display:flex;justify-content:space-between;gap:20px;align-items:center}.summary{display:flex;gap:10px;margin:18px 0}.summary span,.meta div{background:#fff;border:1px solid #dde1e6;border-radius:5px;padding:10px}.case{background:#fff;border:1px solid #dde1e6;border-radius:6px;margin:16px 0;padding:18px}.case>header{border-bottom:1px solid #eceef1;padding-bottom:14px}.eyebrow{font-size:10px;color:#78818d;text-transform:uppercase;letter-spacing:.12em}.case h2{margin:3px 0 0;font-size:16px}.case header p{margin:2px 0;color:#737d89}.badge{font-weight:700;font-size:10px;border-radius:999px;padding:4px 9px}.case.pass .badge{background:#e8f7ed;color:#15713a}.case.fail .badge{background:#fdebec;color:#b42318}.target{display:block;margin:12px 0;color:#4b617a;overflow-wrap:anywhere}.meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:14px 0}.meta dt{font-size:10px;color:#7d8590;text-transform:uppercase}.meta dd{margin:3px 0 0;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}th,td{text-align:left;border-top:1px solid #eceef1;padding:8px}th{font-size:10px;color:#747d89;text-transform:uppercase}.ok{color:#15713a;font-weight:700}.bad{color:#b42318;font-weight:700}.warn{color:#8a5b00;font-weight:700}.error{margin-top:12px;border:1px solid #f2c8c4;background:#fff7f6;border-radius:4px;padding:10px;color:#9f271f}.evidence{margin-top:16px}.evidence h3{font-size:12px;margin:0 0 6px}pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;background:#f7f8fa;border:1px solid #e5e8ec;border-radius:4px;padding:10px;color:#4c5663;max-height:360px;overflow:auto}img{display:block;max-width:100%;border:1px solid #e0e3e7;border-radius:4px}details{margin-top:12px}summary{cursor:pointer;color:#4b5f75}@media(max-width:700px){.shell{padding:14px}.meta{grid-template-columns:1fr}}</style></head><body><main class="shell"><header><div><span class="eyebrow">Website QA</span><h1>Detailed validation report</h1><p>Generated ${escapeHtml(new Date().toLocaleString())}</p></div></header><div class="summary"><span><strong>${state.results.length}</strong> checked</span><span><strong>${passed}</strong> passed</span><span><strong>${failed}</strong> failed</span></div>${rows}</main></body></html>`;
  const reportUrl = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = reportUrl;
  link.download = `website-qa-report-${new Date().toISOString().replace(/[:.]/g, "-")}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(reportUrl), 1000);
}

$("reload").addEventListener("click", loadWebsites);
$("website").addEventListener("change", () => {
  state.selectedRegionIds.clear();
  state.activeRegion = "EMEA";
  renderRegionTabs();
  renderRegions();
});
$("select-all").addEventListener("change", () => {
  const group = groupedRegions().find((item) => item.name === state.activeRegion);
  for (const region of group?.regions ?? []) {
    if ($("select-all").checked) state.selectedRegionIds.add(region.id);
    else state.selectedRegionIds.delete(region.id);
  }
  renderRegionTabs();
  renderRegions();
});
$("preview").addEventListener("click", generatePreview);
$("run").addEventListener("click", runValidation);
$("stop").addEventListener("click", () => { state.stop = true; });
$("export").addEventListener("click", exportReport);

chrome.storage.local.get("backend").then(({ backend }) => {
  if (backend) $("backend").value = backend;
  return loadWebsites();
});
