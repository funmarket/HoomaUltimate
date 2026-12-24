-- The Arena home gets its own managed PageBanner placement. It starts Off, like the first eleven did.
INSERT INTO "PageBannerPlacement" ("id", "enabled", "updatedAt") VALUES
  ('ARENA_TOP', false, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
