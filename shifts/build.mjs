// Build the UI and the server-side scheduling module.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
const result = await build({
  entryPoints: ["src/client.tsx"],
  bundle: true,
  format: "esm",
  outfile: "web/app.js",
  jsx: "automatic",
  target: ["es2021", "safari15"],
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  metafile: true,
});
if (Object.keys(result.metafile.inputs).some((path) => /december|lib\/initial|lib\/roster|server\//.test(path)))
  throw Error("Server data in browser build");
const css = await Promise.all(
  ["globals", "roster", "week", "month", "team", "payroll", "../recipes/cards", "../requests/requests", "auto-plan"].map((name) => readFile("src/app/" + name + ".css", "utf8")),
);
await writeFile("web/app.css", css.join("\n"));
await build({
  entryPoints: ["src/domain.ts"],
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  outfile: "server/domain.mjs",
});
