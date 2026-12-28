import assert from "node:assert/strict";
import test from "node:test";
import { $Enums } from "@prisma/client";
import { notificationListQuerySchema } from "@hooma/contracts/notifications";
import * as repositoryModule from "../apps/api/src/modules/notifications/infrastructure/prisma-user-notification.repository.js";
import enInbox from "../packages/ui/src/i18n/catalogs/en/inbox.js";
import arInbox from "../packages/ui/src/i18n/catalogs/ar/inbox.js";
import frInbox from "../packages/ui/src/i18n/catalogs/fr/inbox.js";
import itInbox from "../packages/ui/src/i18n/catalogs/it/inbox.js";
import esInbox from "../packages/ui/src/i18n/catalogs/es/inbox.js";
import ptBrInbox from "../packages/ui/src/i18n/catalogs/pt-BR/inbox.js";
import deInbox from "../packages/ui/src/i18n/catalogs/de/inbox.js";
import * as controlModule from "../apps/web/src/notifications/UserNotificationControl.js";

const expectedCategories = [
  "whistle",
  "rides",
  "bookings",
  "arena",
  "teams",
  "games",
  "tournaments",
  "moderation",
  "security",
] as const;

test("every notification type is in exactly one category", () => {
  const categoryTypes = (repositoryModule as { categoryTypes?: Record<string, readonly string[]> })
    .categoryTypes;
  assert.ok(categoryTypes, "categoryTypes must be exported from PrismaUserNotificationRepository");

  const schemaCategories = notificationListQuerySchema.shape.category.unwrap().options;
  assert.deepEqual([...schemaCategories].sort(), [...expectedCategories].sort());
  assert.deepEqual(Object.keys(categoryTypes).sort(), [...expectedCategories].sort());

  const prismaTypes = Object.values($Enums.UserNotificationType);
  const seen = new Map<string, string>();
  const duplicates: string[] = [];

  for (const [category, types] of Object.entries(categoryTypes)) {
    for (const type of types) {
      if (seen.has(type)) {
        duplicates.push(`${type} (${seen.get(type)} & ${category})`);
      } else {
        seen.set(type, category);
      }
    }
  }

  assert.deepEqual(duplicates, [], `Duplicate notification types: ${duplicates.join(", ")}`);
  assert.deepEqual([...seen.keys()].sort(), [...prismaTypes].sort());

  const inboxCategories = (
    controlModule as { inboxCategories?: readonly { readonly key: string }[] }
  ).inboxCategories;
  assert.ok(inboxCategories, "inboxCategories must be exported from UserNotificationControl");
  assert.deepEqual(inboxCategories.map(({ key }) => key).sort(), [...expectedCategories].sort());

  const catalogs = {
    en: enInbox,
    ar: arInbox,
    fr: frInbox,
    it: itInbox,
    es: esInbox,
    "pt-BR": ptBrInbox,
    de: deInbox,
  };
  for (const [lang, catalog] of Object.entries(catalogs)) {
    for (const category of expectedCategories) {
      const value = (catalog as Record<string, unknown>)[category];
      assert.equal(
        typeof value === "string" && value.trim().length > 0,
        true,
        `Missing ${lang} inbox catalog label for category "${category}"`,
      );
    }
  }
});
