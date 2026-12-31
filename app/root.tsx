import type { ReactNode } from "react";
import { Links, Meta, Outlet, Scripts, ScrollRestoration, isRouteErrorResponse } from "react-router";
import type { Route } from "./+types/root";
import "./styles/app.css";

const HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  "Permissions-Policy": "geolocation=(), microphone=(), payment=()",
};

export const middleware: Route.MiddlewareFunction[] = [
  async (_, next) => {
    const res = await next();
    for (const [k, v] of Object.entries(HEADERS)) res.headers.set(k, v);
    // Prices and stock change by the minute: no page may be kept and shown later. Photos set their own rule.
    if (!res.headers.has("Cache-Control")) res.headers.set("Cache-Control", "no-store");
    return res;
  },
];

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#8c0d3c" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const missing = isRouteErrorResponse(error) && error.status === 404;
  const [title, text] = !missing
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
    </main>
  );
}
