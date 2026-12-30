import {
  interfaceLanguageUpdateSchema,
  type InterfaceLanguage,
} from "@hooma/contracts/interface-language";
import assert from "node:assert/strict";
import test from "node:test";
import { sign } from "@tma.js/init-data-node";
import type { ApiConfig } from "@hooma/config";
import type {
  IdentityRepository,
  MeRecord,
  ProfileRecord,
  ProfileWriteInput,
  SessionRecord,
  WebCredentialRecord,
} from "../apps/api/src/modules/identity/application/identity.repository.js";
import { IdentityService } from "../apps/api/src/modules/identity/application/identity.service.js";

const telegramBotToken = "integration-test-token";
const telegramInitData = sign(
  {
    user: {
      id: 279058397,
      first_name: "Vladislav",
      last_name: "Kibenko",
      username: "vdkfrost",
      language_code: "ru",
      is_premium: true,
    },
  },
  telegramBotToken,
  new Date(),
);

const config: ApiConfig = {
  NODE_ENV: "test",
  API_PORT: 3000,
  DATABASE_URL: "postgresql://test",
  REDIS_URL: undefined,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  SESSION_COOKIE_NAME: "hooma_session",
  SESSION_TTL_HOURS: 720,
  TELEGRAM_BOT_TOKEN: telegramBotToken,
  TELEGRAM_INIT_DATA_MAX_AGE_SECONDS: 0,
};

class FakeIdentityRepository implements IdentityRepository {
  credential: WebCredentialRecord | null = null;
  sessions = new Map<string, string>();
  meRecord: MeRecord | null = {
    id: "user-1",
    presentation: {
      username: "fan",
      displayName: "Fan",
      photoUrl: null,
      bio: null,
    },
    interfaceLanguage: null,
    platformRoles: [],
    managerCapabilities: [],
    communities: [],
    teams: [],
  };
  profileRecord: ProfileRecord | null = {
    id: "user-1",
    presentation: {
      username: "fan",
      displayName: "Fan",
      photoUrl: null,
      bio: null,
    },
    identities: [],
    player: null,
  };
  telegramUserId: string | null = null;
  telegramProvisionCount = 0;

  async createWebIdentity(input: { passwordHash: string }): Promise<string> {
    this.credential = {
      userId: "user-1",
      passwordHash: input.passwordHash,
      failedLoginCount: 0,
      lockedUntil: null,
    };
    return "user-1";
  }

  async findWebCredential(): Promise<WebCredentialRecord | null> {
    return this.credential;
  }

  async recordLoginFailure(
    userId: string,
    failedLoginCount: number,
    lockedUntil: Date | null,
  ): Promise<void> {
    if (this.credential) {
      this.credential = { ...this.credential, userId, failedLoginCount, lockedUntil };
    }
  }

  async recordLoginSuccess(): Promise<void> {
    if (this.credential) {
      this.credential = { ...this.credential, failedLoginCount: 0, lockedUntil: null };
    }
  }

  async createSession(userId: string, tokenHash: string): Promise<void> {
    this.sessions.set(tokenHash, userId);
  }

  async findActiveSession(tokenHash: string): Promise<SessionRecord | null> {
    const userId = this.sessions.get(tokenHash);
    return userId ? { userId } : null;
  }

  async revokeSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async findTelegramUserId(): Promise<string | null> {
    return this.telegramUserId;
  }

  async upsertTelegramIdentity(): Promise<string> {
    this.telegramProvisionCount += 1;
    this.telegramUserId = "telegram-user";
    return "telegram-user";
  }

  async searchActivePresentations() {
    return [];
  }

  async listReferees() {
    return { items: [], nextCursor: null };
  }

  async findProfile(): Promise<ProfileRecord | null> {
    return this.profileRecord;
  }

  identityWrites = 0;

  async addProfileIdentity(userId: string, identity: ProfileRecord["identities"][number]) {
    const record = this.profileRecord;
    if (!record || record.id !== userId || record.identities.includes(identity)) return;
    this.identityWrites++;
    this.profileRecord = { ...record, identities: [...record.identities, identity] };
  }

  async updateProfile(_userId: string, input: ProfileWriteInput): Promise<void> {
    const existingRating = this.profileRecord?.player?.overallRating ?? 50;
    this.profileRecord = {
      id: "user-1",
      presentation: {
        username: input.username,
        displayName: input.displayName,
        photoUrl: input.photoUrl,
        bio: input.bio,
      },
      identities: input.identities,
      refereeDirectoryOptIn:
        input.identities.includes("REFEREE") &&
        (input.refereeDirectoryOptIn ?? this.profileRecord?.refereeDirectoryOptIn ?? false),
      player:
        input.identities.includes("PLAYER") && input.player
          ? { ...input.player, overallRating: existingRating }
          : null,
    };
  }

  async updatePresentation(): Promise<void> {}

  async findMe(): Promise<MeRecord | null> {
    return this.meRecord;
  }

