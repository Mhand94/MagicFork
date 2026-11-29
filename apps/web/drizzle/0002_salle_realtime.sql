-- Module « Vision des tables » : intégrité et temps réel.

-- 1. Cohérence : une ligne de table_status / table_events doit viser une table du MÊME restaurant.
CREATE OR REPLACE FUNCTION "salle_check_table_restaurant"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "dining_tables" WHERE "id" = NEW."table_id" AND "restaurant_id" = NEW."restaurant_id"
  ) THEN
    RAISE EXCEPTION 'La table % n''appartient pas au restaurant %', NEW."table_id", NEW."restaurant_id"
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "table_status_check_restaurant"
BEFORE INSERT OR UPDATE OF "table_id", "restaurant_id" ON "table_status"
FOR EACH ROW EXECUTE FUNCTION "salle_check_table_restaurant"();
--> statement-breakpoint
CREATE TRIGGER "table_events_check_restaurant"
BEFORE INSERT OR UPDATE OF "table_id", "restaurant_id" ON "table_events"
FOR EACH ROW EXECUTE FUNCTION "salle_check_table_restaurant"();
--> statement-breakpoint

-- 2. Temps réel : chaque changement publie une notification sur le canal « salle ».
--    Le serveur Next.js écoute ce canal (LISTEN) et relaie aux navigateurs en SSE.
--    La charge utile ne contient jamais la clé (même hachée) des caméras.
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
        'updated_at', NEW."updated_at"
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
--> statement-breakpoint
CREATE TRIGGER "table_status_notify"
AFTER INSERT OR UPDATE ON "table_status"
FOR EACH ROW EXECUTE FUNCTION "salle_notify"();
--> statement-breakpoint
CREATE TRIGGER "table_events_notify"
AFTER INSERT ON "table_events"
FOR EACH ROW EXECUTE FUNCTION "salle_notify"();
--> statement-breakpoint
CREATE TRIGGER "cameras_notify"
AFTER UPDATE OF "last_seen_at" ON "cameras"
FOR EACH ROW EXECUTE FUNCTION "salle_notify"();
