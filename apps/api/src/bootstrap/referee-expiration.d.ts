import type { PrismaClient } from "@hooma/database";

export function expireRefereeBoards(database: PrismaClient, cutoff?: Date): Promise<number>;
