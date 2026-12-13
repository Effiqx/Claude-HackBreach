// HackCheck server. Uses only Node's built-in modules, so there is nothing to install on the server.
// - Serves the built website from ./dist
// - POST /api/breach/check  { "email": "..." }  -> breach results (backup route; the browser normally
//   asks the breach database directly)
// Works on cPanel "Setup Node.js App" (Phusion Passenger sets PORT) and anywhere else with Node 18.17+.

import http from "node:http";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { summarizeBreaches, breachesFromNames } from "./shared/summarizeBreaches.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, "dist");
// cPanel's Passenger may give a socket path instead of a number, so pass PORT through as it is.
const PORT = process.env.PORT || 3000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UPSTREAM_HEADERS = {
  Accept: "application/json",
  "User-Agent": "HackCheck/1.0 (+https://github.com/Effiqx/Claude-HackBreach)",
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self' https://api.xposedornot.com https://api.pwnedpasswords.com https://haveibeenpwned.com",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
};

// ---- Simple per-visitor rate limit for the API (30 scans a minute per IP) ----
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const windowStart = now - 60_000;
  const list = (hits.get(ip) ?? []).filter((t) => t > windowStart);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => t > windowStart)) hits.delete(k);
  return list.length > 30;
}

function clientIp(req) {
  // Passenger/Apache put the visitor's address in X-Forwarded-For; take the last hop it added.
  const fwd = String(req.headers["x-forwarded-for"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return fwd.at(-1) || req.socket.remoteAddress || "unknown";
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS });
  res.end(text);
}

async function readBody(req, limit = 2048) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error("too large"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function upstream(url, ms) {
  return fetch(url, { headers: UPSTREAM_HEADERS, signal: AbortSignal.timeout(ms) });
}

async function handleCheck(req, res) {
  if (rateLimited(clientIp(req))) return sendJson(res, 429, { error: "Too many checks in a short time. Wait a minute and try again." });

  let email;
  let diag = null;
  try {
    const body = JSON.parse(await readBody(req));
    email = String(body?.email ?? "").trim().toLowerCase();
    if (typeof body?.diag === "string") diag = body.diag.slice(0, 300);
  } catch (e) {
    return sendJson(res, e?.status ?? 400, { error: "Send an email address to check." });
  }
  if (!EMAIL_RE.test(email) || email.length > 254) return sendJson(res, 400, { error: "Enter a valid email address." });

  const enc = encodeURIComponent(email);
  let analyticsStatus = 0;
  let result = null;
  try {
    const r = await upstream(`https://api.xposedornot.com/v1/breach-analytics?email=${enc}`, 20_000);
    analyticsStatus = r.status;
    if (r.ok) result = summarizeBreaches(email, await r.json());
    else if (r.status === 404) result = summarizeBreaches(email, null);
  } catch (e) {
    console.error("breach-analytics failed:", e?.message ?? e);
  }

  // Cross-check with the simpler lookup when the detailed one found nothing or failed.
  let checkStatus = 0;
  let names = [];
  if (!result || result.breaches.length === 0) {
    try {
      const r = await upstream(`https://api.xposedornot.com/v1/check-email/${enc}`, 15_000);
      checkStatus = r.status;
      if (r.ok) {
        const j = await r.json();
        const list = Array.isArray(j?.breaches?.[0]) ? j.breaches[0] : Array.isArray(j?.breaches) ? j.breaches : [];
        names = list.flat().map(String).filter(Boolean);
      }
    } catch (e) {
      console.error("check-email failed:", e?.message ?? e);
    }
  }

  // Log counts only, never the email itself.
  const tag = createHash("sha256").update(email).digest("hex").slice(0, 10);
  console.log("scan", JSON.stringify({ tag, analyticsStatus, analyticsCount: result?.breaches.length ?? null, checkStatus, checkCount: names.length, client: diag }));

  if (names.length > 0) {
    return sendJson(res, 200, { ...(result ?? summarizeBreaches(email, null)), breaches: breachesFromNames(names), source: "server-list" });
  }
  if (result) return sendJson(res, 200, { ...result, source: "server" });
  if (analyticsStatus === 429 || checkStatus === 429) return sendJson(res, 429, { error: "The breach database is busy. Wait a few seconds and try again." });
  return sendJson(res, 502, { error: "The breach database didn't answer properly. Please try again in a moment." });
}

async function serveStatic(req, res) {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  } catch {
    res.writeHead(400).end("Bad request");
    return;
  }
  let file = path.normalize(path.join(DIST, urlPath));
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const s = await stat(file);
    if (s.isDirectory()) file = path.join(file, "index.html");
  } catch {
    file = path.join(DIST, "index.html"); // single-page app: unknown paths get the app
  }
  try {
    const data = await readFile(file);
    const ext = path.extname(file).toLowerCase();
    const hashed = file.includes(`${path.sep}assets${path.sep}`);
    res.writeHead(200, {
      "Content-Type": TYPES[ext] ?? "application/octet-stream",
      "Cache-Control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
      ...SECURITY_HEADERS,
    });
    if (req.method === "HEAD") res.end();
    else res.end(data);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found. Has the site been built (npm run build)?");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://x");
    if (pathname === "/api/breach/check" || pathname === "/api/breach/check/") {
      if (req.method !== "POST") return sendJson(res, 405, { error: "Use POST." });
      return await handleCheck(req, res);
    }
    if (pathname.startsWith("/api/")) return sendJson(res, 404, { error: "Not found." });
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end("Method not allowed");
      return;
    }
    return await serveStatic(req, res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) sendJson(res, 500, { error: "Something went wrong on the server." });
  }
});

server.listen(PORT, () => console.log(`HackCheck running on port ${PORT}`));
