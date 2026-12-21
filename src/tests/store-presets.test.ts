import test from "node:test";
import assert from "node:assert/strict";
import { presetStores, presetWebsiteId } from "../lib/store-presets";
import { generateUrl } from "../lib/urls";
import { regionSchema, runSchema } from "../validators/schemas";

test("preset stores are uniquely identified and valid region configurations", () => {
  const codes = presetStores.map((store) => store.code);
  assert.equal(new Set(codes).size, codes.length);
  for (const store of presetStores) {
    assert.equal(regionSchema.safeParse({ ...store, websiteId: presetWebsiteId }).success, true, store.code);
  }
  assert.deepEqual(
    ["APAC", "EMEA", "NA"].map((group) => codes.filter((code) => code.startsWith(`${group}_`)).length),
    [16, 49, 7],
  );
});

test("relative paths retain locale prefixes from store presets", () => {
  const expected: Record<string, string> = {
    APAC_en_CN: "https://www.element14.cn/en-CN/products",
    EMEA_en_DE: "https://de.farnell.com/en-DE/products",
    NA_es_US: "https://www.newark.com/es/products",
    NA_en_CA: "https://canada.newark.com/products",
  };
  for (const [code, url] of Object.entries(expected)) {
    const store = presetStores.find((item) => item.code === code);
    assert.ok(store);
    assert.equal(generateUrl(store, "/products"), url);
  }
});

test("one run can validate every preset store but rejects more than 100 pages", () => {
  const pages = presetStores.map((store) => ({ regionId: store.code, slug: "/", url: generateUrl(store, "/") }));
  assert.equal(runSchema.safeParse({ websiteId: presetWebsiteId, pages }).success, true);
  assert.equal(runSchema.safeParse({ websiteId: presetWebsiteId, pages: Array.from({ length: 101 }, () => pages[0]) }).success, false);
});
