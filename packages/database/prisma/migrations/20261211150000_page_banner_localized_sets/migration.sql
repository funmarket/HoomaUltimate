-- Localized PageBanner sets. Additive only: no existing slide or placement value is rewritten.
-- Existing slides keep locale NULL (current artwork) and every placement starts with
-- languageBanners = false, so public reads stay exactly as before until an Admin switches.
ALTER TABLE "PageBannerPlacement" ADD COLUMN "languageBanners" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PageBannerSlide" ADD COLUMN "locale" TEXT;

-- One slide order per current-artwork set and per language set. NULL locales are distinct in an
-- ordinary unique index, so each set gets its own partial unique index instead.
DROP INDEX "PageBannerSlide_placementId_sortOrder_key";
CREATE UNIQUE INDEX "PageBannerSlide_current_order_key" ON "PageBannerSlide"("placementId", "sortOrder") WHERE "locale" IS NULL;
CREATE UNIQUE INDEX "PageBannerSlide_locale_order_key" ON "PageBannerSlide"("placementId", "locale", "sortOrder") WHERE "locale" IS NOT NULL;
CREATE INDEX "PageBannerSlide_placementId_locale_enabled_sortOrder_idx" ON "PageBannerSlide"("placementId", "locale", "enabled", "sortOrder");
