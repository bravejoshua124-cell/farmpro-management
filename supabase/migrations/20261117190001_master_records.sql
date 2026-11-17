-- FarmPro master records: counterparties, animals, poultry batches,
-- and inventory items. Requires the identity/farm and public-default-
-- privileges migrations to have run first.

DO $migration_role_guard$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION
            'FarmPro master-record migration requires current_user = postgres; current_user is %',
            current_user
            USING ERRCODE = '42501';
    END IF;
END;
$migration_role_guard$;

CREATE TABLE public.counterparties (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    role text NOT NULL,
    name text NOT NULL,
    phone text,
    email text,
    address text,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    updated_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT counterparties_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT counterparties_role_check
        CHECK (role IN ('customer', 'supplier', 'both')),
    CONSTRAINT counterparties_name_check
        CHECK (name = pg_catalog.btrim(name)
               AND pg_catalog.char_length(name) BETWEEN 1 AND 160)
);

CREATE TABLE public.animals (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    species text NOT NULL,
    tag_code text,
    name text,
    sex text,
    birth_date date,
    acquired_on date NOT NULL,
    dam_id uuid,
    sire_id uuid,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    updated_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT animals_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT animals_dam_same_farm_fkey
        FOREIGN KEY (farm_id, dam_id)
        REFERENCES public.animals (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT animals_sire_same_farm_fkey
        FOREIGN KEY (farm_id, sire_id)
        REFERENCES public.animals (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT animals_species_check
        CHECK (species IN ('pig', 'cattle', 'goat', 'sheep', 'other')),
    CONSTRAINT animals_sex_check
        CHECK (sex IS NULL OR sex IN ('female', 'male', 'unknown')),
    CONSTRAINT animals_name_trimmed_check
        CHECK (name IS NULL OR name = pg_catalog.btrim(name)),
    CONSTRAINT animals_tag_code_trimmed_check
        CHECK (tag_code IS NULL OR tag_code = pg_catalog.btrim(tag_code)),
    CONSTRAINT animals_birth_before_acquired_check
        CHECK (birth_date IS NULL OR birth_date <= acquired_on),
    CONSTRAINT animals_not_own_parent_check
        CHECK ((dam_id IS NULL OR dam_id <> id)
               AND (sire_id IS NULL OR sire_id <> id))
);

CREATE TABLE public.poultry_batches (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    species text NOT NULL,
    purpose text NOT NULL,
    batch_name text,
    acquired_on date NOT NULL,
    initial_count integer NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT poultry_batches_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT poultry_batches_species_check
        CHECK (species IN ('chicken', 'duck', 'turkey', 'other')),
    CONSTRAINT poultry_batches_purpose_check
        CHECK (purpose IN ('eggs', 'meat', 'breeding', 'mixed')),
    CONSTRAINT poultry_batches_name_trimmed_check
        CHECK (batch_name IS NULL OR batch_name = pg_catalog.btrim(batch_name)),
    CONSTRAINT poultry_batches_initial_count_positive_check
        CHECK (initial_count > 0)
);

CREATE TABLE public.inventory_items (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    name text NOT NULL,
    category text NOT NULL,
    unit text NOT NULL,
    reorder_level numeric(12,3),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    updated_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT inventory_items_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT inventory_items_name_trimmed_length_check
        CHECK (name = pg_catalog.btrim(name)
               AND pg_catalog.char_length(name) BETWEEN 1 AND 120),
    CONSTRAINT inventory_items_category_check
        CHECK (category IN ('feed', 'medicine', 'supplies', 'product', 'other')),
    CONSTRAINT inventory_items_unit_check
        CHECK (unit IN ('kg', 'g', 'l', 'ml', 'unit', 'bag', 'bale', 'tray', 'dozen')),
    CONSTRAINT inventory_items_reorder_level_check
        CHECK (reorder_level IS NULL OR reorder_level >= 0)
);

CREATE INDEX counterparties_farm_role_name_idx
    ON public.counterparties (farm_id, role, name);

CREATE INDEX animals_farm_species_idx
    ON public.animals (farm_id, species);
CREATE INDEX animals_farm_acquired_on_idx
    ON public.animals (farm_id, acquired_on);
CREATE INDEX animals_farm_dam_idx
    ON public.animals (farm_id, dam_id);
CREATE INDEX animals_farm_sire_idx
    ON public.animals (farm_id, sire_id);
CREATE UNIQUE INDEX animals_farm_tag_code_lower_uq
    ON public.animals (farm_id, pg_catalog.lower(tag_code))
    WHERE tag_code IS NOT NULL;

CREATE INDEX poultry_batches_farm_acquired_on_idx
    ON public.poultry_batches (farm_id, acquired_on);

CREATE UNIQUE INDEX inventory_items_farm_name_lower_uq
    ON public.inventory_items (farm_id, pg_catalog.lower(name));
CREATE INDEX inventory_items_farm_category_name_idx
    ON public.inventory_items (farm_id, category, name);

-- Trigger-only functions run with the invoking role. Every direct client
-- function privilege is revoked; PostgreSQL invokes trigger functions by
-- their trigger binding without exposing them as callable client RPCs.
CREATE FUNCTION private.set_master_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.set_master_updated_at()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.guard_counterparty_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_relation regclass;
    v_referenced boolean;
BEGIN
    IF NEW.role IS NOT DISTINCT FROM OLD.role THEN
        RETURN NEW;
    END IF;

    -- These transaction tables are introduced by later approved migrations.
    -- Check them when present; future reference-write triggers must lock this
    -- counterparty row and validate the required role before inserting.
    IF NEW.role = 'supplier' THEN
        v_relation := pg_catalog.to_regclass('public.sales');
        IF v_relation IS NOT NULL THEN
            EXECUTE pg_catalog.format(
                'SELECT EXISTS (SELECT 1 FROM %s WHERE farm_id = $1 AND customer_id = $2)',
                v_relation
            ) INTO v_referenced USING NEW.farm_id, NEW.id;
            IF v_referenced THEN
                RAISE EXCEPTION 'counterparty role cannot change to supplier while referenced by a sale'
                    USING ERRCODE = '23514';
            END IF;
        END IF;
    ELSIF NEW.role = 'customer' THEN
        v_relation := pg_catalog.to_regclass('public.purchases');
        IF v_relation IS NOT NULL THEN
            EXECUTE pg_catalog.format(
                'SELECT EXISTS (SELECT 1 FROM %s WHERE farm_id = $1 AND supplier_id = $2)',
                v_relation
            ) INTO v_referenced USING NEW.farm_id, NEW.id;
            IF v_referenced THEN
                RAISE EXCEPTION 'counterparty role cannot change to customer while referenced by a purchase'
                    USING ERRCODE = '23514';
            END IF;
        END IF;

        v_relation := pg_catalog.to_regclass('public.expenses');
        IF v_relation IS NOT NULL THEN
            EXECUTE pg_catalog.format(
                'SELECT EXISTS (SELECT 1 FROM %s WHERE farm_id = $1 AND supplier_id = $2)',
                v_relation
            ) INTO v_referenced USING NEW.farm_id, NEW.id;
            IF v_referenced THEN
                RAISE EXCEPTION 'counterparty role cannot change to customer while referenced by an expense'
                    USING ERRCODE = '23514';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.guard_counterparty_role_change()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER counterparties_guard_role_change
BEFORE UPDATE OF role ON public.counterparties
FOR EACH ROW EXECUTE FUNCTION private.guard_counterparty_role_change();

CREATE FUNCTION private.guard_animal_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_cycle boolean;
BEGIN
    IF NEW.acquired_on > CURRENT_DATE THEN
        RAISE EXCEPTION 'animal acquisition date cannot be in the future'
            USING ERRCODE = '22023';
    END IF;

    -- Serialize parentage changes within a farm. The ancestry check is a
    -- separate statement after this transaction-level lock, so at READ
    -- COMMITTED it sees any competing parentage change that just committed.
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('farmpro:animal-parentage:' || NEW.farm_id::text, 0)
    );

    WITH RECURSIVE ancestors(animal_id) AS (
        SELECT parent_id
        FROM (VALUES (NEW.dam_id), (NEW.sire_id)) AS seed(parent_id)
        WHERE parent_id IS NOT NULL
        UNION
        SELECT parent_id
        FROM ancestors AS a
        JOIN public.animals AS parent
          ON parent.farm_id = NEW.farm_id
         AND parent.id = a.animal_id
        CROSS JOIN LATERAL (VALUES (parent.dam_id), (parent.sire_id)) AS next_parent(parent_id)
        WHERE parent_id IS NOT NULL
    )
    SELECT EXISTS (
        SELECT 1 FROM ancestors WHERE animal_id = NEW.id
    ) INTO v_cycle;

    IF v_cycle THEN
        RAISE EXCEPTION 'animal parentage cannot contain a cycle'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.guard_animal_integrity()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER animals_guard_integrity
BEFORE INSERT OR UPDATE OF farm_id, acquired_on, dam_id, sire_id
ON public.animals
FOR EACH ROW EXECUTE FUNCTION private.guard_animal_integrity();

CREATE FUNCTION private.guard_poultry_batch_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_relation regclass;
    v_has_history boolean;
BEGIN
    IF NEW.acquired_on > CURRENT_DATE THEN
        RAISE EXCEPTION 'poultry batch acquisition date cannot be in the future'
            USING ERRCODE = '22023';
    END IF;

    IF TG_OP = 'UPDATE'
       AND NEW.initial_count IS DISTINCT FROM OLD.initial_count THEN
        v_relation := pg_catalog.to_regclass('public.poultry_batch_events');
        IF v_relation IS NOT NULL THEN
            EXECUTE pg_catalog.format(
                'SELECT EXISTS (SELECT 1 FROM %s WHERE farm_id = $1 AND batch_id = $2)',
                v_relation
            ) INTO v_has_history USING NEW.farm_id, NEW.id;
            IF v_has_history THEN
                RAISE EXCEPTION 'initial_count cannot change after a poultry batch event exists'
                    USING ERRCODE = '23514';
            END IF;
        END IF;

        v_relation := pg_catalog.to_regclass('public.sale_lines');
        IF v_relation IS NOT NULL THEN
            EXECUTE pg_catalog.format(
                'SELECT EXISTS (SELECT 1 FROM %s WHERE farm_id = $1 AND batch_id = $2)',
                v_relation
            ) INTO v_has_history USING NEW.farm_id, NEW.id;
            IF v_has_history THEN
                RAISE EXCEPTION 'initial_count cannot change after a poultry batch sale exists'
                    USING ERRCODE = '23514';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.guard_poultry_batch_integrity()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER poultry_batches_guard_integrity
BEFORE INSERT OR UPDATE OF acquired_on, initial_count
ON public.poultry_batches
FOR EACH ROW EXECUTE FUNCTION private.guard_poultry_batch_integrity();

CREATE FUNCTION private.inventory_item_has_history(
    p_farm_id uuid,
    p_item_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_relation_name text;
    v_relation regclass;
    v_referenced boolean;
BEGIN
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
            ) INTO v_referenced USING p_farm_id, p_item_id;
            IF v_referenced THEN
                RETURN true;
            END IF;
        END IF;
    END LOOP;
    RETURN false;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.inventory_item_has_history(uuid, uuid)
    FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.inventory_item_balance(
    p_farm_id uuid,
    p_item_id uuid
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY INVOKER
VOLATILE
SET search_path = ''
AS $function$
DECLARE
    v_relation regclass;
    v_balance numeric := 0;
    v_delta numeric;
BEGIN
    v_relation := pg_catalog.to_regclass('public.purchase_lines');
    IF v_relation IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'SELECT COALESCE(pg_catalog.sum(quantity), 0) FROM %s WHERE farm_id = $1 AND item_id = $2',
            v_relation
        ) INTO v_delta USING p_farm_id, p_item_id;
        v_balance := v_balance + v_delta;
    END IF;

    v_relation := pg_catalog.to_regclass('public.production_records');
    IF v_relation IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'SELECT COALESCE(pg_catalog.sum(quantity), 0) FROM %s WHERE farm_id = $1 AND item_id = $2',
            v_relation
        ) INTO v_delta USING p_farm_id, p_item_id;
        v_balance := v_balance + v_delta;
    END IF;

    v_relation := pg_catalog.to_regclass('public.inventory_adjustments');
    IF v_relation IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'SELECT COALESCE(pg_catalog.sum(quantity_change), 0) FROM %s WHERE farm_id = $1 AND item_id = $2',
            v_relation
        ) INTO v_delta USING p_farm_id, p_item_id;
        v_balance := v_balance + v_delta;
    END IF;

    v_relation := pg_catalog.to_regclass('public.inventory_consumptions');
    IF v_relation IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'SELECT COALESCE(-pg_catalog.sum(quantity), 0) FROM %s WHERE farm_id = $1 AND item_id = $2',
            v_relation
        ) INTO v_delta USING p_farm_id, p_item_id;
        v_balance := v_balance + v_delta;
    END IF;

    v_relation := pg_catalog.to_regclass('public.sale_lines');
    IF v_relation IS NOT NULL THEN
        EXECUTE pg_catalog.format(
            'SELECT COALESCE(-pg_catalog.sum(quantity), 0) FROM %s WHERE farm_id = $1 AND item_id = $2',
            v_relation
        ) INTO v_delta USING p_farm_id, p_item_id;
        v_balance := v_balance + v_delta;
    END IF;

    RETURN v_balance;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.inventory_item_balance(uuid, uuid)
    FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.guard_inventory_item_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_has_history boolean;
    v_balance numeric;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF (NEW.category IS DISTINCT FROM OLD.category
            OR NEW.unit IS DISTINCT FROM OLD.unit)
           AND private.inventory_item_has_history(OLD.farm_id, OLD.id) THEN
            RAISE EXCEPTION 'inventory item category and unit cannot change after transaction history exists'
                USING ERRCODE = '23514';
        END IF;

        IF NOT OLD.is_active AND NEW.is_active
           AND private.inventory_item_has_history(OLD.farm_id, OLD.id) THEN
            RAISE EXCEPTION 'an inventory item with history cannot be reactivated after retirement'
                USING ERRCODE = '23514';
        END IF;

        IF OLD.is_active AND NOT NEW.is_active THEN
            v_balance := private.inventory_item_balance(OLD.farm_id, OLD.id);
            IF v_balance <> 0 THEN
                RAISE EXCEPTION 'inventory item can be retired only when its stock balance is zero'
                    USING ERRCODE = '23514';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION private.guard_inventory_item_integrity()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER inventory_items_guard_integrity
