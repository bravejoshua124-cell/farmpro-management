-- FarmPro V1 inventory transactions and production.
-- Requires identity/farm foundation, public default privileges, master records,
-- and animal/poultry/activity history. Intentionally local and unapplied.

DO $migration_role_guard$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION
            'FarmPro inventory/production migration requires current_user = postgres; current_user is %',
            current_user USING ERRCODE = '42501';
    END IF;
END;
$migration_role_guard$;

-- A private request registry makes retries atomic with their source writes.
CREATE TABLE private.operation_requests (
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    operation text NOT NULL,
    request_id uuid NOT NULL,
    payload_fingerprint text NOT NULL,
    result_type text,
    result_id uuid,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT operation_requests_pk PRIMARY KEY (farm_id, operation, request_id),
    CONSTRAINT operation_requests_result_pair_check
        CHECK ((result_type IS NULL) = (result_id IS NULL))
);
REVOKE ALL PRIVILEGES ON TABLE private.operation_requests
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.purchases (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    supplier_id uuid,
    purchased_on date NOT NULL DEFAULT CURRENT_DATE,
    reference text,
    notes text,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT purchases_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT purchases_supplier_same_farm_fkey FOREIGN KEY (farm_id, supplier_id)
        REFERENCES public.counterparties (farm_id, id) ON DELETE RESTRICT
);

