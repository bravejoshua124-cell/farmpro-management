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

    IF TG_TABLE_NAME = 'inventory_consumptions' THEN
        IF v_category = 'medicine' AND NEW.health_record_id IS NULL THEN
            RAISE EXCEPTION
                'medicine consumption requires a linked treatment or vaccination record'
                USING ERRCODE = '23514';
        END IF;

        IF NEW.health_record_id IS NOT NULL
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
    ELSIF TG_TABLE_NAME = 'inventory_adjustments' THEN
        IF NEW.reverses_adjustment_id IS NOT NULL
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
