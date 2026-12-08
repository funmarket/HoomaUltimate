import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import type { WhistleBoardCursor } from "../application/whistle-board.service.js";

export function createWhistleBoardCursor(secret: string): WhistleBoardCursor {
  const key = secret
    ? createHmac("sha256", secret).update("hooma:whistle-board:cursor:v1").digest()
    : randomBytes(32);
  return {
    encode(userId, row) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(Buffer.from(userId));
      const encrypted = Buffer.concat([
        cipher.update(JSON.stringify([row.createdAt.toISOString(), row.id])),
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
        const [date, id] = JSON.parse(
          Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"),
        );
        const createdAt = new Date(date);
        return Number.isFinite(createdAt.getTime()) && typeof id === "string" && id
          ? { createdAt, id }
          : null;
      } catch {
        return null;
      }
    },
  };
}
