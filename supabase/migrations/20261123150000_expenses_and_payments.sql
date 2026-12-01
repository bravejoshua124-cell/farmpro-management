-- Requires the identity/farm, public-default-privilege, master-record,
-- activity-history, inventory/production, and sales migrations.

DO $migration_role_guard$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION
            'FarmPro expenses/payments migration requires current_user = postgres; current_user is %',
            current_user USING ERRCODE = '42501';
    END IF;
END;
$migration_role_guard$;

CREATE TABLE public.expenses (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    category text NOT NULL,
    amount numeric(18,0) NOT NULL,
    spent_on date NOT NULL DEFAULT CURRENT_DATE,
    description text NOT NULL,
    supplier_id uuid,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT expenses_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT expenses_category_check CHECK (
        category IN ('labor', 'utilities', 'veterinary', 'transport', 'maintenance', 'other')
    ),
    CONSTRAINT expenses_amount_positive_check CHECK (
        amount > 0 AND amount <> 'NaN'::numeric
    ),
    CONSTRAINT expenses_description_nonempty_check CHECK (
        description <> '' AND description = pg_catalog.btrim(description)
    ),
    CONSTRAINT expenses_supplier_same_farm_fkey
        FOREIGN KEY (farm_id, supplier_id)
        REFERENCES public.counterparties (farm_id, id) ON DELETE RESTRICT
);

CREATE INDEX expenses_farm_spent_on_idx ON public.expenses (farm_id, spent_on);
CREATE INDEX expenses_farm_category_spent_on_idx
    ON public.expenses (farm_id, category, spent_on);
CREATE INDEX expenses_farm_supplier_spent_on_idx
    ON public.expenses (farm_id, supplier_id, spent_on);

