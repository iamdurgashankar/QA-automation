import { createServer, type IncomingHttpHeaders, type IncomingMessage } from "node:http";
import { lookup } from "node:dns/promises";
import { connect, isIP, type Socket } from "node:net";
import { randomBytes } from "node:crypto";
import ipaddr from "ipaddr.js";

export function isPublicAddress(address: string): boolean {
  try {
    const parsed = ipaddr.process(address);
    return parsed.range() === "unicast";
  } catch {
    return false;
  }
}

async function publicAddress(hostname: string): Promise<string> {
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error("Target resolves to a non-public or unavailable address.");
  }
  return addresses[0].address;
}

function allowedTarget(host: string, port: number) {
  if (!host || ![80, 443].includes(port)) throw new Error("Only public HTTP(S) ports 80 and 443 are allowed.");
}

export async function createSecureProxy() {
  const username = randomBytes(16).toString("hex");
  const password = randomBytes(24).toString("hex");
  const auth = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
  const sockets = new Set<Socket>();
  const server = createServer((req, res) => {
    if (req.headers["proxy-authorization"] !== auth) {
      res.writeHead(407, { "Proxy-Authenticate": 'Basic realm="validation"' }).end();
      return;
    }
    let url: URL;
    try {
      url = new URL(req.url ?? "");
      if (url.protocol !== "http:" || url.username || url.password) throw new Error("Invalid proxy URL.");
      allowedTarget(url.hostname, Number(url.port || 80));
    } catch {
      res.writeHead(403).end("Blocked target.");
      return;
    }
    void publicAddress(url.hostname).then((address) => {
      const upstream = connect(Number(url.port || 80), address);
      upstream.setTimeout(15000, () => upstream.destroy());
      upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end("Upstream connection failed."); });
      req.on("error", () => upstream.destroy());
      res.on("error", () => upstream.destroy());
      upstream.once("connect", () => {
        const headers: IncomingHttpHeaders = { ...req.headers, host: url.host, connection: "close" };
        delete headers["proxy-authorization"];
        delete headers["proxy-connection"];
        const lines = Object.entries(headers).flatMap(([key, value]) => value === undefined ? [] : [`${key}: ${Array.isArray(value) ? value.join(", ") : value}`]);
        upstream.write(`${req.method} ${url.pathname}${url.search} HTTP/1.1\r\n${lines.join("\r\n")}\r\n\r\n`);
        req.pipe(upstream);
        upstream.pipe(res.socket!);
      });
    }).catch(() => { res.writeHead(403).end("Blocked target."); });
  });
  server.on("connect", (req: IncomingMessage, client, head) => {
    if (req.headers["proxy-authorization"] !== auth) {
      client.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="validation"\r\n\r\n');
      return;
    }
    let url: URL;
    try {
      url = new URL(`http://${req.url}`);
      allowedTarget(url.hostname, Number(url.port || 443));
    } catch {
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    void publicAddress(url.hostname).then((address) => {
      if (client.destroyed) return;
      const upstream = connect(Number(url.port || 443), address);
      upstream.setTimeout(15000, () => upstream.destroy());
      upstream.on("error", () => client.destroy());
      client.on("error", () => upstream.destroy());
      client.on("close", () => {
        if (!upstream.destroyed) upstream.destroy();
      });
      upstream.once("connect", () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
    }).catch(() => client.end("HTTP/1.1 403 Forbidden\r\n\r\n"));
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not start validation proxy.");
  return {
    server: `http://127.0.0.1:${address.port}`,
    username,
    password,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
