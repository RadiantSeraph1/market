import { createHmac, timingSafeEqual } from "node:crypto";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { createRequestHandler } from "@react-router/express";
import compression from "compression";
import express, { type Request, type Response } from "express";
import type { ServerBuild } from "react-router";
import { entryCode, testSite } from "./practice.ts";

/** The website's front door. BEHIND_PROXY=1 when a host handles https for us; without it every form would be refused as coming from another site.
 *  `files` is off where the host serves our scripts, icons and fonts itself. */
export function website(build: ServerBuild, files = true) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", process.env.BEHIND_PROXY === "1" ? 1 : false);
  app.use((req, _, next) => { delete req.headers["x-forwarded-host"]; next(); }); // the visitor can write this one
  if (files) app.use(compression());
  const code = entryCode();
  if (code) app.use(gate(code));
  if (files) serveFiles(app);
  app.all("/{*splat}", createRequestHandler({ build, mode: "production" }));
  return app;
}

function serveFiles(app: express.Express) {
  const client = resolve("build/client"), squeezed = new Set(readdirSync(`${client}/assets`).filter((f) => f.endsWith(".br")));
  // Scripts and styles were squeezed hard once, while building (scripts/squeeze.ts), so phones download less.
  app.get("/assets/:file", (req, res, next) => {
    const file = `${req.params.file}.br`;
    if (!squeezed.has(file)) return next();
    res.vary("Accept-Encoding");
    if (!req.acceptsEncodings("br")) return next();
    res.type(req.params.file.endsWith(".css") ? "css" : "js").set("Content-Encoding", "br");
    res.sendFile(file, { root: `${client}/assets`, immutable: true, maxAge: "1y" });
  });
  app.use("/assets", express.static(`${client}/assets`, { immutable: true, maxAge: "1y" }));
  app.use(express.static(client, { maxAge: "1h", setHeaders: (res, path) => { if (path.endsWith("sw.js")) res.setHeader("Cache-Control", "no-cache"); } }));
}

/** Keeps a site that is not open yet to people who have the passcode. Phones fetch the icon, app name and offline page without cookies, so those stay open. */
function gate(code: string) {
  const test = testSite(), name = test ? "DwaLive test version" : "DwaLive isn’t open yet", mark = (s: string) => createHmac("sha256", process.env.AUTH_SECRET ?? "").update(s).digest("base64url");
  const same = (a: string, b: string) => timingSafeEqual(Buffer.from(mark(a)), Buffer.from(mark(b)));
  const pass = mark(`pass:${code}`), tidy = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const OPEN = /^\/(healthz|sw\.js|offline\.html|icon-[a-z0-9]+\.png|assets\/[\w.-]+|(sell\/|s\/[a-z0-9-]+\/)?app\.webmanifest)$/;
  const form = express.urlencoded({ extended: false, limit: "2kb" });
  const letIn = (res: Response, to: string) => {
    res.cookie("test-site", pass, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 30 * 864e5, path: "/" });
    res.redirect(303, /^\/(?![/\\])/.test(to) ? to : "/");
  };
  const ask = (req: Request, res: Response, wrong: boolean, to: string) => {
    const area = /^\/(sell|s\/[a-z0-9-]+)(?:\/|$)/.exec(to)?.[0].replace(/\/$/, "") ?? "";
    const safe = to.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);
    res.status(401).set({ "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" })
      .send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${name}</title><meta name="theme-color" content="#8c0d3c"><link rel="manifest" href="${area}/app.webmanifest"><link rel="icon" href="/icon-192.png"><link rel="apple-touch-icon" href="/icon-180.png">
<style>*{box-sizing:border-box;margin:0}body{font:17px/1.45 system-ui,sans-serif;max-width:440px;padding:56px 20px;display:grid;gap:18px}h1{font-size:27px;line-height:1.1}label{display:block;font-weight:600;margin-bottom:6px}input,button{font:inherit;width:100%;min-height:54px;border-radius:7px}input{border:1px solid #94838a;background:#f4eff1;padding:0 14px}button{margin-top:14px;border:0;background:#8c0d3c;color:#fff;font-weight:700}.e{color:#a13a00}</style>
<h1>${name}</h1><p>${test ? "This is for trying things out. The shops and orders are invented and no money moves." : "We’re getting it ready. If you were given a passcode, type it here."}</p>
<form method="post" action="/test-site"><label for="code">Passcode</label><input id="code" name="code" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" required><input type="hidden" name="to" value="${safe}">${wrong ? '<p class="e" role="alert">That isn’t the passcode. Check it and try again.</p>' : ""}<button>Open DwaLive</button></form></html>`);
  };
  return (req: Request, res: Response, next: () => void) => {
    res.set("X-Robots-Tag", "noindex, nofollow");
    if (OPEN.test(req.path)) return next();
    // Paystack carries no passcode. Its messages are signed, and the page that reads them checks.
    if (!test && req.method === "POST" && req.path === "/hooks/paystack") return next();
    const had = /(?:^|;\s*)test-site=([\w-]+)/.exec(req.headers.cookie ?? "")?.[1];
    if (req.path === "/test-site" && req.method === "POST") return form(req, res, () => {
      const to = String(req.body?.to ?? "/").slice(0, 500);
      if (same(tidy(req.body?.code), tidy(code))) return letIn(res, to);
      setTimeout(() => ask(req, res, true, to), 500);
    });
    if (req.query.code && req.method === "GET" && same(tidy(req.query.code), tidy(code))) return letIn(res, req.path);
    if (had && same(had, pass)) return next();
    ask(req, res, false, req.method === "GET" ? req.originalUrl.replace(/\.data(\?.*)?$/, "") : "/");
  };
}