BEFORE UPDATE OF category, unit, is_active ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION private.guard_inventory_item_integrity();

CREATE TRIGGER counterparties_set_updated_at
BEFORE UPDATE ON public.counterparties
FOR EACH ROW EXECUTE FUNCTION private.set_master_updated_at();
CREATE TRIGGER animals_set_updated_at
BEFORE UPDATE ON public.animals
FOR EACH ROW EXECUTE FUNCTION private.set_master_updated_at();
CREATE TRIGGER inventory_items_set_updated_at
BEFORE UPDATE ON public.inventory_items
FOR EACH ROW EXECUTE FUNCTION private.set_master_updated_at();

ALTER TABLE public.counterparties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.animals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poultry_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY counterparties_select_owner ON public.counterparties
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = counterparties.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));
CREATE POLICY counterparties_insert_owner ON public.counterparties
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = counterparties.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));
CREATE POLICY counterparties_update_owner ON public.counterparties
    FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = counterparties.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = counterparties.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));

CREATE POLICY animals_select_owner ON public.animals
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = animals.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));
CREATE POLICY animals_insert_owner ON public.animals
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = animals.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));
CREATE POLICY animals_update_owner ON public.animals
    FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = animals.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = animals.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));

CREATE POLICY poultry_batches_select_owner ON public.poultry_batches
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = poultry_batches.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));
CREATE POLICY poultry_batches_insert_owner ON public.poultry_batches
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = poultry_batches.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));
CREATE POLICY poultry_batches_update_owner ON public.poultry_batches
    FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = poultry_batches.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = poultry_batches.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));

