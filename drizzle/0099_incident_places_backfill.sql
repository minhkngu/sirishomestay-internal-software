-- Mỗi sự cố cũ có phòng hoặc vị trí khu chung thì có một dòng vị trí; sự cố đã xong thì vị trí coi như đã xong.
INSERT INTO "incident_places" ("incident_id", "room_id", "location_area", "done_at")
SELECT "id", "room_id", CASE WHEN "room_id" IS NULL THEN "location_area" ELSE '' END,
       CASE WHEN "status" = 'done' THEN "updated_at" END
FROM "incidents"
WHERE "room_id" IS NOT NULL OR "location_area" <> '';
