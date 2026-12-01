-- Medicine stock must be consumed only by the atomic health-event workflow.
-- Existing inconsistent rows are not rewritten because inventory history is
-- immutable; reconcile them before applying this migration.

DO $migration_role_guard$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION
            'FarmPro medicine-consumption migration requires current_user = postgres; current_user is %',
            current_user
            USING ERRCODE = '42501';
    END IF;
END;
$migration_role_guard$;

DO $medicine_history_preflight$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.inventory_consumptions AS c
        JOIN public.inventory_items AS i
          ON i.farm_id = c.farm_id
         AND i.id = c.item_id
        WHERE i.category = 'medicine'
          AND NOT EXISTS (
              SELECT 1
              FROM public.health_records AS h
              WHERE h.farm_id = c.farm_id
                AND h.id = c.health_record_id
                AND h.event_type IN ('treatment', 'vaccination')
                AND h.medicine_item_id = c.item_id
                AND h.recorded_on = c.consumed_on
                AND h.animal_id IS NOT DISTINCT FROM c.animal_id
                AND h.batch_id IS NOT DISTINCT FROM c.batch_id
          )
    ) THEN
        RAISE EXCEPTION
            'unlinked or inconsistent medicine consumptions exist; reconcile immutable records before enabling enforcement'
            USING ERRCODE = '23514';
    END IF;
END;
$medicine_history_preflight$;