CREATE POLICY inventory_items_select_owner ON public.inventory_items
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = inventory_items.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));
CREATE POLICY inventory_items_insert_owner ON public.inventory_items
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = inventory_items.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));
CREATE POLICY inventory_items_update_owner ON public.inventory_items
    FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = inventory_items.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.farms AS f
        WHERE f.id = inventory_items.farm_id
          AND f.owner_id = (SELECT auth.uid())
    ));

REVOKE ALL PRIVILEGES ON TABLE
    public.counterparties,
    public.animals,
    public.poultry_batches,
    public.inventory_items
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
    public.counterparties,
    public.animals,
    public.poultry_batches,
    public.inventory_items
TO authenticated;

GRANT INSERT (farm_id, role, name, phone, email, address),
      UPDATE (role, name, phone, email, address)
ON public.counterparties TO authenticated;

GRANT INSERT (farm_id, species, tag_code, name, sex, birth_date, acquired_on, dam_id, sire_id),
      UPDATE (species, tag_code, name, sex, birth_date, acquired_on, dam_id, sire_id)
ON public.animals TO authenticated;

GRANT INSERT (farm_id, species, purpose, batch_name, acquired_on, initial_count),
      UPDATE (species, purpose, batch_name, acquired_on, initial_count)
ON public.poultry_batches TO authenticated;

GRANT INSERT (farm_id, name, category, unit, reorder_level),
      UPDATE (name, category, unit, reorder_level, is_active)
ON public.inventory_items TO authenticated;
