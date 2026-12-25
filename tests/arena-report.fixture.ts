import sharp from "sharp";
import type { ObjectStorage } from "@hooma/storage";

const files = new Map<string, { body: Uint8Array; contentType: string }>();
/** Photo storage that lives only as long as the test. */
export const memoryStorage: ObjectStorage = {
  async put(key, body, contentType) {
    files.set(key, { body, contentType });
    return { key, contentType, sizeBytes: body.byteLength };
  },
  async get(key) {
    const file = files.get(key);
    if (!file) throw new Error(`Missing ${key}`);
    return { ...file, sizeBytes: file.body.byteLength };
  },
  async remove(key) {
    files.delete(key);
  },
};

export const resultPhoto = async () =>
  new Uint8Array(
    await sharp({ create: { width: 90, height: 60, channels: 3, background: "#a01020" } })
      .jpeg()
      .toBuffer(),
  );

/** Sends one athlete's report the way the app does. */
export async function sendReport(
  url: string,
  headers: Record<string, string>,
  scores: { challengerScore: number; challengedScore: number },
  photo?: Uint8Array,
) {
  return fetch(url, {
    method: "POST",
    headers: {
      ...headers,
      "content-type": "image/jpeg",
      "x-hooma-challenger-score": String(scores.challengerScore),
      "x-hooma-challenged-score": String(scores.challengedScore),
    },
    body: photo ?? (await resultPhoto()),
  });
}