CREATE OR REPLACE FUNCTION private.guard_inventory_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
VOLATILE
SET search_path = ''
AS $function$
DECLARE
    v_category text;
    v_active boolean;
    v_delta numeric;
    v_balance numeric;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'inventory movement history is append-only'
            USING ERRCODE = '42501';
    END IF;

    PERFORM 1
    FROM public.inventory_items AS i
    WHERE i.farm_id = NEW.farm_id
      AND i.id = NEW.item_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'item not found in farm'
            USING ERRCODE = '23503';
    END IF;

    SELECT i.category, i.is_active
    INTO v_category, v_active
    FROM public.inventory_items AS i
    WHERE i.farm_id = NEW.farm_id
      AND i.id = NEW.item_id;

    IF NOT v_active THEN
        RAISE EXCEPTION 'inactive inventory items cannot be used'
            USING ERRCODE = '23514';
    END IF;

    IF TG_TABLE_NAME = 'production_records' AND v_category <> 'product' THEN
        RAISE EXCEPTION 'production requires a product item'
            USING ERRCODE = '23514';
    END IF;

    IF TG_TABLE_NAME = 'inventory_consumptions'
       AND v_category = 'medicine'
       AND NEW.health_record_id IS NULL THEN
        RAISE EXCEPTION
            'medicine consumption requires a linked treatment or vaccination record'
            USING ERRCODE = '23514';
    END IF;

    IF TG_TABLE_NAME = 'inventory_consumptions'
       AND NEW.health_record_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.health_records AS h
           WHERE h.farm_id = NEW.farm_id
             AND h.id = NEW.health_record_id
             AND h.event_type IN ('treatment', 'vaccination')
             AND h.medicine_item_id = NEW.item_id
             AND h.recorded_on = NEW.consumed_on
             AND h.animal_id IS NOT DISTINCT FROM NEW.animal_id
             AND h.batch_id IS NOT DISTINCT FROM NEW.batch_id
       ) THEN
        RAISE EXCEPTION
            'linked consumption must match its treatment or vaccination'
            USING ERRCODE = '23514';
    END IF;

    IF TG_TABLE_NAME = 'inventory_adjustments'
       AND NEW.reverses_adjustment_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.inventory_adjustments AS a
           WHERE a.farm_id = NEW.farm_id
             AND a.id = NEW.reverses_adjustment_id
             AND a.item_id = NEW.item_id
             AND NEW.quantity_change = -a.quantity_change
       ) THEN
        RAISE EXCEPTION
            'reversal must use same item and exact opposite quantity'
            USING ERRCODE = '23514';
    END IF;

    IF TG_TABLE_NAME IN ('purchase_lines', 'production_records') THEN
        v_delta := NEW.quantity;
    ELSIF TG_TABLE_NAME = 'inventory_adjustments' THEN
        v_delta := NEW.quantity_change;
    ELSE
        v_delta := -NEW.quantity;
    END IF;

    SELECT private.inventory_item_balance(NEW.farm_id, NEW.item_id)
    INTO v_balance;
    IF v_balance + v_delta < 0 THEN
        RAISE EXCEPTION 'inventory movement would make stock negative'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.guard_inventory_movement()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_inventory_consumption(
    p_farm_id uuid,
    p_request_id uuid,
    p_item_id uuid,
    p_quantity numeric,
    p_consumed_on date,
    p_animal_id uuid,
    p_batch_id uuid,
    p_notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $function$
DECLARE
    v_id uuid := pg_catalog.gen_random_uuid();
    v_replay uuid;
    v_payload jsonb;
    v_balance numeric;
    v_category text;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation'
            USING ERRCODE = '25001';
    END IF;

    IF NOT private.operation_owner(p_farm_id) THEN
        RAISE EXCEPTION 'farm is not owned by authenticated user'
            USING ERRCODE = '42501';
    END IF;

    IF p_quantity IS NULL
       OR p_quantity <= 0
       OR p_quantity <> p_quantity::numeric(12,3)
       OR (p_animal_id IS NOT NULL AND p_batch_id IS NOT NULL) THEN
        RAISE EXCEPTION 'positive quantity and at most one source are required'
            USING ERRCODE = '22023';
    END IF;

    p_consumed_on := COALESCE(p_consumed_on, CURRENT_DATE);
    p_notes := private.canonical_text(p_notes, true);
    v_payload := pg_catalog.jsonb_build_object(
        'v', 1,
        'farm_id', p_farm_id,
        'item_id', p_item_id,
        'quantity', pg_catalog.trim_scale(p_quantity::numeric(12,3)),
        'consumed_on', p_consumed_on,
        'animal_id', p_animal_id,
        'batch_id', p_batch_id,
        'notes', p_notes
    );

    v_replay := private.begin_operation(
        p_farm_id,
        'inventory_consumption',
        p_request_id,
        v_payload
    );
    IF v_replay IS NOT NULL THEN
        IF EXISTS (
            SELECT 1
            FROM public.inventory_consumptions AS c
            JOIN public.inventory_items AS i
              ON i.farm_id = c.farm_id
             AND i.id = c.item_id
            WHERE c.farm_id = p_farm_id
              AND c.id = v_replay
              AND i.category = 'medicine'
        ) THEN
            RAISE EXCEPTION
                'medicine consumption requires a linked treatment or vaccination record'
                USING ERRCODE = '23514';
        END IF;

        RETURN v_replay;
    END IF;

    SELECT i.category
    INTO v_category
    FROM public.inventory_items AS i
    WHERE i.farm_id = p_farm_id
      AND i.id = p_item_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'item not found in farm'
            USING ERRCODE = '23503';
    END IF;
    IF v_category = 'medicine' THEN
        RAISE EXCEPTION
            'medicine consumption requires a linked treatment or vaccination record'
            USING ERRCODE = '23514';
    END IF;

    IF p_animal_id IS NOT NULL THEN
        PERFORM 1
        FROM public.animals AS a
        WHERE a.farm_id = p_farm_id
          AND a.id = p_animal_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'animal not found in farm'
                USING ERRCODE = '23503';
        END IF;
    ELSIF p_batch_id IS NOT NULL THEN
        PERFORM 1
        FROM public.poultry_batches AS b
        WHERE b.farm_id = p_farm_id
          AND b.id = p_batch_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'batch not found in farm'
                USING ERRCODE = '23503';
        END IF;
    END IF;

    SELECT private.inventory_item_balance(p_farm_id, p_item_id)
    INTO v_balance;
    IF v_balance - p_quantity < 0 THEN
        RAISE EXCEPTION 'insufficient stock'
            USING ERRCODE = '23514';
    END IF;

    INSERT INTO public.inventory_consumptions (
        id,
        farm_id,
        item_id,
        quantity,
        consumed_on,
        animal_id,
        batch_id,
        notes
    )
    VALUES (
        v_id,
        p_farm_id,
        p_item_id,
        p_quantity,
        p_consumed_on,
        p_animal_id,
        p_batch_id,
        p_notes
    );

    PERFORM private.finish_operation(
        p_farm_id,
        'inventory_consumption',
        p_request_id,
        'inventory_consumption',
        v_id
    );
    RETURN v_id;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.record_inventory_consumption(
    uuid, uuid, uuid, numeric, date, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_inventory_consumption(
    uuid, uuid, uuid, numeric, date, uuid, uuid, text
) TO authenticated;
