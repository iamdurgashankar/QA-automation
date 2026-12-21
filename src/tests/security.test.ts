import test from "node:test";
import assert from "node:assert/strict";
import { createServer, get } from "node:http";
import { isPublicAddress, createSecureProxy } from "../services/secure-proxy";
import { withValidationBrowser, validatePage } from "../services/validation";

test("rejects private, loopback and mapped addresses", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.169.254", "::1", "fc00::1", "::ffff:127.0.0.1"]) assert.equal(isPublicAddress(ip), false, ip);
  assert.equal(isPublicAddress("8.8.8.8"), true);
});
test("proxy rejects unauthorized connections", async () => {
  const proxy = await createSecureProxy();
  try {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      get(proxy.server, (response) => { response.resume(); resolve(response.statusCode); }).on("error", reject);
    });
    assert.equal(status, 407);
  } finally { await proxy.close(); }
});
test("API link requests cannot bypass the proxy to reach local services", async () => {
  let reached = false;
  const server = createServer((_request, response) => { reached = true; response.end("private"); });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Cannot start test server");
  try {
    await withValidationBrowser(async (context) => {
      try {
        const response = await context.request.get(`http://127.0.0.1:${address.port}/`, { timeout: 5000 });
        assert.notEqual(response.status(), 200, "Local service returned a successful response");
      } catch (error) {
        if (error instanceof assert.AssertionError) throw error;
      }
    });
    assert.equal(reached, false);
  } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
});
test("browser cannot navigate to localhost", async () => {
  const result = await withValidationBrowser((context) => validatePage(context, "http://127.0.0.1/"));
  assert.equal(result.status, "FAILED");
  assert.ok(result.issues.length);
});
