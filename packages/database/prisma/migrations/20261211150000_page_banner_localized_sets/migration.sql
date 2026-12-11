-- Localized PageBanner sets. Additive only: no existing slide or placement value is rewritten.
-- Existing slides keep locale NULL (today's artwork), so public reads stay exactly as before
-- until an Admin publishes a language set.
ALTER TABLE "PageBannerSlide" ADD COLUMN "locale" TEXT;

-- One slide order for the current artwork, and one per language for its live set and for its
-- private staged set (enabled = live). NULL locales are distinct in an ordinary unique index, so
-- each gets its own partial unique index instead.
DROP INDEX "PageBannerSlide_placementId_sortOrder_key";
CREATE UNIQUE INDEX "PageBannerSlide_current_order_key" ON "PageBannerSlide"("placementId", "sortOrder") WHERE "locale" IS NULL;
CREATE UNIQUE INDEX "PageBannerSlide_locale_order_key" ON "PageBannerSlide"("placementId", "locale", "enabled", "sortOrder") WHERE "locale" IS NOT NULL;
CREATE INDEX "PageBannerSlide_placementId_locale_enabled_sortOrder_idx" ON "PageBannerSlide"("placementId", "locale", "enabled", "sortOrder");