CREATE TABLE public.purchase_lines (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    purchase_id uuid NOT NULL,
    item_id uuid NOT NULL,
    quantity numeric(12,3) NOT NULL,
    unit_cost numeric(18,0) NOT NULL,
    CONSTRAINT purchase_lines_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT purchase_lines_purchase_same_farm_fkey FOREIGN KEY (farm_id, purchase_id)
        REFERENCES public.purchases (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT purchase_lines_item_same_farm_fkey FOREIGN KEY (farm_id, item_id)
        REFERENCES public.inventory_items (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT purchase_lines_quantity_positive_check CHECK (quantity > 0),
    CONSTRAINT purchase_lines_unit_cost_nonnegative_check CHECK (unit_cost >= 0)
);

CREATE TABLE public.inventory_consumptions (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    item_id uuid NOT NULL,
    quantity numeric(12,3) NOT NULL,
    consumed_on date NOT NULL DEFAULT CURRENT_DATE,
    health_record_id uuid,
    animal_id uuid,
    batch_id uuid,
    notes text,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT inventory_consumptions_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT inventory_consumptions_item_same_farm_fkey FOREIGN KEY (farm_id, item_id)
        REFERENCES public.inventory_items (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT inventory_consumptions_health_same_farm_fkey FOREIGN KEY (farm_id, health_record_id)
        REFERENCES public.health_records (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT inventory_consumptions_animal_same_farm_fkey FOREIGN KEY (farm_id, animal_id)
        REFERENCES public.animals (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT inventory_consumptions_batch_same_farm_fkey FOREIGN KEY (farm_id, batch_id)
        REFERENCES public.poultry_batches (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT inventory_consumptions_quantity_positive_check CHECK (quantity > 0),
    CONSTRAINT inventory_consumptions_one_source_check
        CHECK (NOT (animal_id IS NOT NULL AND batch_id IS NOT NULL))
);

CREATE TABLE public.inventory_adjustments (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    item_id uuid NOT NULL,
    quantity_change numeric(12,3) NOT NULL,
    adjusted_on date NOT NULL DEFAULT CURRENT_DATE,
    reason text NOT NULL,
    reverses_adjustment_id uuid,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT inventory_adjustments_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT inventory_adjustments_item_same_farm_fkey FOREIGN KEY (farm_id, item_id)
        REFERENCES public.inventory_items (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT inventory_adjustments_reversal_same_farm_fkey FOREIGN KEY (farm_id, reverses_adjustment_id)
        REFERENCES public.inventory_adjustments (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT inventory_adjustments_nonzero_check CHECK (quantity_change <> 0),
    CONSTRAINT inventory_adjustments_reason_check
        CHECK (reason = pg_catalog.btrim(reason) AND pg_catalog.char_length(reason) > 0),
    CONSTRAINT inventory_adjustments_not_self_reversal_check
        CHECK (reverses_adjustment_id IS NULL OR reverses_adjustment_id <> id)
);

CREATE TABLE public.production_records (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    item_id uuid NOT NULL,
    quantity numeric(12,3) NOT NULL,
    recorded_on date NOT NULL DEFAULT CURRENT_DATE,
    animal_id uuid,
    batch_id uuid,
    notes text,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT production_records_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT production_records_item_same_farm_fkey FOREIGN KEY (farm_id, item_id)
        REFERENCES public.inventory_items (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT production_records_animal_same_farm_fkey FOREIGN KEY (farm_id, animal_id)
        REFERENCES public.animals (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT production_records_batch_same_farm_fkey FOREIGN KEY (farm_id, batch_id)
        REFERENCES public.poultry_batches (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT production_records_quantity_positive_check CHECK (quantity > 0),
    CONSTRAINT production_records_one_source_check
        CHECK ((animal_id IS NOT NULL) <> (batch_id IS NOT NULL))
);

CREATE INDEX purchases_farm_purchased_on_idx ON public.purchases (farm_id, purchased_on);
CREATE INDEX purchases_farm_supplier_purchased_on_idx ON public.purchases (farm_id, supplier_id, purchased_on);
CREATE INDEX purchase_lines_farm_purchase_idx ON public.purchase_lines (farm_id, purchase_id);
CREATE INDEX purchase_lines_farm_item_idx ON public.purchase_lines (farm_id, item_id);
CREATE INDEX inventory_consumptions_farm_item_date_idx ON public.inventory_consumptions (farm_id, item_id, consumed_on);
CREATE INDEX inventory_consumptions_farm_animal_date_idx ON public.inventory_consumptions (farm_id, animal_id, consumed_on);
CREATE INDEX inventory_consumptions_farm_batch_date_idx ON public.inventory_consumptions (farm_id, batch_id, consumed_on);
CREATE UNIQUE INDEX inventory_consumptions_farm_health_record_uq ON public.inventory_consumptions (farm_id, health_record_id) WHERE health_record_id IS NOT NULL;
CREATE INDEX inventory_adjustments_farm_item_date_idx ON public.inventory_adjustments (farm_id, item_id, adjusted_on);
CREATE UNIQUE INDEX inventory_adjustments_one_reversal_uq ON public.inventory_adjustments (farm_id, reverses_adjustment_id) WHERE reverses_adjustment_id IS NOT NULL;
CREATE INDEX production_records_farm_date_idx ON public.production_records (farm_id, recorded_on);
CREATE INDEX production_records_farm_item_date_idx ON public.production_records (farm_id, item_id, recorded_on);
CREATE INDEX production_records_farm_animal_date_idx ON public.production_records (farm_id, animal_id, recorded_on);
CREATE INDEX production_records_farm_batch_date_idx ON public.production_records (farm_id, batch_id, recorded_on);

DO $crypto_preflight$
BEGIN
    IF pg_catalog.getdatabaseencoding() <> 'UTF8' THEN
        RAISE EXCEPTION 'FarmPro idempotency requires a UTF8 database encoding';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_extension e
        JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
        WHERE e.extname = 'pgcrypto'
          AND pg_catalog.to_regprocedure(pg_catalog.format('%I.digest(bytea,text)', n.nspname)) IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'FarmPro idempotency requires installed pgcrypto with digest(bytea,text)';
    END IF;
END;
$crypto_preflight$;

CREATE FUNCTION private.request_fingerprint(p_payload jsonb)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER VOLATILE SET search_path = '' AS $function$
DECLARE v_crypto_schema text; v_digest bytea;
BEGIN
    SELECT n.nspname INTO v_crypto_schema FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pgcrypto';
    EXECUTE pg_catalog.format('SELECT %I.digest(pg_catalog.convert_to($1, %L), %L)', v_crypto_schema, 'UTF8', 'sha256')
       INTO v_digest USING p_payload::text;
    RETURN 'v1:sha256:' || pg_catalog.encode(v_digest, 'hex');
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.request_fingerprint(jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.canonical_text(p_value text, p_optional boolean)
RETURNS text LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $function$
DECLARE v_value text;
BEGIN
    IF p_value IS NULL THEN RETURN NULL; END IF;
    v_value:=normalize(pg_catalog.replace(pg_catalog.replace(p_value,E'\r\n',E'\n'),E'\r',E'\n'),NFC);
    v_value:=pg_catalog.btrim(v_value);
    IF p_optional AND v_value='' THEN RETURN NULL; END IF;
    RETURN v_value;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.canonical_text(text,boolean) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.begin_operation(p_farm_id uuid, p_operation text, p_request_id uuid, p_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER VOLATILE SET search_path = '' AS $function$
DECLARE v_fingerprint text; v_old_fingerprint text; v_result_id uuid;
BEGIN
    IF p_request_id IS NULL THEN RAISE EXCEPTION 'request_id is required' USING ERRCODE='22023'; END IF;
    v_fingerprint:=private.request_fingerprint(p_payload);
    INSERT INTO private.operation_requests(farm_id,operation,request_id,payload_fingerprint)
    VALUES(p_farm_id,p_operation,p_request_id,v_fingerprint)
    ON CONFLICT (farm_id,operation,request_id) DO NOTHING;
    IF FOUND THEN RETURN NULL; END IF;
    SELECT payload_fingerprint,result_id INTO v_old_fingerprint,v_result_id
    FROM private.operation_requests WHERE farm_id=p_farm_id AND operation=p_operation AND request_id=p_request_id;
    IF v_old_fingerprint IS DISTINCT FROM v_fingerprint THEN
        RAISE EXCEPTION 'idempotency key was already used with a different request' USING ERRCODE='23505';
    END IF;
    IF v_result_id IS NULL THEN RAISE EXCEPTION 'idempotent operation result is unavailable' USING ERRCODE='55000'; END IF;
    RETURN v_result_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.begin_operation(uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.finish_operation(p_farm_id uuid,p_operation text,p_request_id uuid,p_result_type text,p_result_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
BEGIN
    UPDATE private.operation_requests SET result_type=p_result_type,result_id=p_result_id
    WHERE farm_id=p_farm_id AND operation=p_operation AND request_id=p_request_id AND result_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'operation request claim could not be completed' USING ERRCODE='55000'; END IF;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.finish_operation(uuid,text,uuid,text,uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.ensure_operation_request_complete()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
BEGIN
    IF EXISTS (SELECT 1 FROM private.operation_requests r
        WHERE r.farm_id=NEW.farm_id AND r.operation=NEW.operation AND r.request_id=NEW.request_id
          AND (r.result_type IS NULL OR r.result_id IS NULL)) THEN
        RAISE EXCEPTION 'operation request must store its result before commit' USING ERRCODE='23514';
    END IF;
    RETURN NULL;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.ensure_operation_request_complete() FROM PUBLIC, anon, authenticated, service_role;
CREATE CONSTRAINT TRIGGER operation_requests_require_result
AFTER INSERT OR UPDATE ON private.operation_requests DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION private.ensure_operation_request_complete();

CREATE FUNCTION private.operation_owner(p_farm_id uuid)
RETURNS boolean LANGUAGE sql SECURITY INVOKER STABLE SET search_path = '' AS $function$
    SELECT auth.uid() IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.farms f WHERE f.id=p_farm_id AND f.owner_id=auth.uid()
    )
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.operation_owner(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.guard_inventory_movement()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER VOLATILE SET search_path = '' AS $function$
DECLARE v_category text; v_active boolean; v_delta numeric; v_balance numeric;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'inventory movement history is append-only' USING ERRCODE='42501';
    END IF;
    PERFORM 1 FROM public.inventory_items i
    WHERE i.farm_id=NEW.farm_id AND i.id=NEW.item_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'item not found in farm' USING ERRCODE='23503'; END IF;
    SELECT category,is_active INTO v_category,v_active FROM public.inventory_items
    WHERE farm_id=NEW.farm_id AND id=NEW.item_id;
    IF NOT v_active THEN RAISE EXCEPTION 'inactive inventory items cannot be used' USING ERRCODE='23514'; END IF;
    IF TG_TABLE_NAME='production_records' AND v_category<>'product' THEN
        RAISE EXCEPTION 'production requires a product item' USING ERRCODE='23514';
    END IF;
    IF TG_TABLE_NAME='inventory_consumptions' AND NEW.health_record_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.health_records h WHERE h.farm_id=NEW.farm_id AND h.id=NEW.health_record_id
          AND h.event_type IN ('treatment','vaccination') AND h.medicine_item_id=NEW.item_id
          AND h.recorded_on=NEW.consumed_on AND h.animal_id IS NOT DISTINCT FROM NEW.animal_id
          AND h.batch_id IS NOT DISTINCT FROM NEW.batch_id
    ) THEN RAISE EXCEPTION 'linked consumption must match its treatment or vaccination' USING ERRCODE='23514'; END IF;
    IF TG_TABLE_NAME='inventory_adjustments' AND NEW.reverses_adjustment_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.inventory_adjustments a WHERE a.farm_id=NEW.farm_id
          AND a.id=NEW.reverses_adjustment_id AND a.item_id=NEW.item_id
          AND NEW.quantity_change=-a.quantity_change
    ) THEN RAISE EXCEPTION 'reversal must use same item and exact opposite quantity' USING ERRCODE='23514'; END IF;
    IF TG_TABLE_NAME IN ('purchase_lines','production_records') THEN v_delta:=NEW.quantity;
    ELSIF TG_TABLE_NAME='inventory_adjustments' THEN v_delta:=NEW.quantity_change;
    ELSE v_delta:=-NEW.quantity; END IF;
    SELECT private.inventory_item_balance(NEW.farm_id,NEW.item_id) INTO v_balance;
    IF v_balance+v_delta<0 THEN RAISE EXCEPTION 'inventory movement would make stock negative' USING ERRCODE='23514'; END IF;
    RETURN NEW;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.guard_inventory_movement() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER purchase_lines_guard_movement BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_lines
FOR EACH ROW EXECUTE FUNCTION private.guard_inventory_movement();
CREATE TRIGGER inventory_consumptions_guard_movement BEFORE INSERT OR UPDATE OR DELETE ON public.inventory_consumptions
FOR EACH ROW EXECUTE FUNCTION private.guard_inventory_movement();
CREATE TRIGGER inventory_adjustments_guard_movement BEFORE INSERT OR UPDATE OR DELETE ON public.inventory_adjustments
FOR EACH ROW EXECUTE FUNCTION private.guard_inventory_movement();
CREATE TRIGGER production_records_guard_movement BEFORE INSERT OR UPDATE OR DELETE ON public.production_records
FOR EACH ROW EXECUTE FUNCTION private.guard_inventory_movement();

CREATE FUNCTION private.guard_purchase_supplier()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE v_role text;
BEGIN
    IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'purchases are immutable' USING ERRCODE='42501'; END IF;
    IF NEW.supplier_id IS NOT NULL THEN
        PERFORM 1 FROM public.counterparties c WHERE c.farm_id=NEW.farm_id AND c.id=NEW.supplier_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'supplier not found in farm' USING ERRCODE='23503'; END IF;
        SELECT role INTO v_role FROM public.counterparties WHERE farm_id=NEW.farm_id AND id=NEW.supplier_id;
        IF v_role NOT IN ('supplier','both') THEN RAISE EXCEPTION 'counterparty must have supplier role' USING ERRCODE='23514'; END IF;
    END IF;
    RETURN NEW;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.guard_purchase_supplier() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER purchases_guard_supplier BEFORE INSERT OR UPDATE OR DELETE ON public.purchases
FOR EACH ROW EXECUTE FUNCTION private.guard_purchase_supplier();

CREATE FUNCTION private.require_purchase_lines()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE v_farm uuid; v_purchase uuid;
BEGIN
    IF TG_TABLE_NAME='purchases' THEN
        v_farm:=COALESCE(NEW.farm_id,OLD.farm_id); v_purchase:=COALESCE(NEW.id,OLD.id);
    ELSE
        v_farm:=COALESCE(NEW.farm_id,OLD.farm_id); v_purchase:=COALESCE(NEW.purchase_id,OLD.purchase_id);
    END IF;
    IF EXISTS (SELECT 1 FROM public.purchases p WHERE p.farm_id=v_farm AND p.id=v_purchase)
       AND NOT EXISTS (SELECT 1 FROM public.purchase_lines l WHERE l.farm_id=v_farm AND l.purchase_id=v_purchase) THEN
        RAISE EXCEPTION 'purchase must contain at least one line' USING ERRCODE='23514';
    END IF;
    RETURN NULL;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.require_purchase_lines() FROM PUBLIC, anon, authenticated, service_role;
CREATE CONSTRAINT TRIGGER purchases_require_line AFTER INSERT OR UPDATE ON public.purchases
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.require_purchase_lines();
CREATE CONSTRAINT TRIGGER purchase_lines_preserve_nonempty AFTER DELETE OR UPDATE ON public.purchase_lines
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION private.require_purchase_lines();

CREATE FUNCTION public.create_purchase(
    p_farm_id uuid,p_request_id uuid,p_supplier_id uuid,p_purchased_on date,
    p_reference text,p_notes text,p_lines jsonb
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path = '' AS $function$
DECLARE v_id uuid:=pg_catalog.gen_random_uuid(); v_replay uuid; v_line jsonb;
        v_ids uuid[]; v_item uuid; v_quantity numeric(12,3); v_quantity_raw numeric;
        v_cost numeric(18,0); v_role text; v_payload jsonb; v_canonical_lines jsonb;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation' USING ERRCODE='25001'; END IF;
    IF NOT private.operation_owner(p_farm_id) THEN RAISE EXCEPTION 'farm is not owned by authenticated user' USING ERRCODE='42501'; END IF;
    IF p_lines IS NULL OR pg_catalog.jsonb_typeof(p_lines)<>'array' THEN
        RAISE EXCEPTION 'purchase lines must be an array' USING ERRCODE='22023';
    END IF;
    IF pg_catalog.jsonb_array_length(p_lines)=0 THEN
        RAISE EXCEPTION 'purchase requires at least one line' USING ERRCODE='22023';
    END IF;
    SELECT pg_catalog.array_agg(DISTINCT (x.value->>'item_id')::uuid ORDER BY (x.value->>'item_id')::uuid),
           pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'item_id',(x.value->>'item_id')::uuid,
             'quantity',pg_catalog.trim_scale((x.value->>'quantity')::numeric(12,3)),
             'unit_cost',pg_catalog.round((x.value->>'unit_cost')::numeric,0)::numeric(18,0))
             ORDER BY (x.value->>'item_id')::uuid,
                      pg_catalog.trim_scale((x.value->>'quantity')::numeric(12,3)),
                      pg_catalog.round((x.value->>'unit_cost')::numeric,0))
    INTO v_ids,v_canonical_lines FROM pg_catalog.jsonb_array_elements(p_lines) x(value);
    FOR v_line IN SELECT value FROM pg_catalog.jsonb_array_elements(p_lines) LOOP
        v_quantity_raw:=(v_line->>'quantity')::numeric;
        IF v_quantity_raw IS NULL OR v_quantity_raw<=0 OR v_quantity_raw<>v_quantity_raw::numeric(12,3) THEN
            RAISE EXCEPTION 'purchase quantity must be positive with at most three decimal places' USING ERRCODE='22023';
        END IF;
        IF (v_line->>'unit_cost')::numeric IS NULL OR (v_line->>'unit_cost')::numeric<0 THEN
            RAISE EXCEPTION 'purchase unit cost must be nonnegative' USING ERRCODE='22023';
        END IF;
    END LOOP;
    p_reference:=private.canonical_text(p_reference,true);
    p_notes:=private.canonical_text(p_notes,true);
    v_payload:=pg_catalog.jsonb_build_object('v',1,'farm_id',p_farm_id,'supplier_id',p_supplier_id,
      'purchased_on',COALESCE(p_purchased_on,CURRENT_DATE),'reference',p_reference,'notes',p_notes,'lines',v_canonical_lines);
    v_replay:=private.begin_operation(p_farm_id,'purchase',p_request_id,v_payload);
    IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
    IF p_supplier_id IS NOT NULL THEN
        PERFORM 1 FROM public.counterparties c WHERE c.farm_id=p_farm_id AND c.id=p_supplier_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'supplier not found in farm' USING ERRCODE='23503'; END IF;
        SELECT role INTO v_role FROM public.counterparties WHERE farm_id=p_farm_id AND id=p_supplier_id;
        IF v_role NOT IN ('supplier','both') THEN RAISE EXCEPTION 'counterparty must have supplier role' USING ERRCODE='23514'; END IF;
    END IF;
    PERFORM i.id FROM public.inventory_items i WHERE i.farm_id=p_farm_id AND i.id=ANY(v_ids) ORDER BY i.id FOR UPDATE;
    IF (SELECT pg_catalog.count(*) FROM public.inventory_items i WHERE i.farm_id=p_farm_id AND i.id=ANY(v_ids))<>pg_catalog.cardinality(v_ids) THEN
        RAISE EXCEPTION 'purchase item not found in farm' USING ERRCODE='23503';
    END IF;
    INSERT INTO public.purchases(id,farm_id,supplier_id,purchased_on,reference,notes)
    VALUES(v_id,p_farm_id,p_supplier_id,COALESCE(p_purchased_on,CURRENT_DATE),p_reference,p_notes);
    FOR v_line IN SELECT value FROM pg_catalog.jsonb_array_elements(p_lines) LOOP
        v_item:=(v_line->>'item_id')::uuid; v_quantity:=(v_line->>'quantity')::numeric(12,3);
        v_cost:=pg_catalog.round((v_line->>'unit_cost')::numeric,0)::numeric(18,0);
        INSERT INTO public.purchase_lines(farm_id,purchase_id,item_id,quantity,unit_cost)
        VALUES(p_farm_id,v_id,v_item,v_quantity,v_cost);
    END LOOP;
    PERFORM private.finish_operation(p_farm_id,'purchase',p_request_id,'purchase',v_id);
    RETURN v_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.create_purchase(uuid,uuid,uuid,date,text,text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_purchase(uuid,uuid,uuid,date,text,text,jsonb) TO authenticated;

CREATE FUNCTION public.record_inventory_consumption(
    p_farm_id uuid,p_request_id uuid,p_item_id uuid,p_quantity numeric,
    p_consumed_on date,p_animal_id uuid,p_batch_id uuid,p_notes text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path = '' AS $function$
DECLARE v_id uuid:=pg_catalog.gen_random_uuid(); v_replay uuid; v_payload jsonb; v_balance numeric;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation' USING ERRCODE='25001'; END IF;
    IF NOT private.operation_owner(p_farm_id) THEN RAISE EXCEPTION 'farm is not owned by authenticated user' USING ERRCODE='42501'; END IF;
    IF p_quantity IS NULL OR p_quantity<=0 OR p_quantity<>p_quantity::numeric(12,3) OR (p_animal_id IS NOT NULL AND p_batch_id IS NOT NULL) THEN
        RAISE EXCEPTION 'positive quantity and at most one source are required' USING ERRCODE='22023';
    END IF;
    p_consumed_on:=COALESCE(p_consumed_on,CURRENT_DATE); p_notes:=private.canonical_text(p_notes,true);
    v_payload:=pg_catalog.jsonb_build_object('v',1,'farm_id',p_farm_id,'item_id',p_item_id,
      'quantity',pg_catalog.trim_scale(p_quantity::numeric(12,3)),'consumed_on',p_consumed_on,
      'animal_id',p_animal_id,'batch_id',p_batch_id,'notes',p_notes);
    v_replay:=private.begin_operation(p_farm_id,'inventory_consumption',p_request_id,v_payload);
    IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
    PERFORM 1 FROM public.inventory_items i WHERE i.farm_id=p_farm_id AND i.id=p_item_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'item not found in farm' USING ERRCODE='23503'; END IF;
    IF p_animal_id IS NOT NULL THEN
        PERFORM 1 FROM public.animals a WHERE a.farm_id=p_farm_id AND a.id=p_animal_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'animal not found in farm' USING ERRCODE='23503'; END IF;
    ELSIF p_batch_id IS NOT NULL THEN
        PERFORM 1 FROM public.poultry_batches b WHERE b.farm_id=p_farm_id AND b.id=p_batch_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'batch not found in farm' USING ERRCODE='23503'; END IF;
    END IF;
    SELECT private.inventory_item_balance(p_farm_id,p_item_id) INTO v_balance;
    IF v_balance-p_quantity<0 THEN RAISE EXCEPTION 'insufficient stock' USING ERRCODE='23514'; END IF;
    INSERT INTO public.inventory_consumptions(id,farm_id,item_id,quantity,consumed_on,animal_id,batch_id,notes)
    VALUES(v_id,p_farm_id,p_item_id,p_quantity,COALESCE(p_consumed_on,CURRENT_DATE),p_animal_id,p_batch_id,p_notes);
    PERFORM private.finish_operation(p_farm_id,'inventory_consumption',p_request_id,'inventory_consumption',v_id);
    RETURN v_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.record_inventory_consumption(uuid,uuid,uuid,numeric,date,uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_inventory_consumption(uuid,uuid,uuid,numeric,date,uuid,uuid,text) TO authenticated;

CREATE FUNCTION public.record_inventory_adjustment(
    p_farm_id uuid,p_request_id uuid,p_item_id uuid,p_quantity_change numeric,
    p_adjusted_on date,p_reason text,p_reverses_adjustment_id uuid DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path = '' AS $function$
DECLARE v_id uuid:=pg_catalog.gen_random_uuid(); v_replay uuid; v_payload jsonb; v_balance numeric;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation' USING ERRCODE='25001'; END IF;
    IF NOT private.operation_owner(p_farm_id) THEN RAISE EXCEPTION 'farm is not owned by authenticated user' USING ERRCODE='42501'; END IF;
    IF p_quantity_change IS NULL OR p_quantity_change=0 OR p_quantity_change<>p_quantity_change::numeric(12,3) OR p_reason IS NULL OR pg_catalog.btrim(p_reason)='' THEN
        RAISE EXCEPTION 'nonzero adjustment and reason are required' USING ERRCODE='22023';
    END IF;
    p_adjusted_on:=COALESCE(p_adjusted_on,CURRENT_DATE); p_reason:=private.canonical_text(p_reason,false);
    v_payload:=pg_catalog.jsonb_build_object('v',1,'farm_id',p_farm_id,'item_id',p_item_id,
      'quantity_change',pg_catalog.trim_scale(p_quantity_change::numeric(12,3)),'adjusted_on',p_adjusted_on,
      'reason',p_reason,'reverses_adjustment_id',p_reverses_adjustment_id);
    v_replay:=private.begin_operation(p_farm_id,'inventory_adjustment',p_request_id,v_payload);
    IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
    PERFORM 1 FROM public.inventory_items i WHERE i.farm_id=p_farm_id AND i.id=p_item_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'item not found in farm' USING ERRCODE='23503'; END IF;
    IF p_reverses_adjustment_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.inventory_adjustments a WHERE a.farm_id=p_farm_id AND a.id=p_reverses_adjustment_id
          AND a.item_id=p_item_id AND a.quantity_change=-p_quantity_change
    ) THEN RAISE EXCEPTION 'reversal must reference same item with exact opposite quantity' USING ERRCODE='23514'; END IF;
    SELECT private.inventory_item_balance(p_farm_id,p_item_id) INTO v_balance;
    IF v_balance+p_quantity_change<0 THEN RAISE EXCEPTION 'adjustment would make stock negative' USING ERRCODE='23514'; END IF;
    INSERT INTO public.inventory_adjustments(id,farm_id,item_id,quantity_change,adjusted_on,reason,reverses_adjustment_id)
    VALUES(v_id,p_farm_id,p_item_id,p_quantity_change,COALESCE(p_adjusted_on,CURRENT_DATE),pg_catalog.btrim(p_reason),p_reverses_adjustment_id);
    PERFORM private.finish_operation(p_farm_id,'inventory_adjustment',p_request_id,'inventory_adjustment',v_id);
    RETURN v_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.record_inventory_adjustment(uuid,uuid,uuid,numeric,date,text,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_inventory_adjustment(uuid,uuid,uuid,numeric,date,text,uuid) TO authenticated;

CREATE FUNCTION public.record_production(
    p_farm_id uuid,p_request_id uuid,p_item_id uuid,p_quantity numeric,
    p_recorded_on date,p_animal_id uuid,p_batch_id uuid,p_notes text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path = '' AS $function$
DECLARE v_id uuid:=pg_catalog.gen_random_uuid(); v_replay uuid; v_payload jsonb; v_category text; v_active boolean;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation' USING ERRCODE='25001'; END IF;
    IF NOT private.operation_owner(p_farm_id) THEN RAISE EXCEPTION 'farm is not owned by authenticated user' USING ERRCODE='42501'; END IF;
    IF p_quantity IS NULL OR p_quantity<=0 OR p_quantity<>p_quantity::numeric(12,3) OR ((p_animal_id IS NOT NULL)=(p_batch_id IS NOT NULL)) THEN
        RAISE EXCEPTION 'positive quantity and exactly one source are required' USING ERRCODE='22023';
    END IF;
    p_recorded_on:=COALESCE(p_recorded_on,CURRENT_DATE); p_notes:=private.canonical_text(p_notes,true);
    v_payload:=pg_catalog.jsonb_build_object('v',1,'farm_id',p_farm_id,'item_id',p_item_id,
      'quantity',pg_catalog.trim_scale(p_quantity::numeric(12,3)),'recorded_on',p_recorded_on,
      'animal_id',p_animal_id,'batch_id',p_batch_id,'notes',p_notes);
    v_replay:=private.begin_operation(p_farm_id,'production',p_request_id,v_payload);
    IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
    PERFORM 1 FROM public.inventory_items i WHERE i.farm_id=p_farm_id AND i.id=p_item_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'item not found in farm' USING ERRCODE='23503'; END IF;
    SELECT category,is_active INTO v_category,v_active FROM public.inventory_items WHERE farm_id=p_farm_id AND id=p_item_id;
    IF v_category<>'product' OR NOT v_active THEN RAISE EXCEPTION 'production requires an active product item' USING ERRCODE='23514'; END IF;
    IF p_animal_id IS NOT NULL THEN
        PERFORM 1 FROM public.animals a WHERE a.farm_id=p_farm_id AND a.id=p_animal_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'animal not found in farm' USING ERRCODE='23503'; END IF;
    ELSE
        PERFORM 1 FROM public.poultry_batches b WHERE b.farm_id=p_farm_id AND b.id=p_batch_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'batch not found in farm' USING ERRCODE='23503'; END IF;
    END IF;
    INSERT INTO public.production_records(id,farm_id,item_id,quantity,recorded_on,animal_id,batch_id,notes)
    VALUES(v_id,p_farm_id,p_item_id,p_quantity,COALESCE(p_recorded_on,CURRENT_DATE),p_animal_id,p_batch_id,p_notes);
    PERFORM private.finish_operation(p_farm_id,'production',p_request_id,'production',v_id);
    RETURN v_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.record_production(uuid,uuid,uuid,numeric,date,uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_production(uuid,uuid,uuid,numeric,date,uuid,uuid,text) TO authenticated;

CREATE FUNCTION public.record_health_event(
    p_farm_id uuid,p_request_id uuid,p_animal_id uuid,p_batch_id uuid,
    p_event_type text,p_recorded_on date,p_description text,
    p_medicine_item_id uuid,p_quantity numeric,p_notes text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path = '' AS $function$
DECLARE
    v_id uuid:=pg_catalog.gen_random_uuid(); v_consumption_id uuid:=pg_catalog.gen_random_uuid();
    v_replay uuid; v_payload jsonb; v_fingerprint text; v_balance numeric; v_category text; v_active boolean;
    v_has_death boolean:=false; v_has_sale boolean:=false; v_sale_lines regclass;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation' USING ERRCODE='25001'; END IF;
    IF NOT private.operation_owner(p_farm_id) THEN RAISE EXCEPTION 'farm is not owned by authenticated user' USING ERRCODE='42501'; END IF;
    IF ((p_animal_id IS NOT NULL)=(p_batch_id IS NOT NULL))
       OR p_event_type NOT IN ('checkup','illness','treatment','vaccination','death')
       OR p_description IS NULL OR pg_catalog.btrim(p_description)='' THEN
        RAISE EXCEPTION 'one source, valid event type, and description are required' USING ERRCODE='22023';
    END IF;
    p_recorded_on:=COALESCE(p_recorded_on,CURRENT_DATE);
    p_description:=private.canonical_text(p_description,false); p_notes:=private.canonical_text(p_notes,true);
    IF (p_medicine_item_id IS NULL)<>(p_quantity IS NULL) OR (p_quantity IS NOT NULL AND (p_quantity<=0 OR p_quantity<>p_quantity::numeric(12,3)))
       OR (p_medicine_item_id IS NOT NULL AND p_event_type NOT IN ('treatment','vaccination')) THEN
        RAISE EXCEPTION 'medicine and positive quantity must be supplied together for treatment or vaccination' USING ERRCODE='22023';
    END IF;
    v_payload:=pg_catalog.jsonb_build_object('v',1,'farm_id',p_farm_id,'animal_id',p_animal_id,'batch_id',p_batch_id,
       'event_type',p_event_type,'recorded_on',p_recorded_on,'description',p_description,
       'medicine_item_id',p_medicine_item_id,
       'quantity',CASE WHEN p_quantity IS NULL THEN NULL ELSE pg_catalog.trim_scale(p_quantity::numeric(12,3)) END,
       'notes',p_notes);
    v_replay:=private.begin_operation(p_farm_id,'health_event',p_request_id,v_payload);
    IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
    -- Rank 2: medicine. Fresh balance read follows its row lock.
    IF p_medicine_item_id IS NOT NULL THEN
        PERFORM 1 FROM public.inventory_items i WHERE i.farm_id=p_farm_id AND i.id=p_medicine_item_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'medicine item not found in farm' USING ERRCODE='23503'; END IF;
        SELECT category,is_active INTO v_category,v_active FROM public.inventory_items
        WHERE farm_id=p_farm_id AND id=p_medicine_item_id;
        IF v_category<>'medicine' OR NOT v_active THEN RAISE EXCEPTION 'medicine must be active and same-farm' USING ERRCODE='23514'; END IF;
    END IF;
    -- Rank 3: animal, then rank 4: poultry batch.
    IF p_animal_id IS NOT NULL THEN
        PERFORM 1 FROM public.animals a WHERE a.farm_id=p_farm_id AND a.id=p_animal_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'animal not found in farm' USING ERRCODE='23503'; END IF;
        IF p_event_type='death' THEN
            SELECT EXISTS (
                SELECT 1 FROM public.health_records h
                WHERE h.farm_id=p_farm_id AND h.animal_id=p_animal_id AND h.event_type='death'
            ) INTO v_has_death;
            v_sale_lines:=pg_catalog.to_regclass('public.sale_lines');
            IF v_sale_lines IS NOT NULL THEN
                EXECUTE pg_catalog.format(
                    'SELECT EXISTS (SELECT 1 FROM %s WHERE farm_id=$1 AND animal_id=$2)',
                    v_sale_lines
                ) INTO v_has_sale USING p_farm_id,p_animal_id;
            END IF;
            IF v_has_death OR v_has_sale THEN
                RAISE EXCEPTION 'sold or dead animal cannot receive another terminal event' USING ERRCODE='23514';
            END IF;
        END IF;
    ELSE
        PERFORM 1 FROM public.poultry_batches b WHERE b.farm_id=p_farm_id AND b.id=p_batch_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'batch not found in farm' USING ERRCODE='23503'; END IF;
    END IF;
    IF p_medicine_item_id IS NOT NULL THEN
        SELECT private.inventory_item_balance(p_farm_id,p_medicine_item_id) INTO v_balance;
        IF v_balance-p_quantity<0 THEN RAISE EXCEPTION 'insufficient medicine stock' USING ERRCODE='23514'; END IF;
    END IF;
    v_fingerprint:=private.request_fingerprint(v_payload);
    INSERT INTO public.health_records(id,farm_id,animal_id,batch_id,event_type,recorded_on,description,
       medicine_item_id,request_id,request_fingerprint,notes)
    VALUES(v_id,p_farm_id,p_animal_id,p_batch_id,p_event_type,COALESCE(p_recorded_on,CURRENT_DATE),
       pg_catalog.btrim(p_description),p_medicine_item_id,
       CASE WHEN p_event_type='treatment' THEN p_request_id ELSE NULL END,
       CASE WHEN p_event_type='treatment' THEN v_fingerprint ELSE NULL END,p_notes);
    IF p_medicine_item_id IS NOT NULL THEN
        INSERT INTO public.inventory_consumptions(id,farm_id,item_id,quantity,consumed_on,health_record_id,animal_id,batch_id)
        VALUES(v_consumption_id,p_farm_id,p_medicine_item_id,p_quantity,COALESCE(p_recorded_on,CURRENT_DATE),v_id,p_animal_id,p_batch_id);
    END IF;
    PERFORM private.finish_operation(p_farm_id,'health_event',p_request_id,'health_record',v_id);
    RETURN v_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.record_health_event(uuid,uuid,uuid,uuid,text,date,text,uuid,numeric,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_health_event(uuid,uuid,uuid,uuid,text,date,text,uuid,numeric,text) TO authenticated;

-- Sales are introduced in the next dependency group. That migration must
-- CREATE OR REPLACE this view to add the sale_lines stock deduction.
CREATE VIEW public.inventory_balances WITH (security_invoker=true) AS
WITH movements AS (
    SELECT farm_id,item_id,quantity AS delta FROM public.purchase_lines
    UNION ALL SELECT farm_id,item_id,quantity FROM public.production_records
    UNION ALL SELECT farm_id,item_id,quantity_change FROM public.inventory_adjustments
    UNION ALL SELECT farm_id,item_id,-quantity FROM public.inventory_consumptions
), totals AS (
    SELECT farm_id,item_id,pg_catalog.sum(delta) AS quantity_on_hand
    FROM movements GROUP BY farm_id,item_id
)
SELECT i.farm_id,i.id AS item_id,COALESCE(t.quantity_on_hand,0)::numeric(12,3) AS quantity_on_hand
FROM public.inventory_items i LEFT JOIN totals t ON t.farm_id=i.farm_id AND t.item_id=i.id;

CREATE TRIGGER purchases_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.purchases FOR EACH STATEMENT
EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER purchases_require_read_committed_truncate BEFORE TRUNCATE ON public.purchases
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER purchase_lines_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_lines FOR EACH STATEMENT
EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER purchase_lines_require_read_committed_truncate BEFORE TRUNCATE ON public.purchase_lines
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER inventory_consumptions_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.inventory_consumptions FOR EACH STATEMENT
EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER inventory_consumptions_require_read_committed_truncate BEFORE TRUNCATE ON public.inventory_consumptions
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER inventory_adjustments_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.inventory_adjustments FOR EACH STATEMENT
EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER inventory_adjustments_require_read_committed_truncate BEFORE TRUNCATE ON public.inventory_adjustments
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER production_records_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.production_records FOR EACH STATEMENT
EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER production_records_require_read_committed_truncate BEFORE TRUNCATE ON public.production_records
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();

ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_consumptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY purchases_select_owner ON public.purchases FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.farms f WHERE f.id=purchases.farm_id AND f.owner_id=(SELECT auth.uid())));
CREATE POLICY purchase_lines_select_owner ON public.purchase_lines FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.farms f WHERE f.id=purchase_lines.farm_id AND f.owner_id=(SELECT auth.uid())));
CREATE POLICY inventory_consumptions_select_owner ON public.inventory_consumptions FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.farms f WHERE f.id=inventory_consumptions.farm_id AND f.owner_id=(SELECT auth.uid())));
CREATE POLICY inventory_adjustments_select_owner ON public.inventory_adjustments FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.farms f WHERE f.id=inventory_adjustments.farm_id AND f.owner_id=(SELECT auth.uid())));
CREATE POLICY production_records_select_owner ON public.production_records FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.farms f WHERE f.id=production_records.farm_id AND f.owner_id=(SELECT auth.uid())));

REVOKE ALL PRIVILEGES ON TABLE public.purchases,public.purchase_lines,public.inventory_consumptions,
    public.inventory_adjustments,public.production_records,public.inventory_balances
FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.purchases,public.purchase_lines,public.inventory_consumptions,
    public.inventory_adjustments,public.production_records,public.inventory_balances TO authenticated;
