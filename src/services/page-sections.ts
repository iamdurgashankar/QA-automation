import type { Page } from "playwright";

const sections = [
  { name: "Header", selector: "header, [role='banner']" },
  { name: "Main content", selector: "main, [role='main']" },
  { name: "Footer", selector: "footer, [role='contentinfo']" },
] as const;

export async function inspectPageSections(page: Page) {
  const results: { name: string; detected: boolean }[] = [];
  for (const section of sections) {
    const matches = page.locator(section.selector);
    let detected = false;
    for (let i = 0, count = await matches.count(); i < count; i++) {
      if (await matches.nth(i).isVisible()) { detected = true; break; }
    }
    results.push({ name: section.name, detected });
  }
  return results;
}
