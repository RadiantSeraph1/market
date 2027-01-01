import { resolve } from "node:path";
import type { ServerBuild } from "react-router";
import { website } from "./app.ts";

const build = (await import(resolve("build/server/index.js"))) as ServerBuild;
website(build).listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? "0.0.0.0", (e) => { if (e) throw e; console.log("website started"); });
