import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import type { WhistleListCursor } from "../application/whistle.repository.js";
import type { WhistleBoardCursor } from "../application/whistle-board.service.js";

function position(value: unknown): WhistleListCursor | null {
  if (!Array.isArray(value)) return null;
  const [date, id] = value;
  if (typeof date !== "string" || typeof id !== "string" || !id) return null;
  const createdAt = new Date(date);
  return Number.isFinite(createdAt.getTime()) ? { createdAt, id } : null;
}

function serialize(value: WhistleListCursor) {
  return [value.createdAt.toISOString(), value.id];
}

export function createWhistleBoardCursor(secret: string): WhistleBoardCursor {
  const key = secret
    ? createHmac("sha256", secret).update("hooma:whistle-board:cursor:v2").digest()
    : randomBytes(32);
  return {
    encode(userId, row) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(Buffer.from(userId));
      const encrypted = Buffer.concat([
        cipher.update(
          JSON.stringify([
            row.through.toISOString(),
            serialize(row.before),
            row.resume && serialize(row.resume),
          ]),
        ),
        cipher.final(),
      ]);
      return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64url");
    },
    decode(userId, value) {
      try {
        const bytes = Buffer.from(value, "base64url");
        const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
        decipher.setAAD(Buffer.from(userId));
        decipher.setAuthTag(bytes.subarray(12, 28));
        const [date, boundary, continuation] = JSON.parse(
          Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"),
        );
        const through = new Date(date);
        const before = position(boundary);
        const resume = position(continuation);
        return Number.isFinite(through.getTime()) && before && (!continuation || resume)
          ? { through, before, ...(resume ? { resume } : {}) }
          : null;
      } catch {
        return null;
      }
    },
  };
}
