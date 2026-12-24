import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";

export type PhoneVerificationConfig = {
  /** HOOMA's WhatsApp number, digits only. */
  readonly number: string;
  readonly appSecret: string;
  readonly verifyToken: string;
};

export interface PhoneRepository {
  findPhones(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
  saveChallenge(userId: string, codeHash: string, expiresAt: Date): Promise<void>;
  /** Spends an unexpired code and gives its owner this number, taking it from any other account. */
  claimChallenge(codeHash: string, e164: string, now: Date): Promise<boolean>;
}

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_LENGTH = 8;
const CODE_MINUTES = 10;
const CODE_PATTERN = new RegExp(`\\bHM-([${CODE_ALPHABET}]{${CODE_LENGTH}})\\b`, "i");

const hash = (code: string) => createHash("sha256").update(code.toUpperCase()).digest("hex");

function sameText(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Proof of a WhatsApp number without sending anything: the member sends a one-time code to HOOMA's
 * number and Meta's signed webhook reports which number sent it.
 */
export class PhoneVerificationService {
  constructor(
    private readonly phones: PhoneRepository,
    private readonly config: PhoneVerificationConfig | null,
  ) {}

  get available(): boolean {
    return this.config !== null;
  }

  async phoneOf(userId: string): Promise<string | null> {
    return (await this.phones.findPhones([userId])).get(userId) ?? null;
  }

  phonesOf(userIds: readonly string[]) {
    return this.phones.findPhones(userIds);
  }

  async start(userId: string, now = new Date()) {
    if (!this.config) return null;
    const code = Array.from(
      { length: CODE_LENGTH },
      () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
    ).join("");
    const expiresAt = new Date(now.getTime() + CODE_MINUTES * 60_000);
    await this.phones.saveChallenge(userId, hash(code), expiresAt);
    const text = `Verify my number on HOOMA. Code HM-${code}`;
    return {
      url: `https://wa.me/${this.config.number}?text=${encodeURIComponent(text)}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  isWebhookToken(token: string): boolean {
    return this.config !== null && sameText(token, this.config.verifyToken);
  }

  isSignedByMeta(body: Buffer, signature: string): boolean {
    if (!this.config) return false;
    const digest = createHmac("sha256", this.config.appSecret).update(body).digest("hex");
    return sameText(signature, `sha256=${digest}`);
  }

  /** `sender` is WhatsApp's own id for the sending number; other messages are ignored. */
  async receive(sender: string, text: string, now = new Date()): Promise<void> {
    const code = CODE_PATTERN.exec(text)?.[1];
    if (!code || !/^\d{8,15}$/.test(sender)) return;
    await this.phones.claimChallenge(hash(code), `+${sender}`, now);
  }
}
