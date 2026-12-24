-- Interface language choice. Additive only: existing accounts stay NULL (no choice yet) and keep
-- following Telegram/browser language hints until the person picks a language.
ALTER TABLE "User" ADD COLUMN "interfaceLanguage" TEXT;
