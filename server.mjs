import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, "frontend", "dist");
const PORT = Number(process.env.PORT) || 8080;
const API_UPSTREAM = process.env.API_UPSTREAM || "https://sovereign.nyc";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
};

const SPA_ROUTES = [
  /^\/$/,
  /^\/login(?:\/.*)?$/,
  /^\/dashboard(?:\/.*)?$/,
  /^\/alpha(?:\/.*)?$/,
  /^\/terms$/,
  /^\/privacy$/,
  /^\/contact$/,
];

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

function isSpaRoute(pathname) {
  return SPA_ROUTES.some((route) => route.test(pathname));
}

function cacheControlFor(pathname) {
  if (pathname.startsWith("/assets/")) {
    return "public, max-age=31536000, immutable";
  }
  if (pathname === "/" || pathname === "/index.html" || pathname === "/sw.js") {
    return "no-cache, no-store, must-revalidate";
  }
  if (pathname.endsWith(".html")) {
    return "no-cache, no-store, must-revalidate";
  }
  return "public, max-age=3600";
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function sendFile(req, res, filePath, statusCode, cachePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) {
    return false;
  }
  const headers = {
    ...SECURITY_HEADERS,
    "Content-Type": MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
    "Content-Length": stat.size,
    "Cache-Control": cacheControlFor(cachePath),
    "Last-Modified": stat.mtime.toUTCString(),
  };
  res.writeHead(statusCode, headers);
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  fs.createReadStream(filePath).on("error", () => res.destroy()).pipe(res);
  return true;
}

function send404(req, res) {
  const notFoundPath = path.join(DIST_DIR, "404.html");
  if (sendFile(req, res, notFoundPath, 404, "/404.html")) {
    return;
  }
  res.writeHead(404, {
    ...SECURITY_HEADERS,
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end("Not Found");
}

function resolveDistPath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\0")) {
    return null;
  }
  const normalized = path.posix.normalize(decoded);
  if (!normalized.startsWith("/")) {
    return null;
  }
  const candidate = path.resolve(DIST_DIR, `.${normalized}`);
  if (candidate !== DIST_DIR && !candidate.startsWith(`${DIST_DIR}${path.sep}`)) {
    return null;
  }
  return candidate;
}

function proxyApi(req, res) {
  const upstreamBase = new URL(API_UPSTREAM);
  const target = new URL(req.url, upstreamBase);
  if (target.origin !== upstreamBase.origin) {
    sendJson(res, 400, { error: "Invalid upstream request" });
    return;
  }

  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase()) && value !== undefined) {
      headers[key] = value;
    }
  }
  headers.host = upstreamBase.host;

  const transport = upstreamBase.protocol === "http:" ? http : https;
  const upstreamReq = transport.request(
    target,
    { method: req.method, headers },
    (upstreamRes) => {
      const responseHeaders = {};
      for (const [key, value] of Object.entries(upstreamRes.headers)) {
        if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase()) && value !== undefined) {
          responseHeaders[key] = value;
        }
      }
      res.writeHead(upstreamRes.statusCode || 502, responseHeaders);
      upstreamRes.pipe(res);
    }
  );

  upstreamReq.setTimeout(30_000, () => upstreamReq.destroy(new Error("Upstream API timeout")));
  upstreamReq.on("error", () => {
    if (!res.headersSent) {
      sendJson(res, 502, { error: "Upstream API unavailable" });
    } else {
      res.destroy();
    }
  });
  req.pipe(upstreamReq);
}

const server = http.createServer((req, res) => {
  try {
    if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
      if (req.url?.startsWith("/api/")) {
        proxyApi(req, res);
        return;
      }
      res.writeHead(405, { ...SECURITY_HEADERS, Allow: "GET, HEAD" });
      res.end();
      return;
    }

    const pathname = new URL(req.url || "/", "http://localhost").pathname;

    if (pathname === "/api/health") {
      sendJson(res, 200, { status: "ok", timestamp: new Date().toISOString() });
      return;
    }
    if (pathname.startsWith("/api/")) {
      proxyApi(req, res);
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { ...SECURITY_HEADERS, Allow: "GET, HEAD" });
      res.end();
      return;
    }

    const distPath = resolveDistPath(pathname);
    if (!distPath) {
      send404(req, res);
      return;
    }

    const indexFile = path.join(DIST_DIR, "index.html");
    if (pathname === "/" || pathname === "/index.html") {
      if (!sendFile(req, res, indexFile, 200, "/index.html")) send404(req, res);
      return;
    }

    if (sendFile(req, res, distPath, 200, pathname)) {
      return;
    }

    const ext = path.extname(pathname);
    if (!ext && isSpaRoute(pathname)) {
      if (!sendFile(req, res, indexFile, 200, "/index.html")) send404(req, res);
      return;
    }

    send404(req, res);
  } catch (error) {
    console.error("Request handling failed:", error);
    if (!res.headersSent) {
      sendJson(res, 500, { error: "Internal server error" });
    } else {
      res.destroy();
    }
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Agape Sovereign App Hosting server listening on http://0.0.0.0:${PORT}`);
});
