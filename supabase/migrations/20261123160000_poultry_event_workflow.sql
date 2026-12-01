-- Requires the identity/farm, public-default-privilege, master-record,
-- activity-history, inventory/production, sales, and expenses/payments
-- migrations. The event table and its batch-count guard are created in group 4;
-- this migration adds the deferred caller-facing workflow after sale_lines
-- exists so poultry sales are part of every count calculation.

DO $migration_role_guard$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION
            'FarmPro poultry event workflow migration requires current_user = postgres; current_user is %',
            current_user USING ERRCODE = '42501';
    END IF;
END;
$migration_role_guard$;

CREATE FUNCTION public.record_poultry_event(
    p_farm_id uuid,
    p_request_id uuid,
    p_batch_id uuid,
    p_event_type text,
    p_quantity_change integer,
    p_event_date date,
    p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $function$
DECLARE
    v_event_id uuid;
    v_replay uuid;
    v_reason text;
    v_payload jsonb;
    v_current_count numeric;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation' USING ERRCODE = '25001';
    END IF;
    IF NOT private.operation_owner(p_farm_id) THEN
        RAISE EXCEPTION 'farm is not owned by the authenticated user' USING ERRCODE = '42501';
    END IF;
    IF p_batch_id IS NULL THEN
        RAISE EXCEPTION 'poultry batch is required' USING ERRCODE = '22023';
    END IF;
    IF p_event_type IS NULL OR p_event_type NOT IN ('death', 'addition', 'adjustment') THEN
        RAISE EXCEPTION 'poultry event type is invalid' USING ERRCODE = '22023';
    END IF;
    IF p_quantity_change IS NULL OR p_quantity_change = 0
       OR (p_event_type = 'death' AND p_quantity_change >= 0)
       OR (p_event_type = 'addition' AND p_quantity_change <= 0) THEN
        RAISE EXCEPTION 'poultry event quantity has an invalid sign or is zero' USING ERRCODE = '22023';
    END IF;

    p_event_date := COALESCE(p_event_date, CURRENT_DATE);
    v_reason := private.canonical_text(p_reason, true);
    IF p_event_type = 'adjustment' AND (v_reason IS NULL OR v_reason = '') THEN
        RAISE EXCEPTION 'poultry count adjustments require a reason' USING ERRCODE = '22023';
    END IF;

    v_payload := pg_catalog.jsonb_build_object(
        'v', 1,
        'farm_id', pg_catalog.lower(p_farm_id::text),
        'batch_id', pg_catalog.lower(p_batch_id::text),
        'event_type', p_event_type,
        'quantity_change', p_quantity_change,
        'event_date', pg_catalog.to_char(p_event_date, 'YYYY-MM-DD'),
        'reason', v_reason
    );
    v_replay := private.begin_operation(p_farm_id, 'poultry_event', p_request_id, v_payload);
    IF v_replay IS NOT NULL THEN
        RETURN v_replay;
    END IF;

    -- Poultry batches are rank 4 in the global lock hierarchy. No lower-rank
    -- resource is needed by this workflow.
    PERFORM 1
    FROM public.poultry_batches b
    WHERE b.farm_id = p_farm_id AND b.id = p_batch_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'poultry batch does not exist in this farm' USING ERRCODE = '23503';
    END IF;

    -- Fresh READ COMMITTED snapshot after the batch lock. Aggregate event and
    -- sale history separately so a join cannot multiply either count.
    SELECT b.initial_count::numeric
             + COALESCE(events.event_delta, 0)
             - COALESCE(sales.sold_count, 0)
    INTO v_current_count
    FROM public.poultry_batches b
    CROSS JOIN LATERAL (
        SELECT COALESCE(pg_catalog.sum(e.quantity_change::numeric), 0) AS event_delta
        FROM public.poultry_batch_events e
        WHERE e.farm_id = b.farm_id AND e.batch_id = b.id
    ) events
    CROSS JOIN LATERAL (
        SELECT COALESCE(pg_catalog.sum(s.quantity), 0) AS sold_count
        FROM public.sale_lines s
        WHERE s.farm_id = b.farm_id AND s.batch_id = b.id
    ) sales
    WHERE b.farm_id = p_farm_id AND b.id = p_batch_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'poultry batch does not exist in this farm' USING ERRCODE = '23503';
    END IF;
    IF v_current_count + p_quantity_change::numeric < 0 THEN
        RAISE EXCEPTION 'poultry event would make the current bird count negative' USING ERRCODE = '23514';
    END IF;

    v_event_id := pg_catalog.gen_random_uuid();
    INSERT INTO public.poultry_batch_events (
        id, farm_id, batch_id, event_type, quantity_change, event_date, reason
    )
    VALUES (
        v_event_id, p_farm_id, p_batch_id, p_event_type,
        p_quantity_change, p_event_date, v_reason
    );
    PERFORM private.finish_operation(
        p_farm_id, 'poultry_event', p_request_id, 'poultry_batch_event', v_event_id
    );
    RETURN v_event_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.record_poultry_event(uuid,uuid,uuid,text,integer,date,text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_poultry_event(uuid,uuid,uuid,text,integer,date,text)
    TO authenticated;

-- Event history is readable under the existing owner policy; all mutations
-- go through the atomic RPC above.
REVOKE ALL PRIVILEGES ON TABLE public.poultry_batch_events
    FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.poultry_batch_events TO authenticated;
