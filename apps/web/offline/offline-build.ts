import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin, Rollup } from "vite";

/** What opens without a signal: these modules and everything they import. */
const PARTS = [
  /\/entries\/arena\.js$/,
  /\/training\/TrainingSection\.js$/,
  /\/training\/TrainingFlow\.js$/,
  /\/training\/RunFlow\.js$/,
  /\/i18n\/engine\.js$/,
  /\/i18n\/catalogs\/[^/]+\/(common|play)\.js$/,
];
/** Unhashed files of the frame around every page. */
const SHELL = [
  "/hooma-appearance.js",
  "/brand/hooma-wordmark.webp",
  "/navigation/athletes-jumping-man.svg",
  "/navigation/home.svg",
  "/navigation/hoomab.svg",
  "/navigation/play.svg",
];
const FONT = /-latin(-ext)?-\d+-normal-[^/]+\.woff2$/;
const TELEGRAM = '<script src="https://telegram.org/js/telegram-web-app.js"></script>';
/** The tag that opens Telegram's own script would hold the page back while there is no signal. */
const TELEGRAM_ONLY_INSIDE = `<script>if(location.hash.includes("tgWebApp")||sessionStorage.getItem("__telegram__initParams"))document.write('<script src="https://telegram.org/js/telegram-web-app.js"><\\/script>')</script>`;

/** Files of this build the kept page needs: scripts, their styles and the Latin fonts. */
export function offlineFiles(bundle: Rollup.OutputBundle): string[] {
  const files = new Set<string>();
  const seen = new Set<string>();
  const add = (name: string) => {
    const chunk = bundle[name];
    if (seen.has(name) || chunk?.type !== "chunk") return;
    seen.add(name);
    files.add(name);
    for (const style of chunk.viteMetadata?.importedCss ?? []) files.add(style);
    for (const asset of chunk.viteMetadata?.importedAssets ?? [])
      if (FONT.test(asset)) files.add(asset);
    chunk.imports.forEach(add);
  };
  const chunks = Object.values(bundle).filter((item) => item.type === "chunk");
  for (const part of PARTS)
    if (!chunks.some(({ moduleIds }) => moduleIds.some((id) => part.test(id))))
      throw new Error(`Offline training: ${part} is not in this build`);
  for (const { fileName, isEntry, moduleIds } of chunks)
    if (isEntry || moduleIds.some((id) => PARTS.some((part) => part.test(id)))) add(fileName);
  // Fonts are named by the styles, which the scripts import.
  for (const name of Object.keys(bundle)) if (FONT.test(name)) files.add(name);
  return [...files].sort().map((name) => `/${name}`);
}

/** The page without what only a signal can bring. */
export function offlinePage(html: string): string {
  if (html.split(TELEGRAM).length !== 2)
    throw new Error("Offline training: the Telegram script tag in index.html has changed");
  return html
    .replace(TELEGRAM, () => TELEGRAM_ONLY_INSIDE)
    .replace(/<link\b[^>]*https:\/\/fonts\.(googleapis|gstatic)\.com[^>]*>\s*/g, "");
}

/** Writes /hooma-offline.js for exactly this build. */
export function offlineTraining({ enabled }: { readonly enabled: boolean }): Plugin {
  const here = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
  let publicDir = "";
  return {
    name: "hooma-offline-training",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const emit = (source: string) =>
          this.emitFile({ type: "asset", fileName: "hooma-offline.js", source });
        if (!enabled) return void emit(here("./worker-off.js"));
        const index = bundle["index.html"];
        if (index?.type !== "asset")
          throw new Error("Offline training: no index.html in this build");
        const page = offlinePage(String(index.source));
        const files = [...offlineFiles(bundle), ...SHELL];
        const worker = here("./worker.js");
        const hash = createHash("sha256").update(worker).update(page).update(files.join());
        // Read, not only named: these keep their name when they change, and a missing one must fail.
        for (const name of SHELL) hash.update(readFileSync(path.join(publicDir, name)));
        const build = { version: hash.digest("hex").slice(0, 16), page, files };
        emit(`const BUILD = ${JSON.stringify(build)};\n${worker}`);
      },
    },
  };
}
