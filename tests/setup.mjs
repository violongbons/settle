// Lets `node --test` load the app's TypeScript from src/ without a build step or new dependencies.
// Node strips the types itself (v22.18+/v24); this only fills the gaps in how the app's imports are written:
// extensionless relative paths ("./calculate") and the "@/..." alias from tsconfig.json.
// @supabase/ssr is replaced with a stub: its CommonJS build hides its exports from Node's ESM loader, and the
// tests never talk to a real database (anything that needs one is handed a fake client instead).
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = new URL("../src/", import.meta.url);
const EXTENSIONS = [".ts", ".tsx", "/index.ts"];

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@supabase/ssr") return { url: "settle-test:supabase-ssr", shortCircuit: true };
    let target = null;
    if (specifier.startsWith("@/")) target = new URL(specifier.slice(2), SRC);
    else if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
      target = new URL(specifier, context.parentURL);
    }
    if (target && !existsSync(fileURLToPath(target))) {
      for (const ext of EXTENSIONS) {
        const candidate = fileURLToPath(target) + ext;
        if (existsSync(candidate)) return nextResolve(pathToFileURL(candidate).href, context);
      }
    }
    return nextResolve(target ? target.href : specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "settle-test:supabase-ssr") {
      const fail = "() => { throw new Error('Tests must not open a real Supabase connection.'); }";
      return { format: "module", shortCircuit: true, source: `export const createBrowserClient = ${fail};\nexport const createServerClient = ${fail};\n` };
    }
    // The app's .ts files are ES modules; saying so up front skips Node's "MODULE_TYPELESS_PACKAGE_JSON" warning
    // without setting "type": "module" in package.json, which would change how Next.js loads its config files.
    if (url.startsWith("file:") && /\.ts$/.test(url)) return nextLoad(url, { ...context, format: "module-typescript" });
    return nextLoad(url, context);
  },
});
