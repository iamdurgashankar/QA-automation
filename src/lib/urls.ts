export type RegionUrl = {
  baseUrl: string;
  urlPrefix: string;
  suffix: string | null;
};

export function generateUrl(region: RegionUrl, slug: string): string {
  const base = new URL(region.baseUrl);
  if (base.search || base.hash) throw new Error("Region base URLs cannot contain a query or fragment.");
  if (/^[a-z][a-z0-9+.-]*:/i.test(slug) || slug.startsWith("//")) {
    throw new Error("Slugs must be relative paths, not URLs.");
  }
  const [path, ...queryParts] = slug.trim().split("?");
  if (path.includes("#") || path.split("/").some((part) => part === "." || part === ".." || /%2e/i.test(part))) {
    throw new Error("Slugs cannot contain fragments or path traversal.");
  }
  base.pathname = [base.pathname, region.urlPrefix, path].join("/").replace(/\/+/g, "/");
  if (region.suffix && path) base.pathname += region.suffix;
  if (queryParts.length) base.search = queryParts.join("?");
  return base.toString();
}
