import { useEffect, type ReactNode } from "react";
import { Link, Links, Meta, Outlet, Scripts, ScrollRestoration, isRouteErrorResponse, useLocation, useRouteLoaderData } from "react-router";
import { testSite } from "../server/practice.ts";
import type { Route } from "./+types/root";
import "./lib/install";
import "./styles/app.css";

const HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000",
  "Permissions-Policy": "geolocation=(), microphone=(), payment=()",
};

export const middleware: Route.MiddlewareFunction[] = [
  async (_, next) => {
    const res = await next();
    for (const [k, v] of Object.entries(HEADERS)) res.headers.set(k, v);
    // Pages set a stricter one, with a code for their own scripts (entry.server.tsx).
    if (!res.headers.has("Content-Security-Policy")) res.headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    // Prices and stock change by the minute: no page may be kept and shown later. Photos set their own rule.
    if (!res.headers.has("Cache-Control")) res.headers.set("Cache-Control", "no-store");
    return res;
  },
];

export const loader = () => ({ test: testSite() });
export const shouldRevalidate = () => false;

export function Layout({ children }: { children: ReactNode }) {
  const test = (useRouteLoaderData("root") as { test: boolean } | undefined)?.test;
  const [, area, shop] = useLocation().pathname.split("/");
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#8c0d3c" />
        <link rel="manifest" href={area === "s" && shop ? `/s/${shop}/app.webmanifest` : area === "sell" ? "/sell/app.webmanifest" : "/app.webmanifest"} />
        <link rel="icon" href="/icon-192.png" />
        <link rel="apple-touch-icon" href="/icon-180.png" />
        <Meta />
        <Links />
      </head>
      <body>
        {test && <div className="trial no-print"><span>Test version. Nothing here is real.</span><Link to="/dev/inbox">Codes and texts</Link></div>}
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  useEffect(() => { if (import.meta.env.PROD) void navigator.serviceWorker?.register("/sw.js").catch(() => {}); }, []);
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const offline = !isRouteErrorResponse(error) && typeof navigator !== "undefined" && !navigator.onLine;
  const missing = isRouteErrorResponse(error) && error.status === 404;
  const [title, text] = offline
    ? ["You’re offline", "Turn your data on, then try again. If you just approved a payment, don’t pay again. Your order page updates once you’re back, and we’ll text you."]
    : !missing
    ? ["Something went wrong", "It’s not your phone. Wait a moment, then load this page again."]
    : error.data === "shop"
      ? ["We can’t find that shop", "Check the link with the seller. The name may have changed."]
      : error.data === "item"
        ? ["This item isn’t on sale", "The seller may have taken it down."]
        : error.data === "order"
          ? ["We can’t find that order", "Check that you opened the whole link from our text message."]
        : ["This page doesn’t exist", "Check the link and try again."];
  return (
    <main className="plain" style={{ paddingTop: 60 }}>
      <title>{title}</title>
      <div><h1>{title}</h1><p>{text}</p></div>
      {offline && <button type="button" className="btn" onClick={() => location.reload()}>Try again</button>}
    </main>
  );
}
