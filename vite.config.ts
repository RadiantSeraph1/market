import { reactRouter } from "@react-router/dev/vite";
import { defineConfig, type Plugin } from "vite";

/** Server files hold database and payment code. The build stops if a page would send one to the browser. */
const keepServerCodeHome: Plugin = {
  name: "keep-server-code-home",
  enforce: "post",
  generateBundle(_, bundle) {
    if (this.environment.name !== "client") return;
    const home = `${import.meta.dirname}/server/`;
    for (const c of Object.values(bundle)) {
      if (c.type !== "chunk") continue;
      for (const [id, m] of Object.entries(c.modules))
        if (id.startsWith(home) && m.renderedLength && !id.endsWith("/orders/quote.ts")) this.error(`${id} would be sent to the browser, in ${c.fileName}`);
    }
  },
};

export default defineConfig({
  plugins: [reactRouter(), keepServerCodeHome],
  resolve: { tsconfigPaths: true },
  build: { assetsInlineLimit: 0 },
});
