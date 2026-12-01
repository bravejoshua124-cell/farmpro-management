-- FarmPro V1 animal, poultry, health, breeding, and task history.
-- Requires the identity/farm foundation, public default privileges, and
-- master-record migrations. This migration is intentionally unapplied.

DO $migration_role_guard$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION
            'FarmPro animal/poultry/activity migration requires current_user = postgres; current_user is %',
            current_user
            USING ERRCODE = '42501';
    END IF;
END;
$migration_role_guard$;

CREATE TABLE public.poultry_batch_events (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    batch_id uuid NOT NULL,
    event_type text NOT NULL,
    quantity_change integer NOT NULL,
    event_date date NOT NULL DEFAULT CURRENT_DATE,
    reason text,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT poultry_batch_events_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT poultry_batch_events_batch_same_farm_fkey
        FOREIGN KEY (farm_id, batch_id)
        REFERENCES public.poultry_batches (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT poultry_batch_events_type_check
        CHECK (event_type IN ('death', 'addition', 'adjustment')),
    CONSTRAINT poultry_batch_events_quantity_nonzero_check
        CHECK (quantity_change <> 0),
    CONSTRAINT poultry_batch_events_type_sign_check
        CHECK (
            (event_type <> 'death' OR quantity_change < 0)
            AND (event_type <> 'addition' OR quantity_change > 0)
        ),
    CONSTRAINT poultry_batch_events_adjustment_reason_check
        CHECK (
            event_type <> 'adjustment'
            OR (reason IS NOT NULL
                AND reason = pg_catalog.btrim(reason)
                AND pg_catalog.char_length(reason) > 0)
        )
);

CREATE TABLE public.health_records (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    animal_id uuid,
    batch_id uuid,
    event_type text NOT NULL,
    recorded_on date NOT NULL DEFAULT CURRENT_DATE,
    description text NOT NULL,
    medicine_item_id uuid,
    request_id uuid,
    request_fingerprint text,
    notes text,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT health_records_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT health_records_animal_same_farm_fkey
        FOREIGN KEY (farm_id, animal_id)
        REFERENCES public.animals (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT health_records_batch_same_farm_fkey
        FOREIGN KEY (farm_id, batch_id)
        REFERENCES public.poultry_batches (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT health_records_medicine_same_farm_fkey
        FOREIGN KEY (farm_id, medicine_item_id)
        REFERENCES public.inventory_items (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT health_records_one_source_check
        CHECK ((animal_id IS NOT NULL) <> (batch_id IS NOT NULL)),
    CONSTRAINT health_records_event_type_check
        CHECK (event_type IN ('checkup', 'illness', 'treatment', 'vaccination', 'death')),
    CONSTRAINT health_records_description_check
        CHECK (description = pg_catalog.btrim(description)
               AND pg_catalog.char_length(description) > 0),
    CONSTRAINT health_records_death_requires_animal_check
        CHECK (event_type <> 'death' OR animal_id IS NOT NULL),
    CONSTRAINT health_records_request_pair_check
        CHECK (
            (event_type = 'treatment'
             AND request_id IS NOT NULL
             AND request_fingerprint IS NOT NULL)
            OR (event_type <> 'treatment'
                AND request_id IS NULL
                AND request_fingerprint IS NULL)
        ),
    CONSTRAINT health_records_treatment_request_check
        CHECK (event_type <> 'treatment' OR request_id IS NOT NULL),
    CONSTRAINT health_records_treatment_fingerprint_presence_check
        CHECK ((event_type = 'treatment') = (request_fingerprint IS NOT NULL))
);

CREATE TABLE public.breeding_events (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    dam_id uuid NOT NULL,
    sire_id uuid,
    event_type text NOT NULL,
    event_date date NOT NULL DEFAULT CURRENT_DATE,
    result text,
    expected_due_date date,
    notes text,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT breeding_events_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT breeding_events_dam_same_farm_fkey
        FOREIGN KEY (farm_id, dam_id)
        REFERENCES public.animals (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT breeding_events_sire_same_farm_fkey
        FOREIGN KEY (farm_id, sire_id)
        REFERENCES public.animals (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT breeding_events_distinct_parents_check
        CHECK (sire_id IS NULL OR sire_id <> dam_id),
    CONSTRAINT breeding_events_type_check
        CHECK (event_type IN ('mating', 'pregnancy_check', 'birth')),
    CONSTRAINT breeding_events_result_check
        CHECK (
            event_type <> 'pregnancy_check'
            OR (result IS NOT NULL
                AND result IN ('pregnant', 'not_pregnant', 'unknown'))
        ),
    CONSTRAINT breeding_events_due_date_check
        CHECK (expected_due_date IS NULL OR expected_due_date >= event_date)
);

CREATE TABLE public.tasks (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    title text NOT NULL,
    description text,
    due_on date,
    status text NOT NULL DEFAULT 'open',
    completed_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT tasks_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT tasks_title_check
        CHECK (title = pg_catalog.btrim(title)
               AND pg_catalog.char_length(title) BETWEEN 1 AND 160),
    CONSTRAINT tasks_status_check CHECK (status IN ('open', 'done')),
    CONSTRAINT tasks_completion_status_check
        CHECK ((status = 'done') = (completed_at IS NOT NULL))
);

-- Preserve master-item history and retirement protections as future
-- transaction tables appear. Inline the checks because this invoker trigger
-- must not call private helpers that are deliberately non-executable by
-- authenticated clients.
CREATE OR REPLACE FUNCTION private.guard_inventory_item_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_relation_name text;
    v_relation regclass;
    v_referenced boolean := false;
    v_balance numeric := 0;
    v_delta numeric;
    v_amount_expression text;
BEGIN
    IF TG_OP <> 'UPDATE' THEN
        RETURN NEW;
    END IF;

    IF (NEW.category IS DISTINCT FROM OLD.category
        OR NEW.unit IS DISTINCT FROM OLD.unit
        OR (NOT OLD.is_active AND NEW.is_active)) THEN
        FOREACH v_relation_name IN ARRAY ARRAY[
            'public.purchase_lines',
            'public.production_records',
            'public.inventory_adjustments',
            'public.inventory_consumptions',
            'public.sale_lines'
        ] LOOP
            v_relation := pg_catalog.to_regclass(v_relation_name);
            IF v_relation IS NOT NULL THEN
                EXECUTE pg_catalog.format(
                    'SELECT EXISTS (SELECT 1 FROM %s WHERE farm_id = $1 AND item_id = $2)',
                    v_relation
                ) INTO v_referenced USING OLD.farm_id, OLD.id;
                EXIT WHEN v_referenced;
            END IF;
        END LOOP;

        IF NOT v_referenced THEN
            v_relation := pg_catalog.to_regclass('public.health_records');
            IF v_relation IS NOT NULL THEN
                EXECUTE pg_catalog.format(
                    'SELECT EXISTS (SELECT 1 FROM %s WHERE farm_id = $1 AND medicine_item_id = $2)',
                    v_relation
                ) INTO v_referenced USING OLD.farm_id, OLD.id;
            END IF;
        END IF;

        IF v_referenced THEN
            IF NEW.category IS DISTINCT FROM OLD.category
               OR NEW.unit IS DISTINCT FROM OLD.unit THEN
                RAISE EXCEPTION 'inventory item category and unit cannot change after transaction history exists'
                    USING ERRCODE = '23514';
            ELSE
                RAISE EXCEPTION 'an inventory item with history cannot be reactivated after retirement'
                    USING ERRCODE = '23514';
            END IF;
        END IF;
    END IF;

    IF OLD.is_active AND NOT NEW.is_active THEN
        FOREACH v_relation_name IN ARRAY ARRAY[
            'public.purchase_lines',
            'public.production_records',
            'public.inventory_adjustments',
            'public.inventory_consumptions',
            'public.sale_lines'
        ] LOOP
            v_relation := pg_catalog.to_regclass(v_relation_name);
            IF v_relation IS NOT NULL THEN
                CASE v_relation_name
                    WHEN 'public.purchase_lines' THEN v_amount_expression := 'quantity';
                    WHEN 'public.production_records' THEN v_amount_expression := 'quantity';
                    WHEN 'public.inventory_adjustments' THEN v_amount_expression := 'quantity_change';
                    WHEN 'public.inventory_consumptions' THEN v_amount_expression := '-quantity';
                    WHEN 'public.sale_lines' THEN v_amount_expression := '-quantity';
                END CASE;
                EXECUTE pg_catalog.format(
                    'SELECT COALESCE(pg_catalog.sum(%s), 0) FROM %s WHERE farm_id = $1 AND item_id = $2',
                    v_amount_expression,
                    v_relation
                ) INTO v_delta USING OLD.farm_id, OLD.id;
                v_balance := v_balance + v_delta;
            END IF;
        END LOOP;

        IF v_balance <> 0 THEN
            RAISE EXCEPTION 'inventory item can be retired only when its stock balance is zero'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.guard_inventory_item_integrity()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX poultry_batch_events_farm_batch_event_date_idx
    ON public.poultry_batch_events (farm_id, batch_id, event_date);

CREATE UNIQUE INDEX health_records_farm_request_id_uq
    ON public.health_records (farm_id, request_id)
    WHERE request_id IS NOT NULL;
CREATE UNIQUE INDEX health_records_one_death_per_animal_uq
    ON public.health_records (farm_id, animal_id)
    WHERE event_type = 'death';
CREATE INDEX health_records_farm_recorded_on_idx
    ON public.health_records (farm_id, recorded_on);
CREATE INDEX health_records_farm_animal_recorded_on_idx
    ON public.health_records (farm_id, animal_id, recorded_on);
CREATE INDEX health_records_farm_batch_recorded_on_idx
    ON public.health_records (farm_id, batch_id, recorded_on);
CREATE INDEX health_records_farm_medicine_item_idx
    ON public.health_records (farm_id, medicine_item_id);

CREATE INDEX breeding_events_farm_dam_event_date_idx
    ON public.breeding_events (farm_id, dam_id, event_date);
CREATE INDEX breeding_events_farm_sire_event_date_idx
    ON public.breeding_events (farm_id, sire_id, event_date);
CREATE INDEX breeding_events_farm_event_date_idx
    ON public.breeding_events (farm_id, event_date);

CREATE INDEX tasks_farm_status_due_on_idx
    ON public.tasks (farm_id, status, due_on);

-- Every multi-resource path follows the approved hierarchy. Health writes
-- lock an optional medicine item before the animal or batch. Batch-count
-- writes lock the batch and recalculate in a fresh statement afterward.
CREATE FUNCTION private.guard_poultry_batch_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_initial_count integer;
    v_current_count numeric;
    v_relation regclass;
    v_sold_count numeric := 0;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'poultry batch events are append-only; add a correcting adjustment event'
            USING ERRCODE = '42501';
    END IF;

    PERFORM 1
    FROM public.poultry_batches AS b
    WHERE b.farm_id = NEW.farm_id
      AND b.id = NEW.batch_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'poultry batch does not exist in this farm'
            USING ERRCODE = '23503';
    END IF;

    -- A separate READ COMMITTED statement after the lock sees committed
    -- events/sales from any transaction that completed while this waited.
    SELECT b.initial_count
    INTO v_initial_count
    FROM public.poultry_batches AS b
    WHERE b.farm_id = NEW.farm_id
      AND b.id = NEW.batch_id;

    SELECT v_initial_count::numeric + COALESCE(pg_catalog.sum(e.quantity_change), 0)
    INTO v_current_count
    FROM public.poultry_batch_events AS e
    WHERE e.farm_id = NEW.farm_id
      AND e.batch_id = NEW.batch_id;

    v_relation := pg_catalog.to_regclass('public.sale_lines');
    IF v_relation IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'SELECT COALESCE(pg_catalog.sum(quantity), 0) FROM %s WHERE farm_id = $1 AND batch_id = $2',
            v_relation
        ) INTO v_sold_count USING NEW.farm_id, NEW.batch_id;
    END IF;

    IF v_current_count - v_sold_count + NEW.quantity_change < 0 THEN
        RAISE EXCEPTION 'poultry batch event would make the current bird count negative'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.guard_poultry_batch_event()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER poultry_batch_events_guard_count
BEFORE INSERT OR UPDATE OR DELETE ON public.poultry_batch_events
FOR EACH ROW EXECUTE FUNCTION private.guard_poultry_batch_event();

CREATE FUNCTION private.guard_health_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_item_category text;
    v_item_active boolean;
    v_has_terminal_history boolean := false;
    v_relation regclass;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'health records are append-only; use the approved correction procedure'
            USING ERRCODE = '42501';
    END IF;

    -- Lock ranks 2, 3, and 4 in order. A source row is always locked before
    -- checking its state, and each check below runs after the lock wait.
    IF NEW.medicine_item_id IS NOT NULL THEN
        PERFORM 1
        FROM public.inventory_items AS i
        WHERE i.farm_id = NEW.farm_id
          AND i.id = NEW.medicine_item_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'medicine item does not exist in this farm'
                USING ERRCODE = '23503';
        END IF;

        SELECT i.category, i.is_active
        INTO v_item_category, v_item_active
        FROM public.inventory_items AS i
        WHERE i.farm_id = NEW.farm_id
          AND i.id = NEW.medicine_item_id;
        IF v_item_category <> 'medicine' OR NOT v_item_active THEN
            RAISE EXCEPTION 'health records require an active same-farm medicine item'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    IF NEW.animal_id IS NOT NULL THEN
        PERFORM 1
        FROM public.animals AS a
        WHERE a.farm_id = NEW.farm_id
          AND a.id = NEW.animal_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'animal does not exist in this farm'
                USING ERRCODE = '23503';
        END IF;

        PERFORM 1
        FROM public.animals AS a
        WHERE a.farm_id = NEW.farm_id
          AND a.id = NEW.animal_id;

        IF NEW.event_type = 'death' THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.health_records AS h
                WHERE h.farm_id = NEW.farm_id
                  AND h.animal_id = NEW.animal_id
                  AND h.event_type = 'death'
            )
            INTO v_has_terminal_history;

            v_relation := pg_catalog.to_regclass('public.sale_lines');
            IF NOT v_has_terminal_history AND v_relation IS NOT NULL THEN
                EXECUTE pg_catalog.format(
                    'SELECT EXISTS (SELECT 1 FROM %s WHERE farm_id = $1 AND animal_id = $2)',
                    v_relation
                ) INTO v_has_terminal_history USING NEW.farm_id, NEW.animal_id;
            END IF;
            IF v_has_terminal_history THEN
                RAISE EXCEPTION 'an animal with an existing sale or death cannot be recorded as dead'
                    USING ERRCODE = '23514';
            END IF;
        END IF;
    ELSE
        PERFORM 1
        FROM public.poultry_batches AS b
        WHERE b.farm_id = NEW.farm_id
          AND b.id = NEW.batch_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'poultry batch does not exist in this farm'
                USING ERRCODE = '23503';
        END IF;

        PERFORM 1
        FROM public.poultry_batches AS b
        WHERE b.farm_id = NEW.farm_id
          AND b.id = NEW.batch_id;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.guard_health_record()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER health_records_guard_source_state
BEFORE INSERT OR UPDATE OR DELETE ON public.health_records
FOR EACH ROW EXECUTE FUNCTION private.guard_health_record();

CREATE FUNCTION private.guard_breeding_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_animal_id uuid;
    v_dam_sex text;
    v_dam_species text;
    v_sire_sex text;
    v_sire_species text;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'breeding events are immutable after creation'
            USING ERRCODE = '42501';
    END IF;

    -- Dam and sire are both rank 3. Lock them in UUID order, then re-read
    -- their current attributes in a fresh statement before validating.
    FOR v_animal_id IN
        SELECT a.id
        FROM public.animals AS a
        WHERE a.farm_id = NEW.farm_id
          AND a.id = ANY (ARRAY[NEW.dam_id, NEW.sire_id])
        ORDER BY a.id
        FOR UPDATE
    LOOP
        NULL;
    END LOOP;

    SELECT a.sex, a.species
    INTO v_dam_sex, v_dam_species
    FROM public.animals AS a
    WHERE a.farm_id = NEW.farm_id
      AND a.id = NEW.dam_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'dam does not exist in this farm'
            USING ERRCODE = '23503';
    END IF;
    IF v_dam_sex = 'male' THEN
        RAISE EXCEPTION 'dam must not have known male sex'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.sire_id IS NOT NULL THEN
        SELECT a.sex, a.species
        INTO v_sire_sex, v_sire_species
        FROM public.animals AS a
        WHERE a.farm_id = NEW.farm_id
          AND a.id = NEW.sire_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'sire does not exist in this farm'
                USING ERRCODE = '23503';
        END IF;
        IF v_sire_sex = 'female' THEN
            RAISE EXCEPTION 'sire must not have known female sex'
                USING ERRCODE = '23514';
        END IF;
        IF v_sire_species <> v_dam_species THEN
            RAISE EXCEPTION 'dam and sire must have the same species'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.guard_breeding_event()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER breeding_events_guard_parentage
BEFORE INSERT OR UPDATE OR DELETE ON public.breeding_events
FOR EACH ROW EXECUTE FUNCTION private.guard_breeding_event();

CREATE FUNCTION private.set_task_completion_time()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'done' THEN
            NEW.completed_at := pg_catalog.now();
        ELSE
            NEW.completed_at := NULL;
        END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.status = 'done' THEN
            NEW.completed_at := pg_catalog.now();
        ELSE
            NEW.completed_at := NULL;
        END IF;
    ELSE
        NEW.completed_at := OLD.completed_at;
    END IF;
    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.set_task_completion_time()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER tasks_set_completion_time
BEFORE INSERT OR UPDATE OF status, completed_at ON public.tasks
FOR EACH ROW EXECUTE FUNCTION private.set_task_completion_time();

CREATE TRIGGER poultry_batch_events_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.poultry_batch_events
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER poultry_batch_events_require_read_committed_truncate
BEFORE TRUNCATE ON public.poultry_batch_events
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();

CREATE TRIGGER health_records_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.health_records
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER health_records_require_read_committed_truncate
BEFORE TRUNCATE ON public.health_records
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();

CREATE TRIGGER breeding_events_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.breeding_events
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER breeding_events_require_read_committed_truncate
BEFORE TRUNCATE ON public.breeding_events
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();

CREATE TRIGGER tasks_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.tasks
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER tasks_require_read_committed_truncate
BEFORE TRUNCATE ON public.tasks
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();

ALTER TABLE public.poultry_batch_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.breeding_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY poultry_batch_events_select_owner
ON public.poultry_batch_events FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms AS f
    WHERE f.id = poultry_batch_events.farm_id
      AND f.owner_id = (SELECT auth.uid())
));

CREATE POLICY health_records_select_owner
ON public.health_records FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms AS f
    WHERE f.id = health_records.farm_id
      AND f.owner_id = (SELECT auth.uid())
));

