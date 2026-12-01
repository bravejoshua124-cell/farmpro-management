CREATE OR REPLACE FUNCTION private.ensure_operation_request_complete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM private.operation_requests AS r
        WHERE r.farm_id = NEW.farm_id
          AND r.operation = NEW.operation
          AND r.request_id = NEW.request_id
          AND (r.result_type IS NULL OR r.result_id IS NULL)
    ) THEN
        RAISE EXCEPTION 'operation request must store its result before commit'
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.ensure_operation_request_complete()
    FROM PUBLIC, anon, authenticated, service_role;