CREATE TABLE public.payments (
    id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    farm_id uuid NOT NULL REFERENCES public.farms (id) ON DELETE RESTRICT,
    sale_id uuid,
    purchase_id uuid,
    expense_id uuid,
    amount numeric(18,0) NOT NULL,
    paid_on date NOT NULL DEFAULT CURRENT_DATE,
    method text,
    reference text,
    created_at timestamp with time zone NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT payments_farm_id_id_key UNIQUE (farm_id, id),
    CONSTRAINT payments_exactly_one_target_check CHECK (
        pg_catalog.num_nonnulls(sale_id, purchase_id, expense_id) = 1
    ),
    CONSTRAINT payments_amount_positive_check CHECK (
        amount > 0 AND amount <> 'NaN'::numeric
    ),
    CONSTRAINT payments_method_check CHECK (
        method IS NULL OR method IN ('cash', 'bank_transfer', 'mobile_money', 'card', 'other')
    ),
    CONSTRAINT payments_reference_nonempty_check CHECK (
        reference IS NULL OR (reference <> '' AND reference = pg_catalog.btrim(reference))
    ),
    CONSTRAINT payments_sale_same_farm_fkey
        FOREIGN KEY (farm_id, sale_id)
        REFERENCES public.sales (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT payments_purchase_same_farm_fkey
        FOREIGN KEY (farm_id, purchase_id)
        REFERENCES public.purchases (farm_id, id) ON DELETE RESTRICT,
    CONSTRAINT payments_expense_same_farm_fkey
        FOREIGN KEY (farm_id, expense_id)
        REFERENCES public.expenses (farm_id, id) ON DELETE RESTRICT
);

CREATE INDEX payments_farm_sale_paid_on_idx
    ON public.payments (farm_id, sale_id, paid_on);
CREATE INDEX payments_farm_purchase_paid_on_idx
    ON public.payments (farm_id, purchase_id, paid_on);
CREATE INDEX payments_farm_expense_paid_on_idx
    ON public.payments (farm_id, expense_id, paid_on);

CREATE FUNCTION private.guard_expense()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
VOLATILE
SET search_path = ''
AS $function$
DECLARE
    v_role text;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'expenses are immutable after posting' USING ERRCODE = '42501';
    END IF;

    NEW.description := private.canonical_text(NEW.description, false);
    IF NEW.description IS NULL OR NEW.description = '' THEN
        RAISE EXCEPTION 'expense description is required' USING ERRCODE = '22023';
    END IF;

    IF NEW.supplier_id IS NOT NULL THEN
        PERFORM 1
        FROM public.counterparties c
        WHERE c.farm_id = NEW.farm_id AND c.id = NEW.supplier_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'expense supplier does not exist in this farm' USING ERRCODE = '23503';
        END IF;

        -- Separate statement after the counterparty lock: observe a role
        -- change that committed while this insert waited.
        SELECT c.role INTO v_role
        FROM public.counterparties c
        WHERE c.farm_id = NEW.farm_id AND c.id = NEW.supplier_id;
        IF v_role NOT IN ('supplier', 'both') THEN
            RAISE EXCEPTION 'expense counterparty must have supplier role' USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.guard_expense()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER expenses_guard_insert_only
BEFORE INSERT OR UPDATE OR DELETE ON public.expenses
FOR EACH ROW EXECUTE FUNCTION private.guard_expense();

CREATE FUNCTION private.validate_payment_target(
    p_farm_id uuid,
    p_target_type text,
    p_target_id uuid,
    p_amount numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
VOLATILE
SET search_path = ''
AS $function$
DECLARE
    v_total numeric(18,0);
    v_paid numeric(18,0);
BEGIN
    IF p_target_id IS NULL OR p_target_type IS NULL
       OR p_target_type NOT IN ('sale', 'purchase', 'expense') THEN
        RAISE EXCEPTION 'payment target is invalid' USING ERRCODE = '22023';
    END IF;
    IF p_amount IS NULL OR p_amount::text IN ('NaN', 'Infinity', '-Infinity') OR p_amount <= 0 THEN
        RAISE EXCEPTION 'payment amount must be positive' USING ERRCODE = '22023';
    END IF;

    IF p_target_type = 'sale' THEN
        PERFORM 1 FROM public.sales s
        WHERE s.farm_id = p_farm_id AND s.id = p_target_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'sale payment target does not exist in this farm' USING ERRCODE = '23503';
        END IF;

        -- This is deliberately a new statement after FOR UPDATE. The target
        -- lock serializes payments; READ COMMITTED gives this query a fresh
        -- snapshot after any lock wait.
        SELECT COALESCE(st.total_amount, 0)::numeric(18,0),
               COALESCE(pt.paid_amount, 0)::numeric(18,0)
        INTO v_total, v_paid
        FROM public.sales s
        LEFT JOIN public.sale_totals st
          ON st.farm_id = s.farm_id AND st.sale_id = s.id
        CROSS JOIN LATERAL (
            SELECT COALESCE(pg_catalog.sum(p.amount), 0)::numeric(18,0) AS paid_amount
            FROM public.payments p
            WHERE p.farm_id = s.farm_id AND p.sale_id = s.id
        ) pt
        WHERE s.farm_id = p_farm_id AND s.id = p_target_id;
    ELSIF p_target_type = 'purchase' THEN
        PERFORM 1 FROM public.purchases p
        WHERE p.farm_id = p_farm_id AND p.id = p_target_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'purchase payment target does not exist in this farm' USING ERRCODE = '23503';
        END IF;

        SELECT COALESCE(t.total_amount, 0)::numeric(18,0),
               COALESCE(pt.paid_amount, 0)::numeric(18,0)
        INTO v_total, v_paid
        FROM public.purchases p
        CROSS JOIN LATERAL (
            SELECT COALESCE(
                       pg_catalog.sum(pg_catalog.round(pl.quantity * pl.unit_cost, 0)),
                       0
                   )::numeric(18,0) AS total_amount
            FROM public.purchase_lines pl
            WHERE pl.farm_id = p.farm_id AND pl.purchase_id = p.id
        ) t
        CROSS JOIN LATERAL (
            SELECT COALESCE(pg_catalog.sum(pay.amount), 0)::numeric(18,0) AS paid_amount
            FROM public.payments pay
            WHERE pay.farm_id = p.farm_id AND pay.purchase_id = p.id
        ) pt
        WHERE p.farm_id = p_farm_id AND p.id = p_target_id;
    ELSE
        PERFORM 1 FROM public.expenses e
        WHERE e.farm_id = p_farm_id AND e.id = p_target_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'expense payment target does not exist in this farm' USING ERRCODE = '23503';
        END IF;

        SELECT e.amount::numeric(18,0),
               COALESCE(pt.paid_amount, 0)::numeric(18,0)
        INTO v_total, v_paid
        FROM public.expenses e
        CROSS JOIN LATERAL (
            SELECT COALESCE(pg_catalog.sum(pay.amount), 0)::numeric(18,0) AS paid_amount
            FROM public.payments pay
            WHERE pay.farm_id = e.farm_id AND pay.expense_id = e.id
        ) pt
        WHERE e.farm_id = p_farm_id AND e.id = p_target_id;
    END IF;

    IF v_total IS NULL OR v_paid IS NULL OR v_total < 0 OR v_paid < 0 OR v_paid > v_total THEN
        RAISE EXCEPTION 'payment target has an invalid outstanding-balance state' USING ERRCODE = '23514';
    END IF;
    IF p_amount IS NULL OR p_amount <= 0 OR p_amount > v_total - v_paid THEN
        RAISE EXCEPTION 'payment exceeds the target outstanding balance' USING ERRCODE = '23514';
    END IF;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.validate_payment_target(uuid,text,uuid,numeric)
    FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.guard_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
VOLATILE
SET search_path = ''
AS $function$
DECLARE
    v_target_type text;
    v_target_id uuid;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'payments are immutable after posting' USING ERRCODE = '42501';
    END IF;
    IF pg_catalog.num_nonnulls(NEW.sale_id, NEW.purchase_id, NEW.expense_id) <> 1 THEN
        RAISE EXCEPTION 'payment must reference exactly one target' USING ERRCODE = '23514';
    END IF;
    IF NEW.amount <= 0 OR NEW.amount = 'NaN'::numeric THEN
        RAISE EXCEPTION 'payment amount must be a positive whole currency unit' USING ERRCODE = '23514';
    END IF;

    NEW.reference := private.canonical_text(NEW.reference, true);
    IF NEW.sale_id IS NOT NULL THEN
        v_target_type := 'sale';
        v_target_id := NEW.sale_id;
    ELSIF NEW.purchase_id IS NOT NULL THEN
        v_target_type := 'purchase';
        v_target_id := NEW.purchase_id;
    ELSE
        v_target_type := 'expense';
        v_target_id := NEW.expense_id;
    END IF;

    PERFORM private.validate_payment_target(NEW.farm_id, v_target_type, v_target_id, NEW.amount);
    RETURN NEW;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION private.guard_payment()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER payments_guard_insert_only
BEFORE INSERT OR UPDATE OR DELETE ON public.payments
FOR EACH ROW EXECUTE FUNCTION private.guard_payment();

CREATE FUNCTION public.record_expense(
    p_farm_id uuid,
    p_request_id uuid,
    p_supplier_id uuid,
    p_category text,
    p_amount numeric,
    p_spent_on date,
    p_description text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $function$
DECLARE
    v_amount numeric(18,0);
    v_description text;
    v_payload jsonb;
    v_replay uuid;
    v_expense_id uuid;
    v_role text;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation' USING ERRCODE = '25001';
    END IF;
    IF NOT private.operation_owner(p_farm_id) THEN
        RAISE EXCEPTION 'farm is not owned by the authenticated user' USING ERRCODE = '42501';
    END IF;
    IF p_category IS NULL
       OR p_category NOT IN ('labor', 'utilities', 'veterinary', 'transport', 'maintenance', 'other') THEN
        RAISE EXCEPTION 'expense category is invalid' USING ERRCODE = '22023';
    END IF;
    IF p_amount IS NULL OR p_amount::text IN ('NaN', 'Infinity', '-Infinity') OR p_amount <= 0 THEN
        RAISE EXCEPTION 'expense amount must be positive' USING ERRCODE = '22023';
    END IF;

    v_amount := pg_catalog.round(p_amount, 0)::numeric(18,0);
    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'expense amount must round to at least one whole currency unit' USING ERRCODE = '22023';
    END IF;
    p_spent_on := COALESCE(p_spent_on, CURRENT_DATE);
    v_description := private.canonical_text(p_description, false);
    IF v_description IS NULL OR v_description = '' THEN
        RAISE EXCEPTION 'expense description is required' USING ERRCODE = '22023';
    END IF;

    v_payload := pg_catalog.jsonb_build_object(
        'version', 1,
        'operation', 'record_expense',
        'farm_id', pg_catalog.lower(p_farm_id::text),
        'supplier_id', CASE WHEN p_supplier_id IS NULL THEN NULL ELSE pg_catalog.lower(p_supplier_id::text) END,
        'category', p_category,
        'amount', v_amount,
        'spent_on', pg_catalog.to_char(p_spent_on, 'YYYY-MM-DD'),
        'description', v_description
    );
    v_replay := private.begin_operation(p_farm_id, 'expense', p_request_id, v_payload);
    IF v_replay IS NOT NULL THEN
        RETURN v_replay;
    END IF;

    IF p_supplier_id IS NOT NULL THEN
        PERFORM 1 FROM public.counterparties c
        WHERE c.farm_id = p_farm_id AND c.id = p_supplier_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'expense supplier does not exist in this farm' USING ERRCODE = '23503';
        END IF;
        -- Re-read the supplier role after acquiring its lock.
        SELECT c.role INTO v_role FROM public.counterparties c
        WHERE c.farm_id = p_farm_id AND c.id = p_supplier_id;
        IF v_role NOT IN ('supplier', 'both') THEN
            RAISE EXCEPTION 'expense counterparty must have supplier role' USING ERRCODE = '23514';
        END IF;
    END IF;

    INSERT INTO public.expenses (farm_id, category, amount, spent_on, description, supplier_id)
    VALUES (p_farm_id, p_category, v_amount, p_spent_on, v_description, p_supplier_id)
    RETURNING id INTO v_expense_id;
    PERFORM private.finish_operation(p_farm_id, 'expense', p_request_id, 'expense', v_expense_id);
    RETURN v_expense_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.record_expense(uuid,uuid,uuid,text,numeric,date,text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_expense(uuid,uuid,uuid,text,numeric,date,text)
    TO authenticated;

CREATE FUNCTION public.record_payment(
    p_farm_id uuid,
    p_request_id uuid,
    p_sale_id uuid,
    p_purchase_id uuid,
    p_expense_id uuid,
    p_amount numeric,
    p_paid_on date,
    p_method text,
    p_reference text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
VOLATILE
SET search_path = ''
AS $function$
DECLARE
    v_amount numeric(18,0);
    v_target_type text;
    v_target_id uuid;
    v_method text;
    v_reference text;
    v_payload jsonb;
    v_replay uuid;
    v_payment_id uuid;
BEGIN
    IF pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'FarmPro writes require READ COMMITTED isolation' USING ERRCODE = '25001';
    END IF;
    IF NOT private.operation_owner(p_farm_id) THEN
        RAISE EXCEPTION 'farm is not owned by the authenticated user' USING ERRCODE = '42501';
    END IF;
    IF pg_catalog.num_nonnulls(p_sale_id, p_purchase_id, p_expense_id) <> 1 THEN
        RAISE EXCEPTION 'payment must target exactly one sale, purchase, or expense' USING ERRCODE = '22023';
    END IF;
    IF p_amount IS NULL OR p_amount::text IN ('NaN', 'Infinity', '-Infinity') OR p_amount <= 0 THEN
        RAISE EXCEPTION 'payment amount must be positive' USING ERRCODE = '22023';
    END IF;
    v_amount := pg_catalog.round(p_amount, 0)::numeric(18,0);
    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'payment amount must round to at least one whole currency unit' USING ERRCODE = '22023';
    END IF;

    p_paid_on := COALESCE(p_paid_on, CURRENT_DATE);
    v_method := private.canonical_text(p_method, true);
    IF v_method IS NOT NULL AND v_method NOT IN ('cash', 'bank_transfer', 'mobile_money', 'card', 'other') THEN
        RAISE EXCEPTION 'payment method is invalid' USING ERRCODE = '22023';
    END IF;
    v_reference := private.canonical_text(p_reference, true);

    IF p_sale_id IS NOT NULL THEN
        v_target_type := 'sale';
        v_target_id := p_sale_id;
    ELSIF p_purchase_id IS NOT NULL THEN
        v_target_type := 'purchase';
        v_target_id := p_purchase_id;
    ELSE
        v_target_type := 'expense';
        v_target_id := p_expense_id;
    END IF;

    v_payload := pg_catalog.jsonb_build_object(
        'version', 1,
        'operation', 'record_payment',
        'farm_id', pg_catalog.lower(p_farm_id::text),
        'sale_id', CASE WHEN p_sale_id IS NULL THEN NULL ELSE pg_catalog.lower(p_sale_id::text) END,
        'purchase_id', CASE WHEN p_purchase_id IS NULL THEN NULL ELSE pg_catalog.lower(p_purchase_id::text) END,
        'expense_id', CASE WHEN p_expense_id IS NULL THEN NULL ELSE pg_catalog.lower(p_expense_id::text) END,
        'amount', v_amount,
        'paid_on', pg_catalog.to_char(p_paid_on, 'YYYY-MM-DD'),
        'method', v_method,
        'reference', v_reference
    );
    v_replay := private.begin_operation(p_farm_id, 'payment', p_request_id, v_payload);
    IF v_replay IS NOT NULL THEN
        RETURN v_replay;
    END IF;

    -- This helper locks the one document target, then recalculates its total
    -- and all existing payments in a separate fresh READ COMMITTED statement.
    PERFORM private.validate_payment_target(p_farm_id, v_target_type, v_target_id, v_amount);

    INSERT INTO public.payments (
        farm_id, sale_id, purchase_id, expense_id, amount, paid_on, method, reference
    )
    VALUES (
        p_farm_id, p_sale_id, p_purchase_id, p_expense_id,
        v_amount, p_paid_on, v_method, v_reference
    )
    RETURNING id INTO v_payment_id;
    PERFORM private.finish_operation(p_farm_id, 'payment', p_request_id, 'payment', v_payment_id);
    RETURN v_payment_id;
END;
$function$;
REVOKE ALL PRIVILEGES ON FUNCTION public.record_payment(uuid,uuid,uuid,uuid,uuid,numeric,date,text,text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_payment(uuid,uuid,uuid,uuid,uuid,numeric,date,text,text)
    TO authenticated;

CREATE VIEW public.payment_balances WITH (security_invoker=true) AS
WITH document_totals AS (
    SELECT st.farm_id, 'sale'::text AS target_type, st.sale_id AS target_id, st.total_amount
    FROM public.sale_totals st
    UNION ALL
    SELECT p.farm_id, 'purchase'::text, p.id,
           COALESCE(pg_catalog.sum(pg_catalog.round(pl.quantity * pl.unit_cost, 0)), 0)::numeric(18,0)
    FROM public.purchases p
    LEFT JOIN public.purchase_lines pl
      ON pl.farm_id = p.farm_id AND pl.purchase_id = p.id
    GROUP BY p.farm_id, p.id
    UNION ALL
    SELECT e.farm_id, 'expense'::text, e.id, e.amount
    FROM public.expenses e
), payment_totals AS (
    SELECT pay.farm_id, 'sale'::text AS target_type, pay.sale_id AS target_id,
           pg_catalog.sum(pay.amount)::numeric(18,0) AS paid_amount
    FROM public.payments pay WHERE pay.sale_id IS NOT NULL
    GROUP BY pay.farm_id, pay.sale_id
    UNION ALL
    SELECT pay.farm_id, 'purchase'::text, pay.purchase_id,
           pg_catalog.sum(pay.amount)::numeric(18,0)
    FROM public.payments pay WHERE pay.purchase_id IS NOT NULL
    GROUP BY pay.farm_id, pay.purchase_id
    UNION ALL
    SELECT pay.farm_id, 'expense'::text, pay.expense_id,
           pg_catalog.sum(pay.amount)::numeric(18,0)
    FROM public.payments pay WHERE pay.expense_id IS NOT NULL
    GROUP BY pay.farm_id, pay.expense_id
)
SELECT d.farm_id, d.target_type, d.target_id,
       d.total_amount::numeric(18,0) AS total_amount,
       COALESCE(p.paid_amount, 0)::numeric(18,0) AS paid_amount,
       (d.total_amount - COALESCE(p.paid_amount, 0))::numeric(18,0) AS balance_amount
FROM document_totals d
LEFT JOIN payment_totals p
  ON p.farm_id = d.farm_id AND p.target_type = d.target_type AND p.target_id = d.target_id;

CREATE TRIGGER expenses_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.expenses
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER expenses_require_read_committed_truncate
BEFORE TRUNCATE ON public.expenses
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER payments_require_read_committed
BEFORE INSERT OR UPDATE OR DELETE ON public.payments
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();
CREATE TRIGGER payments_require_read_committed_truncate
BEFORE TRUNCATE ON public.payments
FOR EACH STATEMENT EXECUTE FUNCTION private.require_read_committed_write();

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY expenses_select_owner ON public.expenses FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms f
    WHERE f.id = expenses.farm_id AND f.owner_id = (SELECT auth.uid())
));
CREATE POLICY payments_select_owner ON public.payments FOR SELECT TO authenticated
USING (EXISTS (
    SELECT 1 FROM public.farms f
    WHERE f.id = payments.farm_id AND f.owner_id = (SELECT auth.uid())
));

REVOKE ALL PRIVILEGES ON TABLE public.expenses, public.payments, public.payment_balances
    FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.expenses, public.payments, public.payment_balances
    TO authenticated;
