import type { PrismaClient } from "@hooma/database";
import type { PhoneRepository } from "../application/phone-verification.service.js";

export class PrismaPhoneRepository implements PhoneRepository {
  constructor(private readonly db: PrismaClient) {}

  async findPhones(userIds: readonly string[]) {
    const rows = await this.db.userPhone.findMany({
      where: { userId: { in: [...userIds] } },
      select: { userId: true, e164: true },
    });
    return new Map(rows.map((row) => [row.userId, row.e164]));
  }

  async saveChallenge(userId: string, codeHash: string, expiresAt: Date) {
    await this.db.userPhoneChallenge.upsert({
      where: { userId },
      create: { userId, codeHash, expiresAt },
      update: { codeHash, expiresAt },
    });
  }

  claimChallenge(codeHash: string, e164: string, now: Date) {
    return this.db.$transaction(async (tx) => {
      const challenge = await tx.userPhoneChallenge.findUnique({ where: { codeHash } });
      if (!challenge || challenge.expiresAt <= now) return false;
      const spent = await tx.userPhoneChallenge.deleteMany({ where: { codeHash } });
      if (spent.count !== 1) return false;
      const { userId } = challenge;
      await tx.userPhone.deleteMany({ where: { e164, userId: { not: userId } } });
      await tx.userPhone.upsert({
        where: { userId },
        create: { userId, e164, verifiedAt: now },
        update: { e164, verifiedAt: now },
      });
      return true;
    });
  }
}
