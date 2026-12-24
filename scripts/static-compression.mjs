import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const compressibleExtensions = new Set([".css", ".html", ".js", ".json", ".svg"]);
// Below about one network packet, compression saves nothing.
const MIN_BYTES = 1024;

const encoders = {
  br: (body) =>
    promisify(brotliCompress)(body, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 9,
        [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
      },
    }),
  gzip: (body) => promisify(gzip)(body, { level: 9 }),
};

export function isCompressible(file, size) {
  return size >= MIN_BYTES && compressibleExtensions.has(path.extname(file).toLowerCase());
}

/** The best supported encoding the client accepts, or null to send the file as it is. */
export function selectEncoding(acceptEncoding) {
  const weights = new Map();
  for (const entry of String(acceptEncoding ?? "").split(",")) {
    const [name, ...parameters] = entry.split(";").map((part) => part.trim().toLowerCase());
    if (!name) continue;
    const quality = parameters.find((parameter) => parameter.startsWith("q="));
    weights.set(name, quality ? Number(quality.slice(2)) || 0 : 1);
  }
  const accepts = (name) => (weights.get(name) ?? weights.get("*") ?? 0) > 0;
  return Object.keys(encoders).find(accepts) ?? null;
}

/**
 * Compressed copies of the built files, each made once per file version. The build directory is
 * fixed while the server runs, so the cache is bounded by the number of built files.
 */
export function createCompressedFileCache() {
  const copies = new Map();
  return function compressedFile(file, version, encoding) {
    const key = `${encoding}:${file}:${version}`;
    let copy = copies.get(key);
    if (!copy) {
      copy = readFile(file).then(encoders[encoding]);
      copies.set(key, copy);
      copy.catch(() => copies.delete(key));
    }
    return copy;
  };
}
