import "server-only";
import http2 from "node:http2";
import http from "node:http";
import tls from "node:tls";

/**
 * Minimal HTTP/2 GET client. The Sensor Bio API REQUIRES HTTP/2 (HTTP/1.x gets 464),
 * and Node's global fetch speaks HTTP/1.1, so we use node:http2 directly.
 * Honors HTTPS_PROXY via an HTTP CONNECT tunnel (needed in sandboxed/corporate networks).
 */
export async function http2Get(url: string, headers: Record<string, string>, timeoutMs = 20000): Promise<{ status: number; body: string }> {
  const u = new URL(url);
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const noProxy = (process.env.NO_PROXY || process.env.no_proxy || "").split(",").map((s) => s.trim());
  const useProxy = proxy && !noProxy.includes(u.hostname);

  const connectSocket = (): Promise<tls.TLSSocket | undefined> =>
    new Promise((resolve, reject) => {
      if (!useProxy) return resolve(undefined);
      const p = new URL(proxy!);
      const req = http.request({ host: p.hostname, port: p.port || 80, method: "CONNECT", path: `${u.hostname}:443`, headers: { host: `${u.hostname}:443` } });
      req.setTimeout(timeoutMs, () => req.destroy(new Error("proxy CONNECT timeout")));
      req.on("connect", (res, socket) => {
        if (res.statusCode !== 200) return reject(new Error(`proxy CONNECT failed (${res.statusCode})`));
        const t = tls.connect({ socket, servername: u.hostname, ALPNProtocols: ["h2"] });
        t.once("secureConnect", () => resolve(t));
        t.once("error", reject);
      });
      req.on("error", reject);
      req.end();
    });

  const tunnel = await connectSocket();
  return new Promise((resolve, reject) => {
    const session = http2.connect(`https://${u.host}`, tunnel ? { createConnection: () => tunnel } : {});
    const done = (fn: () => void) => {
      clearTimeout(timer);
      session.close();
      fn();
    };
    const timer = setTimeout(() => done(() => reject(new Error("request timeout"))), timeoutMs);
    session.on("error", (e) => done(() => reject(e)));
    const req = session.request({ ":method": "GET", ":path": u.pathname + u.search, accept: "application/json", ...headers });
    let status = 0;
    const chunks: Buffer[] = [];
    req.on("response", (h) => (status = Number(h[":status"])));
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => done(() => resolve({ status, body: Buffer.concat(chunks).toString("utf8") })));
    req.on("error", (e) => done(() => reject(e)));
    req.end();
  });
}
