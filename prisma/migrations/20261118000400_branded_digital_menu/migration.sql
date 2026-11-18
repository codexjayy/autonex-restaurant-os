-- AlterTable: Add restaurant branding fields to outlet_settings
ALTER TABLE "outlet_settings"
  ADD COLUMN IF NOT EXISTS "cover_image_url" TEXT,
  ADD COLUMN IF NOT EXISTS "description" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "opening_hours" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "is_pure_veg" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "theme_color" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "social_links_json" JSONB;

-- AlterTable: Add description and translations to categories
ALTER TABLE "categories"
  ADD COLUMN IF NOT EXISTS "description" VARCHAR(200),
  ADD COLUMN IF NOT EXISTS "translations_json" JSONB;

-- AlterTable: Add promotional badges, allergens, discount price and translations to menu_items
ALTER TABLE "menu_items"
  ADD COLUMN IF NOT EXISTS "original_price_paise" INTEGER,
  ADD COLUMN IF NOT EXISTS "is_bestseller" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_chef_special" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_recommended" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_today_special" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "allergens" VARCHAR(200),
  ADD COLUMN IF NOT EXISTS "translations_json" JSONB;

-- AlterTable: Add translations to modifier_groups
ALTER TABLE "modifier_groups"
  ADD COLUMN IF NOT EXISTS "translations_json" JSONB;

-- AlterTable: Add translations to modifier_options
ALTER TABLE "modifier_options"
  ADD COLUMN IF NOT EXISTS "translations_json" JSONB;

