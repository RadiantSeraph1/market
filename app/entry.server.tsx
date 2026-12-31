import { randomBytes } from "node:crypto";
import { PassThrough } from "node:stream";
import { createReadableStreamFromReadable } from "@react-router/node";
import { isbot } from "isbot";
import { renderToPipeableStream } from "react-dom/server";
import { ServerRouter, type EntryContext } from "react-router";

export const streamTimeout = 5_000;
const live = process.env.NODE_ENV === "production";

/** The framework's own page writer, plus one thing: only scripts carrying this page's one-time code may run. */
export default function handleRequest(request: Request, status: number, headers: Headers, context: EntryContext) {
  const nonce = randomBytes(16).toString("base64");
  headers.set("Content-Type", "text/html");
  headers.set("Content-Security-Policy", `frame-ancestors 'none'; object-src 'none'; base-uri 'self'${live ? `; script-src 'self' 'nonce-${nonce}'` : ""}`);
  if (request.method === "HEAD") return new Response(null, { status, headers });
  return new Promise<Response>((resolve, reject) => {
    let sent = false;
    const ready = () => {
      sent = true;
      const body = new PassThrough({ final(done) { clearTimeout(timer); done(); } });
      resolve(new Response(createReadableStreamFromReadable(body), { headers, status }));
      pipe(body);
    };
    const { pipe, abort } = renderToPipeableStream(<ServerRouter context={context} url={request.url} nonce={nonce} />, {
      nonce,
      [isbot(request.headers.get("user-agent") ?? "") ? "onAllReady" : "onShellReady"]: ready,
      onShellError: reject,
      onError(e) { status = 500; if (sent) console.error(e); },
    });
    const timer = setTimeout(abort, streamTimeout + 1000);
  });
}
