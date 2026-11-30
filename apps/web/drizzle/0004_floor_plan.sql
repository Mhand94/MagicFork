ALTER TABLE "cameras" ADD COLUMN "layout" jsonb;--> statement-breakpoint
ALTER TABLE "dining_tables" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "floor_plan" jsonb;--> statement-breakpoint
ALTER TABLE "table_status" ADD COLUMN "service" jsonb;--> statement-breakpoint
-- Temps réel : la notification d'état d'une table transporte aussi ses informations de service.
CREATE OR REPLACE FUNCTION "salle_notify"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  payload jsonb;
BEGIN
  IF TG_TABLE_NAME = 'table_status' THEN
    payload := jsonb_build_object(
      'kind', 'status',
      'restaurant_id', NEW."restaurant_id",
      'data', jsonb_build_object(
        'table_id', NEW."table_id",
        'status', NEW."status",
        'previous_status', CASE WHEN TG_OP = 'UPDATE' THEN OLD."status" ELSE NULL END,
        'people', NEW."people",
        'occupied_since', NEW."occupied_since",
        'updated_at', NEW."updated_at",
        'service', NEW."service"
      )
    );
  ELSIF TG_TABLE_NAME = 'table_events' THEN
    payload := jsonb_build_object(
      'kind', 'event',
      'restaurant_id', NEW."restaurant_id",
      'data', jsonb_build_object(
        'id', NEW."id",
        'table_id', NEW."table_id",
        'type', NEW."type",
        'people', NEW."people",
        'created_at', NEW."created_at"
      )
    );
  ELSIF TG_TABLE_NAME = 'cameras' THEN
    payload := jsonb_build_object(
      'kind', 'camera',
      'restaurant_id', NEW."restaurant_id",
      'data', jsonb_build_object(
        'id', NEW."id",
        'name', NEW."name",
        'last_seen_at', NEW."last_seen_at"
      )
    );
  END IF;
  PERFORM pg_notify('salle', payload::text);
  RETURN NULL;
END;
$$;