CREATE POLICY breeding_events_select_owner
ON public.breeding_events FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms AS f
    WHERE f.id = breeding_events.farm_id
      AND f.owner_id = (SELECT auth.uid())
));
CREATE POLICY breeding_events_insert_owner
ON public.breeding_events FOR INSERT TO authenticated
WITH CHECK (EXISTS (
    SELECT 1 FROM public.farms AS f
    WHERE f.id = breeding_events.farm_id
      AND f.owner_id = (SELECT auth.uid())
));

CREATE POLICY tasks_select_owner
ON public.tasks FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms AS f
    WHERE f.id = tasks.farm_id
      AND f.owner_id = (SELECT auth.uid())
));
CREATE POLICY tasks_insert_owner
ON public.tasks FOR INSERT TO authenticated
WITH CHECK (EXISTS (
    SELECT 1 FROM public.farms AS f
    WHERE f.id = tasks.farm_id
      AND f.owner_id = (SELECT auth.uid())
));
CREATE POLICY tasks_update_owner
ON public.tasks FOR UPDATE TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms AS f
    WHERE f.id = tasks.farm_id
      AND f.owner_id = (SELECT auth.uid())
))
WITH CHECK (EXISTS (
    SELECT 1 FROM public.farms AS f
    WHERE f.id = tasks.farm_id
      AND f.owner_id = (SELECT auth.uid())
));
CREATE POLICY tasks_delete_owner
ON public.tasks FOR DELETE TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms AS f
    WHERE f.id = tasks.farm_id
      AND f.owner_id = (SELECT auth.uid())
));

REVOKE ALL PRIVILEGES ON TABLE
    public.poultry_batch_events,
    public.health_records,
    public.breeding_events,
    public.tasks
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
    public.poultry_batch_events,
    public.health_records,
    public.breeding_events,
    public.tasks
TO authenticated;

GRANT INSERT (farm_id, dam_id, sire_id, event_type, event_date,
              result, expected_due_date, notes)
ON public.breeding_events TO authenticated;

GRANT INSERT (farm_id, title, description, due_on, status),
      UPDATE (title, description, due_on, status)
ON public.tasks TO authenticated;
GRANT DELETE ON TABLE public.tasks TO authenticated;
