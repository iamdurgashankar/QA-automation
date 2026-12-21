chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "inspect-page") return;
  const selector = message.selector ?? "";
  const expectedText = message.expectedText ?? "";
  const normalize = (value) => (value || "").replace(/\s+/g, " ").trim();
  const title = document.title.trim();
  const bodyText = normalize(document.body?.innerText);
  const sectionMode = Boolean(selector.trim() || expectedText.trim());
  const main = [...document.querySelectorAll("main, [role='main']")].find((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
  });
  const result = {
    title,
    h1: document.querySelector("h1")?.textContent?.trim() || "",
    mainDetected: Boolean(main),
    mainText: normalize(main?.textContent).slice(0, 5000),
    bodyTextLength: bodyText.length,
    accessDenied: /access denied|security software|forbidden/i.test(`${title} ${bodyText.slice(0, 3000)}`),
    images: [...document.images]
      .filter((image) => image.currentSrc || image.getAttribute("src"))
      .filter((image) => image.complete && !image.naturalWidth && image.getBoundingClientRect().width > 0)
      .map((image) => image.currentSrc || image.src)
      .slice(0, 100),
    links: [...new Set([...document.querySelectorAll("a[href]")]
      .map((anchor) => anchor.href)
      .filter((url) => /^https?:\/\//i.test(url)))]
      .filter((url) => {
        try {
          const parsed = new URL(url);
          return ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password;
        } catch {
          return false;
        }
      }),
    mode: sectionMode ? "section" : "page",
    sectionFound: false,
    sectionVisible: false,
    sectionText: "",
    selectorError: "",
  };
  if (!selector.trim()) {
    if (expectedText.trim()) result.selectorError = "Add a CSS selector or HTML snippet to use expected text.";
    sendResponse(result);
    return;
  }
  try {
    let matches;
    if (selector.trim().startsWith("<")) {
      const template = document.createElement("template");
      template.innerHTML = selector;
      const root = template.content.firstElementChild;
      matches = root ? [...document.querySelectorAll(root.tagName.toLowerCase())].filter((element) => {
        const expected = normalize(root.textContent);
        return !expected || normalize(element.textContent).includes(expected);
      }) : [];
    } else {
      matches = [...document.querySelectorAll(selector)];
    }
    result.sectionFound = matches.length > 0;
    const visible = matches.find((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
    });
    result.sectionVisible = Boolean(visible);
    result.sectionText = normalize(visible?.textContent).slice(0, 5000);
    if (visible) {
      const visibleImages = [...visible.querySelectorAll("img")];
      result.images = visibleImages
        .filter((image) => image.currentSrc || image.getAttribute("src"))
        .filter((image) => image.complete && !image.naturalWidth && image.getBoundingClientRect().width > 0)
        .map((image) => image.currentSrc || image.src)
        .slice(0, 100);
      result.links = [...new Set([...visible.querySelectorAll("a[href]")]
        .map((anchor) => anchor.href)
        .filter((url) => /^https?:\/\//i.test(url)))]
        .slice(0, 250);
    } else {
      result.images = [];
      result.links = [];
    }
    if (visible && expectedText && !result.sectionText.toLowerCase().includes(expectedText.trim().toLowerCase())) {
      result.selectorError = "Section is visible but expected text was not found.";
    }
  } catch (error) {
    result.selectorError = error.message;
  }
  sendResponse(result);
});
