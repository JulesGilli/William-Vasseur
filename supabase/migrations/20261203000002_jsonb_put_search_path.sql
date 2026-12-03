-- Pin the translation helper's search_path, as the security advisor asks of
-- every function: it only calls built-ins and itself, schema-qualified.
alter function private.jsonb_put(jsonb, text[], jsonb) set search_path = '';
