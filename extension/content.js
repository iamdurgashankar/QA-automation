function normalize(value) {
  return (value || "").replace(/\s+/g, " ").trim();
}

function isVisible(element) {
  const rect = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
}

function validUrl(url) {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function snippetFingerprints(root) {
  const fingerprints = [];
  for (const element of root.querySelectorAll("[id], [data-testid], [data-component], [aria-label], img[alt]")) {
    for (const attribute of ["id", "data-testid", "data-component", "aria-label", "alt"]) {
      const value = element.getAttribute(attribute);
      if (value) fingerprints.push({ attribute, value, tag: element.tagName.toLowerCase() });
    }
  }
  const textParts = [...root.querySelectorAll("h1,h2,h3,h4,h5,h6,p,a,button,span")]
    .map((element) => normalize(element.textContent))
    .filter((text) => text.length >= 3)
    .filter((text) => !/^(javascript|read more|learn more)$/i.test(text));
  const rootText = normalize(root.textContent);
  return {
    fingerprints: fingerprints.slice(0, 30),
    textParts: [...new Set(textParts)].slice(0, 30),
    rootText,
  };
}

function selectorForFingerprint(fingerprint) {
  const value = CSS.escape(fingerprint.value);
  if (fingerprint.attribute === "id") return `#${value}`;
  return `${fingerprint.tag}[${fingerprint.attribute}="${value}"]`;
}

function findSnippetMatch(source) {
  const template = document.createElement("template");
  template.innerHTML = source;
  const root = template.content.firstElementChild;
  if (!root) return null;
  const { fingerprints, textParts, rootText } = snippetFingerprints(root);
  const candidates = [...document.querySelectorAll(root.tagName.toLowerCase())].filter(isVisible);
  let best = null;
  for (const candidate of candidates) {
    const candidateText = normalize(candidate.textContent);
    const attributeHits = fingerprints.filter((fingerprint) => candidate.querySelector(selectorForFingerprint(fingerprint))).length;
    const textHits = textParts.filter((text) => candidateText.toLowerCase().includes(text.toLowerCase())).length;
    const exactText = rootText && candidateText.toLowerCase().includes(rootText.toLowerCase());
    const identityHits = fingerprints.length ? attributeHits / fingerprints.length : 0;
    const textRatio = textParts.length ? textHits / textParts.length : 0;
    const score = (exactText ? 100 : 0) + identityHits * 60 + textRatio * 40;
    const enoughEvidence = exactText || attributeHits > 0 || (textParts.length ? textRatio >= 0.6 : rootText.length >= 3 && candidateText.includes(rootText));
    if (enoughEvidence && (!best || score > best.score || (score === best.score && candidateText.length < best.length))) {
      best = { element: candidate, score, length: candidateText.length };
    }
  }
  return best?.element ?? null;
}

async function inspectPage(message) {
  const selector = message.selector ?? "";
  const expectedText = message.expectedText ?? "";
  const title = document.title.trim();
  const bodyText = normalize(document.body?.innerText);
  const sectionMode = Boolean(selector.trim() || expectedText.trim());
  const main = [...document.querySelectorAll("main, [role='main']")].find(isVisible);
  const allImages = [...document.images];
  const allLinks = [...new Set([...document.querySelectorAll("a[href]")].map((anchor) => anchor.href))].filter(validUrl);
  const result = {
    title,
    h1: document.querySelector("h1")?.textContent?.trim() || "",
    mainDetected: Boolean(main),
    mainText: normalize(main?.textContent).slice(0, 5000),
    bodyTextLength: bodyText.length,
    accessDenied: /access denied|security software|forbidden/i.test(`${title} ${bodyText.slice(0, 3000)}`),
    images: allImages
      .filter((image) => image.currentSrc || image.getAttribute("src"))
      .filter((image) => image.complete && !image.naturalWidth && isVisible(image))
      .map((image) => image.currentSrc || image.src)
      .slice(0, 100),
    links: allLinks,
    mode: sectionMode ? "section" : "page",
    sectionFound: false,
    sectionVisible: false,
    sectionText: "",
    selectorError: "",
  };
  if (!selector.trim()) {
    if (expectedText.trim()) result.selectorError = "Add a CSS selector or HTML snippet to use expected text.";
    return result;
  }

  try {
    const isHtml = selector.trim().startsWith("<");
    const findMatch = () => {
      if (isHtml) return findSnippetMatch(selector);
      const candidates = [...document.querySelectorAll(selector)].filter(isVisible);
      return candidates[0] ?? null;
    };
    let visible = findMatch();
    if (!visible) {
      const deadline = Date.now() + 8000;
      while (!visible && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        visible = findMatch();
      }
    }
    result.sectionFound = Boolean(visible);
    result.sectionVisible = Boolean(visible);
    if (visible) {
      result.sectionText = normalize(visible.textContent).slice(0, 5000);
      result.images = [...visible.querySelectorAll("img")]
        .filter((image) => image.currentSrc || image.getAttribute("src"))
        .filter((image) => image.complete && !image.naturalWidth && isVisible(image))
        .map((image) => image.currentSrc || image.src)
        .slice(0, 100);
      result.links = [...new Set([...visible.querySelectorAll("a[href]")].map((anchor) => anchor.href))]
        .filter(validUrl)
        .slice(0, 250);
      if (expectedText && !result.sectionText.toLowerCase().includes(expectedText.trim().toLowerCase())) {
        result.selectorError = "Section is visible but expected text was not found.";
      }
    }
  } catch (error) {
    result.selectorError = error.message;
  }
  return result;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "inspect-page") return;
  void inspectPage(message).then(sendResponse, (error) => sendResponse({ selectorError: error.message }));
  return true;
});
