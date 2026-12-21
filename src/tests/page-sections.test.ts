import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { validatePage } from "../services/validation";

test("browser records visible landmarks as informational results without failing a page", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end("<!doctype html><title>Test</title><header>Header</header><main><h1>Page</h1></main><footer hidden>Footer</footer>");
  });

  test("CSS section can require expected text", async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end('<!doctype html><title>Banner</title><main><h1>Category</h1><section class="jumbotron"><button data-testid="banner">Buy now</button><h3>High Precision Chip Resistors</h3></section></main>');
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Cannot start test server");
    try {
      const browser = await chromium.launch({ headless: true });
      try {
        const context = await browser.newContext();
        const result = await validatePage(context, `http://127.0.0.1:${address.port}/`, '.jumbotron [data-testid="banner"]', "High Precision Chip Resistors");
        const check = result.issues.find((issue) => issue.type === "CODE_SECTION");
        assert.equal(check?.severity, "info");
        assert.match(check?.message ?? "", /expected text/);
        assert.match(result.sectionContent ?? "", /High Precision Chip Resistors/);
        assert.ok(result.sectionScreenshot);
        const wrong = await validatePage(context, `http://127.0.0.1:${address.port}/`, '.jumbotron [data-testid="banner"]', "Wrong title");
        assert.equal(wrong.status, "FAILED");
      } finally { await browser.close(); }
    } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Cannot start test server");
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext();
      const result = await validatePage(context, `http://127.0.0.1:${address.port}/`);
      assert.equal(result.status, "PASSED");
      assert.deepEqual(result.issues.filter((issue) => issue.type === "PAGE_SECTION").map((issue) => [issue.severity, issue.message]), [
        ["info", "Header: Detected"],
        ["info", "Main content: Detected"],
        ["info", "Footer: Not detected"],
      ]);
    } finally { await browser.close(); }
  } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
});

test("browser validates pasted selectors and HTML sections", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end('<!doctype html><title>Test</title><main><h1>Page</h1><section class="hero">Featured offer</section></main>');
  });

  test("lazy image placeholders and a missing H1 do not make a loaded page fail", async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end('<!doctype html><title>Storefront</title><main><img data-src="/hero.jpg" width="600" height="300" alt="Hero"><p>Loaded content</p></main>');
    });

    test("link checks retry rejected HEAD requests with GET", async () => {
      const server = createServer((request, response) => {
        if (request.method === "HEAD" && request.url === "/destination") {
          response.writeHead(503).end();
          return;
        }
        response.writeHead(200, { "Content-Type": "text/html" });
        response.end('<!doctype html><title>Links</title><main><h1>Links</h1><a href="/destination">Destination</a></main>');
      });

      test("access-denied pages are reported as blocked instead of missing the requested section", async () => {
        const server = createServer((_request, response) => {
          response.writeHead(403, { "Content-Type": "text/html" });
          response.end("<!doctype html><title>403 Error</title><h1>Access Denied</h1><p>Security software blocked this session.</p>");
        });
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        const address = server.address();
        if (!address || typeof address === "string") throw new Error("Cannot start test server");
        try {
          const browser = await chromium.launch({ headless: true });
          try {
            const context = await browser.newContext();
            const result = await validatePage(context, `http://127.0.0.1:${address.port}/`, ".expected-section");
            assert.equal(result.status, "FAILED");
            assert.ok(result.issues.some((issue) => issue.type === "ACCESS_DENIED"));
            assert.ok(!result.issues.some((issue) => issue.type === "CODE_SECTION"));
          } finally { await browser.close(); }
        } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Cannot start test server");
      try {
        const browser = await chromium.launch({ headless: true });
        try {
          const context = await browser.newContext();
          const result = await validatePage(context, `http://127.0.0.1:${address.port}/`);
          assert.equal(result.status, "PASSED");
          assert.ok(!result.issues.some((issue) => issue.type === "BROKEN_LINK"));
        } finally { await browser.close(); }
      } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Cannot start test server");
    try {
      const browser = await chromium.launch({ headless: true });
      try {
        const context = await browser.newContext();
        const result = await validatePage(context, `http://127.0.0.1:${address.port}/`);
        assert.equal(result.status, "PASSED");
        assert.ok(result.issues.some((issue) => issue.type === "H1" && issue.severity === "warning"));
        assert.ok(!result.issues.some((issue) => issue.type === "BROKEN_IMAGE"));
      } finally { await browser.close(); }
    } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Cannot start test server");
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext();
      for (const code of [".hero", '<section class="hero">Featured offer</section>']) {
        const result = await validatePage(context, `http://127.0.0.1:${address.port}/`, code);
        const check = result.issues.find((issue) => issue.type === "CODE_SECTION");
        assert.deepEqual([check?.severity, check?.message], ["info", code.startsWith("<") ? "Pasted HTML section is present and visible." : "Pasted selector found 1 matching element, is visible."]);
      }
      const missing = await validatePage(context, `http://127.0.0.1:${address.port}/`, ".missing-section");
      assert.equal(missing.status, "FAILED");
      assert.ok(missing.issues.some((issue) => issue.type === "CODE_SECTION" && issue.severity === "error"));
    } finally { await browser.close(); }
  } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
});
