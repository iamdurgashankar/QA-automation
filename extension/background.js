const recentStatuses = new Map();

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

chrome.webRequest.onCompleted.addListener(
  (details) => {
    if (details.type === "main_frame" && details.tabId >= 0) {
      recentStatuses.set(details.tabId, {
        url: details.url,
        status: details.statusCode,
        completedAt: Date.now(),
      });
    }
  },
  { urls: ["http://*/*", "https://*/*"] }
);

chrome.webRequest.onErrorOccurred.addListener(
  (details) => {
    if (details.type === "main_frame" && details.tabId >= 0) {
      recentStatuses.set(details.tabId, {
        url: details.url,
        status: null,
        error: details.error,
        completedAt: Date.now(),
      });
    }
  },
  { urls: ["http://*/*", "https://*/*"] }
);

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "get-tab-status") {
    const status = recentStatuses.get(message.tabId);
    sendResponse({ status: status ?? null });
    return;
  }
  if (message.type === "check-links") {
    void checkLinks(message.urls).then((results) => sendResponse({ results }));
    return true;
  }
});

async function requestWithTimeout(url, method) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      method,
      redirect: "follow",
      credentials: "include",
      cache: "no-store",
      headers: { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
      signal: controller.signal,
    });
    return { status: response.status, ok: response.ok, finalUrl: response.url };
  } catch (error) {
    return { status: null, error: error.name === "AbortError" ? "Timed out" : error.message, finalUrl: "" };
  } finally {
    clearTimeout(timeout);
  }
}

async function checkOneLink(url) {
  let result = await requestWithTimeout(url, "HEAD");
  if (!result.status || result.status >= 400) result = await requestWithTimeout(url, "GET");
  if (result.status && result.status < 400) return { url, status: result.status, finalUrl: result.finalUrl, result: "pass" };
  if ([401, 403, 429].includes(result.status)) return { ...result, url, result: "blocked" };
  return { ...result, url, result: "fail" };
}

async function checkLinks(urls) {
  const queue = [...urls];
  const output = [];
  const workers = Array.from({ length: Math.min(6, queue.length) }, async () => {
    while (queue.length) {
      const url = queue.shift();
      if (url) output.push(await checkOneLink(url));
    }
  });
  await Promise.all(workers);
  return output;
}
