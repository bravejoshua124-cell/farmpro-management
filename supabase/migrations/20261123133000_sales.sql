-- FarmPro V1 sales.
-- Requires the identity/farm, default-privilege, master-record,
-- activity-history, and inventory/production migrations.

DO $migration_role_guard$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION
            'FarmPro sales migration requires current_user = postgres; current_user is %',
            current_user USING ERRCODE = '42501';
    END IF;
END;
$migration_role_guard$;

CREATE TABLE public.sales (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    customer_id uuid,
    sold_on date NOT NULL DEFAULT CURRENT_DATE,
    reference text,
    notes text,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT sales_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT sales_customer_same_farm_fkey
        FOREIGN KEY (farm_id, customer_id)
        REFERENCES public.counterparties (farm_id, id) ON DELETE RESTRICT
);

CREATE TABLE public.sale_lines (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    sale_id uuid NOT NULL,
    item_id uuid,
    animal_id uuid,
    batch_id uuid,
    quantity numeric(12,3) NOT NULL,
    unit_price numeric(18,0) NOT NULL,
    CONSTRAINT sale_lines_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT sale_lines_sale_same_farm_fkey
        FOREIGN KEY (farm_id, sale_id)
        REFERENCES public.sales (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT sale_lines_item_same_farm_fkey
        FOREIGN KEY (farm_id, item_id)
        REFERENCES public.inventory_items (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT sale_lines_animal_same_farm_fkey
        FOREIGN KEY (farm_id, animal_id)
        REFERENCES public.animals (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT sale_lines_batch_same_farm_fkey
        FOREIGN KEY (farm_id, batch_id)
        REFERENCES public.poultry_batches (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT sale_lines_exactly_one_source_check CHECK (
        (item_id IS NOT NULL AND animal_id IS NULL AND batch_id IS NULL)
        OR (item_id IS NULL AND animal_id IS NOT NULL AND batch_id IS NULL)
        OR (item_id IS NULL AND animal_id IS NULL AND batch_id IS NOT NULL)
    ),
    CONSTRAINT sale_lines_quantity_positive_check CHECK (quantity > 0 AND quantity <> 'NaN'::numeric),
    CONSTRAINT sale_lines_animal_quantity_check CHECK (animal_id IS NULL OR quantity = 1),
    CONSTRAINT sale_lines_batch_whole_quantity_check CHECK (batch_id IS NULL OR quantity = pg_catalog.trunc(quantity)),
    CONSTRAINT sale_lines_unit_price_nonnegative_check CHECK (unit_price >= 0 AND unit_price <> 'NaN'::numeric)
);

CREATE INDEX sales_farm_sold_on_idx ON public.sales (farm_id, sold_on);
CREATE INDEX sales_farm_customer_sold_on_idx ON public.sales (farm_id, customer_id, sold_on);
CREATE INDEX sale_lines_farm_sale_idx ON public.sale_lines (farm_id, sale_id);
CREATE INDEX sale_lines_farm_item_idx ON public.sale_lines (farm_id, item_id);
CREATE INDEX sale_lines_farm_animal_idx ON public.sale_lines (farm_id, animal_id);
CREATE INDEX sale_lines_farm_batch_idx ON public.sale_lines (farm_id, batch_id);
CREATE UNIQUE INDEX sale_lines_one_sale_per_animal_uq
    ON public.sale_lines (farm_id, animal_id) WHERE animal_id IS NOT NULL;

CREATE FUNCTION private.guard_sale_customer()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE v_role text;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'sales are immutable after creation' USING ERRCODE = '42501';
    END IF;
    IF NEW.customer_id IS NOT NULL THEN
        PERFORM 1 FROM public.counterparties c
        WHERE c.farm_id = NEW.farm_id AND c.id = NEW.customer_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'customer does not exist in this farm' USING ERRCODE = '23503';
        END IF;
        SELECT c.role INTO v_role FROM public.counterparties c
        WHERE c.farm_id = NEW.farm_id AND c.id = NEW.customer_id;
        IF v_role NOT IN ('customer', 'both') THEN
            RAISE EXCEPTION 'sale counterparty must have customer role' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.guard_sale_customer()
    FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER sales_guard_customer
BEFORE INSERT OR UPDATE OR DELETE ON public.sales
FOR EACH ROW EXECUTE FUNCTION private.guard_sale_customer();

CREATE FUNCTION private.guard_sale_line()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER VOLATILE SET search_path = '' AS $function$
DECLARE
    v_category text;
    v_active boolean;
    v_balance numeric;
    v_initial_count integer;
    v_event_delta numeric;
    v_sold_count numeric;
    v_has_death boolean;
    v_has_sale boolean;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'sale lines are immutable after creation' USING ERRCODE = '42501';
    END IF;

    IF NEW.item_id IS NOT NULL THEN
        PERFORM 1 FROM public.inventory_items i
        WHERE i.farm_id = NEW.farm_id AND i.id = NEW.item_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'sale item does not exist in this farm' USING ERRCODE = '23503';
        END IF;
        SELECT i.category, i.is_active INTO v_category, v_active
        FROM public.inventory_items i
        WHERE i.farm_id = NEW.farm_id AND i.id = NEW.item_id;
        IF v_category <> 'product' OR NOT v_active THEN
            RAISE EXCEPTION 'sale item must be an active product' USING ERRCODE = '23514';
        END IF;
        SELECT private.inventory_item_balance(NEW.farm_id, NEW.item_id) INTO v_balance;
        IF v_balance - NEW.quantity < 0 THEN
            RAISE EXCEPTION 'sale would make product inventory negative' USING ERRCODE = '23514';
        END IF;
    ELSIF NEW.animal_id IS NOT NULL THEN
        PERFORM 1 FROM public.animals a
        WHERE a.farm_id = NEW.farm_id AND a.id = NEW.animal_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'animal does not exist in this farm' USING ERRCODE = '23503';
        END IF;
        SELECT EXISTS (
            SELECT 1 FROM public.health_records h
            WHERE h.farm_id = NEW.farm_id AND h.animal_id = NEW.animal_id AND h.event_type = 'death'
        ) INTO v_has_death;
        SELECT EXISTS (
            SELECT 1 FROM public.sale_lines s
            WHERE s.farm_id = NEW.farm_id AND s.animal_id = NEW.animal_id
        ) INTO v_has_sale;
        IF v_has_death OR v_has_sale THEN
            RAISE EXCEPTION 'sold or dead animal cannot be sold again' USING ERRCODE = '23514';
        END IF;
    ELSE
        PERFORM 1 FROM public.poultry_batches b
        WHERE b.farm_id = NEW.farm_id AND b.id = NEW.batch_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'poultry batch does not exist in this farm' USING ERRCODE = '23503';
        END IF;
        SELECT b.initial_count INTO v_initial_count
        FROM public.poultry_batches b
        WHERE b.farm_id = NEW.farm_id AND b.id = NEW.batch_id;
        SELECT COALESCE(pg_catalog.sum(e.quantity_change), 0) INTO v_event_delta
        FROM public.poultry_batch_events e
        WHERE e.farm_id = NEW.farm_id AND e.batch_id = NEW.batch_id;
        SELECT COALESCE(pg_catalog.sum(s.quantity), 0) INTO v_sold_count
        FROM public.sale_lines s
        WHERE s.farm_id = NEW.farm_id AND s.batch_id = NEW.batch_id;
        IF v_initial_count + v_event_delta - v_sold_count - NEW.quantity < 0 THEN
            RAISE EXCEPTION 'sale would make poultry batch count negative' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.guard_sale_line()
    FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER sale_lines_guard_state
BEFORE INSERT OR UPDATE OR DELETE ON public.sale_lines
FOR EACH ROW EXECUTE FUNCTION private.guard_sale_line();

CREATE FUNCTION private.require_sale_lines()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE v_farm_id uuid; v_sale_id uuid;
BEGIN
    v_farm_id := COALESCE(NEW.farm_id, OLD.farm_id);
    v_sale_id := COALESCE(NEW.id, OLD.id);
    IF EXISTS (SELECT 1 FROM public.sales s WHERE s.farm_id = v_farm_id AND s.id = v_sale_id)
       AND NOT EXISTS (SELECT 1 FROM public.sale_lines l WHERE l.farm_id = v_farm_id AND l.sale_id = v_sale_id) THEN
        RAISE EXCEPTION 'sale must contain at least one line' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.require_sale_lines()
    FROM PUBLIC, anon, authenticated, service_role;
CREATE CONSTRAINT TRIGGER sales_require_line
AFTER INSERT OR UPDATE ON public.sales
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION private.require_sale_lines();

CREATE FUNCTION public.create_sale(
    p_farm_id uuid,
    p_request_id uuid,
    p_customer_id uuid,
    p_sold_on date,
    p_reference text,
    p_notes text,
    p_lines jsonb
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path = '' AS $function$
DECLARE
    v_sale_id uuid;
    v_replay uuid;
    v_payload jsonb;
    v_canonical_lines jsonb := '[]'::jsonb;
    v_line jsonb;
    v_item_id uuid;
    v_animal_id uuid;
    v_batch_id uuid;
    v_quantity_raw numeric;
    v_quantity numeric(12,3);
    v_price_raw numeric;
    v_price numeric(18,0);
    v_item_ids uuid[];
    v_animal_ids uuid[];
    v_batch_ids uuid[];
    v_role text;
    v_category text;
    v_active boolean;
    v_balance numeric;
    v_available numeric;
    v_initial_count integer;
    v_event_delta numeric;
    v_sold_count numeric;
    v_requested numeric;
    v_dead boolean;
    v_already_sold boolean;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation' USING ERRCODE = '25001';
    END IF;
    IF NOT private.operation_owner(p_farm_id) THEN
        RAISE EXCEPTION 'farm is not owned by the authenticated user' USING ERRCODE = '42501';
    END IF;
    IF p_lines IS NULL OR pg_catalog.jsonb_typeof(p_lines) <> 'array' THEN
        RAISE EXCEPTION 'sale lines must be an array' USING ERRCODE = '22023';
    END IF;
    IF pg_catalog.jsonb_array_length(p_lines) = 0 THEN
        RAISE EXCEPTION 'sale requires at least one line' USING ERRCODE = '22023';
    END IF;
    p_sold_on := COALESCE(p_sold_on, CURRENT_DATE);
    p_reference := private.canonical_text(p_reference, true);
    p_notes := private.canonical_text(p_notes, true);

    -- Canonicalize and validate the entire line payload before claiming its
    -- request key. Money is rounded per unit before fingerprinting/storage;
    -- quantity precision is preserved and excess precision is rejected.
    FOR v_line IN SELECT value FROM pg_catalog.jsonb_array_elements(p_lines) LOOP
        v_item_id := (v_line ->> 'item_id')::uuid;
        v_animal_id := (v_line ->> 'animal_id')::uuid;
        v_batch_id := (v_line ->> 'batch_id')::uuid;
        IF NOT (
            (v_item_id IS NOT NULL AND v_animal_id IS NULL AND v_batch_id IS NULL)
            OR (v_item_id IS NULL AND v_animal_id IS NOT NULL AND v_batch_id IS NULL)
            OR (v_item_id IS NULL AND v_animal_id IS NULL AND v_batch_id IS NOT NULL)
        ) THEN
            RAISE EXCEPTION 'each sale line must identify exactly one item, animal, or batch' USING ERRCODE = '22023';
        END IF;
        v_quantity_raw := (v_line ->> 'quantity')::numeric;
        IF v_quantity_raw IS NULL OR v_quantity_raw = 'NaN'::numeric OR v_quantity_raw <= 0
           OR v_quantity_raw <> v_quantity_raw::numeric(12,3) THEN
            RAISE EXCEPTION 'sale quantity must be positive with at most three decimal places' USING ERRCODE = '22023';
        END IF;
        v_quantity := v_quantity_raw::numeric(12,3);
        IF v_animal_id IS NOT NULL AND v_quantity <> 1 THEN
            RAISE EXCEPTION 'individual animal sale quantity must equal one' USING ERRCODE = '22023';
        END IF;
        IF v_batch_id IS NOT NULL AND v_quantity <> pg_catalog.trunc(v_quantity) THEN
            RAISE EXCEPTION 'poultry batch sale quantity must be a whole number' USING ERRCODE = '22023';
        END IF;
        v_price_raw := (v_line ->> 'unit_price')::numeric;
        IF v_price_raw IS NULL OR v_price_raw = 'NaN'::numeric OR v_price_raw < 0 THEN
            RAISE EXCEPTION 'sale unit price must be nonnegative' USING ERRCODE = '22023';
        END IF;
        v_price := pg_catalog.round(v_price_raw, 0)::numeric(18,0);
        v_canonical_lines := v_canonical_lines || pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
                'item_id', v_item_id,
                'animal_id', v_animal_id,
                'batch_id', v_batch_id,
                'quantity', pg_catalog.trim_scale(v_quantity),
                'unit_price', v_price
            )
        );
    END LOOP;
    SELECT pg_catalog.jsonb_agg(e.value ORDER BY
        COALESCE(e.value ->> 'item_id', e.value ->> 'animal_id', e.value ->> 'batch_id'),
        (e.value ->> 'quantity')::numeric, (e.value ->> 'unit_price')::numeric)
    INTO v_canonical_lines
    FROM pg_catalog.jsonb_array_elements(v_canonical_lines) e(value);
    SELECT pg_catalog.array_agg(DISTINCT (e.value ->> 'item_id')::uuid ORDER BY (e.value ->> 'item_id')::uuid)
        FILTER (WHERE e.value ->> 'item_id' IS NOT NULL),
           pg_catalog.array_agg(DISTINCT (e.value ->> 'animal_id')::uuid ORDER BY (e.value ->> 'animal_id')::uuid)
        FILTER (WHERE e.value ->> 'animal_id' IS NOT NULL),
           pg_catalog.array_agg(DISTINCT (e.value ->> 'batch_id')::uuid ORDER BY (e.value ->> 'batch_id')::uuid)
        FILTER (WHERE e.value ->> 'batch_id' IS NOT NULL)
    INTO v_item_ids, v_animal_ids, v_batch_ids
    FROM pg_catalog.jsonb_array_elements(v_canonical_lines) e(value);

    v_payload := pg_catalog.jsonb_build_object(
        'v', 1, 'farm_id', p_farm_id, 'customer_id', p_customer_id,
        'sold_on', p_sold_on, 'reference', p_reference,
        'notes', p_notes, 'lines', v_canonical_lines
    );
    v_replay := private.begin_operation(p_farm_id, 'sale', p_request_id, v_payload);
    IF v_replay IS NOT NULL THEN
        RETURN v_replay;
    END IF;

    -- Acquire every resource lock by hierarchy rank and UUID before the
    -- separate post-lock validation statements below.
    IF p_customer_id IS NOT NULL THEN
        PERFORM 1 FROM public.counterparties c
        WHERE c.farm_id = p_farm_id AND c.id = p_customer_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'customer not found in farm' USING ERRCODE = '23503'; END IF;
    END IF;
    IF v_item_ids IS NOT NULL THEN
        PERFORM i.id FROM public.inventory_items i
        WHERE i.farm_id = p_farm_id AND i.id = ANY(v_item_ids) ORDER BY i.id FOR UPDATE;
        IF (SELECT pg_catalog.count(*) FROM public.inventory_items i
            WHERE i.farm_id = p_farm_id AND i.id = ANY(v_item_ids)) <> pg_catalog.cardinality(v_item_ids) THEN
            RAISE EXCEPTION 'sale product item not found in farm' USING ERRCODE = '23503';
        END IF;
    END IF;
    IF v_animal_ids IS NOT NULL THEN
        PERFORM a.id FROM public.animals a
        WHERE a.farm_id = p_farm_id AND a.id = ANY(v_animal_ids) ORDER BY a.id FOR UPDATE;
        IF (SELECT pg_catalog.count(*) FROM public.animals a
            WHERE a.farm_id = p_farm_id AND a.id = ANY(v_animal_ids)) <> pg_catalog.cardinality(v_animal_ids) THEN
            RAISE EXCEPTION 'sale animal not found in farm' USING ERRCODE = '23503';
        END IF;
    END IF;
    IF v_batch_ids IS NOT NULL THEN
        PERFORM b.id FROM public.poultry_batches b
        WHERE b.farm_id = p_farm_id AND b.id = ANY(v_batch_ids) ORDER BY b.id FOR UPDATE;
        IF (SELECT pg_catalog.count(*) FROM public.poultry_batches b
            WHERE b.farm_id = p_farm_id AND b.id = ANY(v_batch_ids)) <> pg_catalog.cardinality(v_batch_ids) THEN
            RAISE EXCEPTION 'poultry batch not found in farm' USING ERRCODE = '23503';
        END IF;
    END IF;

    -- Fresh validations after all ordered locks have been acquired.
    IF p_customer_id IS NOT NULL THEN
        SELECT c.role INTO v_role FROM public.counterparties c
        WHERE c.farm_id = p_farm_id AND c.id = p_customer_id;
        IF v_role NOT IN ('customer', 'both') THEN
            RAISE EXCEPTION 'sale counterparty must have customer role' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF v_item_ids IS NOT NULL THEN
        FOR v_item_id IN SELECT unnest(v_item_ids) ORDER BY 1 LOOP
            SELECT i.category, i.is_active INTO v_category, v_active
            FROM public.inventory_items i WHERE i.farm_id = p_farm_id AND i.id = v_item_id;
            IF v_category <> 'product' OR NOT v_active THEN
                RAISE EXCEPTION 'sale item must be an active product' USING ERRCODE = '23514';
            END IF;
            SELECT COALESCE(pg_catalog.sum((e.value ->> 'quantity')::numeric), 0) INTO v_requested
            FROM pg_catalog.jsonb_array_elements(v_canonical_lines) e(value)
            WHERE (e.value ->> 'item_id')::uuid = v_item_id;
            SELECT private.inventory_item_balance(p_farm_id, v_item_id) INTO v_balance;
            IF v_balance - v_requested < 0 THEN
                RAISE EXCEPTION 'sale would make product inventory negative' USING ERRCODE = '23514';
            END IF;
        END LOOP;
    END IF;
    IF v_animal_ids IS NOT NULL THEN
        FOR v_animal_id IN SELECT unnest(v_animal_ids) ORDER BY 1 LOOP
            SELECT EXISTS (SELECT 1 FROM public.health_records h
                WHERE h.farm_id = p_farm_id AND h.animal_id = v_animal_id AND h.event_type = 'death')
            INTO v_dead;
            SELECT EXISTS (SELECT 1 FROM public.sale_lines s
                WHERE s.farm_id = p_farm_id AND s.animal_id = v_animal_id)
            INTO v_already_sold;
            IF v_dead OR v_already_sold THEN
                RAISE EXCEPTION 'sold or dead animal cannot be sold again' USING ERRCODE = '23514';
            END IF;
        END LOOP;
    END IF;
    IF v_batch_ids IS NOT NULL THEN
        FOR v_batch_id IN SELECT unnest(v_batch_ids) ORDER BY 1 LOOP
            SELECT b.initial_count INTO v_initial_count FROM public.poultry_batches b
            WHERE b.farm_id = p_farm_id AND b.id = v_batch_id;
            SELECT COALESCE(pg_catalog.sum(e.quantity_change), 0) INTO v_event_delta
            FROM public.poultry_batch_events e WHERE e.farm_id = p_farm_id AND e.batch_id = v_batch_id;
            SELECT COALESCE(pg_catalog.sum(s.quantity), 0) INTO v_sold_count
            FROM public.sale_lines s WHERE s.farm_id = p_farm_id AND s.batch_id = v_batch_id;
            SELECT COALESCE(pg_catalog.sum((e.value ->> 'quantity')::numeric), 0) INTO v_requested
            FROM pg_catalog.jsonb_array_elements(v_canonical_lines) e(value)
            WHERE (e.value ->> 'batch_id')::uuid = v_batch_id;
            v_available := v_initial_count + v_event_delta - v_sold_count;
            IF v_available - v_requested < 0 THEN
                RAISE EXCEPTION 'sale would make poultry batch count negative' USING ERRCODE = '23514';
            END IF;
        END LOOP;
    END IF;

    v_sale_id := pg_catalog.gen_random_uuid();
    INSERT INTO public.sales(id, farm_id, customer_id, sold_on, reference, notes)
    VALUES (v_sale_id, p_farm_id, p_customer_id, p_sold_on, p_reference, p_notes);
    FOR v_line IN SELECT value FROM pg_catalog.jsonb_array_elements(v_canonical_lines) LOOP
        INSERT INTO public.sale_lines(farm_id, sale_id, item_id, animal_id, batch_id, quantity, unit_price)
        VALUES (
            p_farm_id, v_sale_id,
            (v_line ->> 'item_id')::uuid, (v_line ->> 'animal_id')::uuid,
            (v_line ->> 'batch_id')::uuid, (v_line ->> 'quantity')::numeric(12,3),
            (v_line ->> 'unit_price')::numeric(18,0)
        );
    END LOOP;
    PERFORM private.finish_operation(p_farm_id, 'sale', p_request_id, 'sale', v_sale_id);
    RETURN v_sale_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.create_sale(uuid,uuid,uuid,date,text,text,jsonb)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_sale(uuid,uuid,uuid,date,text,text,jsonb) TO authenticated;

CREATE VIEW public.sale_totals WITH (security_invoker=true) AS
SELECT farm_id, sale_id,
       pg_catalog.sum(pg_catalog.round(quantity * unit_price, 0))::numeric(18,0) AS total_amount
FROM public.sale_lines
GROUP BY farm_id, sale_id;

-- Group 5 creates this view before sale_lines exists. Replacing it here adds
-- the approved product-sale deduction while retaining invoker RLS and zero rows.
CREATE OR REPLACE VIEW public.inventory_balances WITH (security_invoker=true) AS
WITH movements AS (
    SELECT farm_id, item_id, quantity AS quantity_delta FROM public.purchase_lines
    UNION ALL SELECT farm_id, item_id, quantity FROM public.production_records
    UNION ALL SELECT farm_id, item_id, quantity_change FROM public.inventory_adjustments
    UNION ALL SELECT farm_id, item_id, -quantity FROM public.inventory_consumptions
    UNION ALL SELECT farm_id, item_id, -quantity FROM public.sale_lines WHERE item_id IS NOT NULL
), totals AS (
    SELECT farm_id, item_id, pg_catalog.sum(quantity_delta) AS quantity_on_hand
    FROM movements GROUP BY farm_id, item_id
)
SELECT i.farm_id, i.id AS item_id, COALESCE(t.quantity_on_hand, 0)::numeric(12,3) AS quantity_on_hand
FROM public.inventory_items i
LEFT JOIN totals t ON t.farm_id = i.farm_id AND t.item_id = i.id;

CREATE TRIGGER sales_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.sales
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER sales_require_read_committed_truncate
BEFORE TRUNCATE ON public.sales
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER sale_lines_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.sale_lines
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER sale_lines_require_read_committed_truncate
BEFORE TRUNCATE ON public.sale_lines
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();

ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_lines ENABLE ROW LEVEL SECURITY;

CREATE POLICY sales_select_owner ON public.sales FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms f
    WHERE f.id = sales.farm_id AND f.owner_id = (SELECT auth.uid())
));
CREATE POLICY sale_lines_select_owner ON public.sale_lines FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms f
    WHERE f.id = sale_lines.farm_id AND f.owner_id = (SELECT auth.uid())
));

REVOKE ALL PRIVILEGES ON TABLE public.sales, public.sale_lines, public.sale_totals
    FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.sales, public.sale_lines, public.sale_totals TO authenticated;
