import test from "node:test";
import assert from "node:assert/strict";
import { generateUrl } from "../lib/urls";
import { runSchema } from "../validators/schemas";

test("generates normalized region URLs with suffixes and queries", () => {
  assert.equal(generateUrl({ baseUrl: "https://example.com/root/", urlPrefix: "/en-gb/", suffix: ".html" }, "/about//team?x=1"), "https://example.com/root/en-gb/about/team.html?x=1");
});
test("rejects absolute URLs and traversal in slugs", () => {
  const region = { baseUrl: "https://example.com", urlPrefix: "", suffix: null };
  for (const slug of ["https://evil.test/", "//evil.test/", "../secret", "%2e%2e/secret"]) assert.throws(() => generateUrl(region, slug));
});

test("run input accepts bounded section code and rejects oversized snippets", () => {
  const input = { websiteId: "site", pages: [{ regionId: "region", slug: "/", url: "https://example.com/" }] };
  assert.equal(runSchema.safeParse({ ...input, sectionCode: ".hero" }).success, true);
  assert.equal(runSchema.safeParse({ ...input, sectionCode: "x".repeat(20001) }).success, false);
  assert.equal(runSchema.safeParse({ ...input, expectedText: "x".repeat(2001) }).success, false);
});
