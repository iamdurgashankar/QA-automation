import { z } from "zod";

const webUrl = z.string().max(2048).url().refine((value) => {
  const url = new URL(value);
  return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
}, "Use an HTTP(S) URL without credentials.");

export const websiteSchema = z.object({ name: z.string().trim().min(1).max(100) });
export const regionSchema = z.object({
  websiteId: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(30).regex(/^[a-zA-Z0-9_-]+$/),
  baseUrl: webUrl.refine((value) => !new URL(value).search && !new URL(value).hash, "Base URL cannot contain a query or fragment."),
  urlPrefix: z.string().trim().max(200).refine((value) => !/[?#]/.test(value) && !value.split("/").some((part) => part === "." || part === ".." || /%2e/i.test(part)), "Invalid prefix."),
  locale: z.string().trim().min(1).max(35),
  suffix: z.string().trim().max(30).refine((value) => !/[/?#]/.test(value), "Invalid suffix.").nullable(),
  active: z.boolean(),
});
export const runSchema = z.object({
  websiteId: z.string().min(1),
  sectionCode: z.string().trim().max(20000).optional(),
  expectedText: z.string().trim().max(2000).optional(),
  pages: z.array(z.object({
    regionId: z.string().min(1),
    slug: z.string().max(500),
    url: webUrl,
  })).min(1).max(100),
});
