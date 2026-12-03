ALTER TABLE "asset_purchase_events" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "asset_purchases" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "asset_purchase_events" CASCADE;--> statement-breakpoint
DROP TABLE "asset_purchases" CASCADE;--> statement-breakpoint
ALTER TABLE "asset_categories" DROP CONSTRAINT "asset_categories_group_check";--> statement-breakpoint
ALTER TABLE "purchases" DROP CONSTRAINT "purchases_group_check";--> statement-breakpoint
UPDATE "asset_categories" SET "group" = 'asset' WHERE "group" IN ('room_asset', 'infrastructure');--> statement-breakpoint
UPDATE "purchases" SET "tracking_group" = 'asset' WHERE "tracking_group" IN ('room_asset', 'infrastructure');--> statement-breakpoint
ALTER TABLE "purchases" ALTER COLUMN "tracking_group" SET DEFAULT 'asset';--> statement-breakpoint
ALTER TABLE "asset_categories" ADD CONSTRAINT "asset_categories_group_check" CHECK ("asset_categories"."group" in ('asset','stock'));--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_group_check" CHECK ("purchases"."tracking_group" in ('asset','stock'));