  async setInterfaceLanguage(userId: string, language: InterfaceLanguage): Promise<boolean> {
    if (!this.meRecord || this.meRecord.id !== userId) return false;
    this.meRecord = { ...this.meRecord, interfaceLanguage: language };
    return true;
  }
}

test("an account's interface language is saved by Identity and returned with the account", async () => {
  const repository = new FakeIdentityRepository();
  const service = new IdentityService(repository, config);
  assert.equal(repository.meRecord?.interfaceLanguage, null);
  assert.deepEqual(await service.updateInterfaceLanguage("user-1", { language: "ar" }), {
    language: "ar",
  });
  assert.equal(repository.meRecord?.interfaceLanguage, "ar");
  await assert.rejects(
    service.updateInterfaceLanguage("missing", { language: "fr" }),
    (error: { code?: string }) => error.code === "USER_NOT_FOUND",
  );
  assert.throws(() => interfaceLanguageUpdateSchema.parse({ language: "pt" }));
  assert.throws(() => interfaceLanguageUpdateSchema.parse({ language: "fr", timezone: "UTC" }));
});

test("web registration issues an opaque session and login verifies Argon2id hash", async () => {
  const repository = new FakeIdentityRepository();
  const service = new IdentityService(repository, config);
  const registration = await service.register({
    loginUsername: "Fan.Login",
    password: "correct horse battery staple",
    displayUsername: "Fan.Display",
    displayName: null,
    email: null,
  });
  assert.ok(registration.sessionToken.length >= 32);
  const login = await service.login({
    loginUsername: "fan.login",
    password: "correct horse battery staple",
  });
  assert.ok(login.sessionToken.length >= 32);
  assert.match(repository.credential?.passwordHash ?? "", /^\$argon2id\$/);
});

test("canonical profile update normalizes presentation and preserves read-only player rating", async () => {
  const repository = new FakeIdentityRepository();
  const service = new IdentityService(repository, config);
  const profile = await service.updateProfile("user-1", {
    username: "Player.One",
    displayName: " Player One ",
    photoUrl: null,
    bio: " Ready to play ",
    identities: ["PLAYER", "FAN"],
    player: {
      skillLevel: "INTERMEDIATE",
      preferredPositions: ["CM", "AM"],
    },
  });
  assert.equal(profile.presentation.username, "player.one");
  assert.equal(profile.presentation.displayName, "Player One");
  assert.equal(profile.presentation.bio, "Ready to play");
  assert.deepEqual(profile.identities, ["PLAYER", "FAN"]);
  assert.deepEqual(profile.player, {
    skillLevel: "INTERMEDIATE",
    preferredPositions: ["CM", "AM"],
    overallRating: 50,
  });
});

test("five failed web logins lock the credential", async () => {
  const repository = new FakeIdentityRepository();
  const service = new IdentityService(repository, config);
  await service.register({
    loginUsername: "coach",
    password: "correct horse battery staple",
    displayUsername: "coach",
    displayName: "Coach",
    email: null,
  });
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await assert.rejects(() => service.login({ loginUsername: "coach", password: "wrong" }));
  }
  assert.ok(repository.credential?.lockedUntil instanceof Date);
});

test("supplied invalid Telegram initData is classified invalid, never absent", async () => {
  const repository = new FakeIdentityRepository();
  const service = new IdentityService(repository, config);
  assert.deepEqual(await service.resolveTelegram("definitely-invalid"), { kind: "invalid" });
});

test("valid first-time Telegram visitor remains unregistered until explicit account provisioning", async () => {
  const repository = new FakeIdentityRepository();
  const service = new IdentityService(repository, config);
  assert.deepEqual(await service.resolveTelegram(telegramInitData), { kind: "unregistered" });
  assert.equal(repository.telegramProvisionCount, 0);
  assert.deepEqual(await service.provisionTelegramAccount(telegramInitData), {
    userId: "telegram-user",
  });
  assert.equal(repository.telegramProvisionCount, 1);
  assert.deepEqual(await service.resolveTelegram(telegramInitData), {
    kind: "valid",
    userId: "telegram-user",
  });
});

test("Referee activation is idempotent and preserves existing profile fields", async () => {
  const repository = new FakeIdentityRepository();
  repository.profileRecord = {
    ...repository.profileRecord!,
    identities: ["FAN", "ATHLETE", "PLAYER"],
    player: { skillLevel: "INTERMEDIATE", preferredPositions: ["CM"], overallRating: 50 },
    refereeDirectoryOptIn: false,
  };
  const service = new IdentityService(repository, config);
  const first = await service.enableProfileIdentity("user-1", "REFEREE");
  const second = await service.enableProfileIdentity("user-1", "REFEREE");
  assert.deepEqual(first.identities, ["FAN", "ATHLETE", "PLAYER", "REFEREE"]);
  assert.deepEqual(second, first);
  assert.deepEqual(first.player, repository.profileRecord.player);
  assert.equal(first.refereeDirectoryOptIn, false);
  assert.equal(repository.identityWrites, 1);
});
