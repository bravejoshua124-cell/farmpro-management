BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = extensions, public;

SELECT plan(28);

INSERT INTO auth.users (
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data
)
VALUES
    (
        '10000000-0000-4000-8000-000000000001',
        'authenticated',
        'authenticated',
        'medicine-test-a@localhost.invalid',
        '',
        pg_catalog.now(),
        '{}'::jsonb,
        '{}'::jsonb
    ),
    (
        '10000000-0000-4000-8000-000000000002',
        'authenticated',
        'authenticated',
        'medicine-test-b@localhost.invalid',
        '',
        pg_catalog.now(),
        '{}'::jsonb,
        '{}'::jsonb
    );

SELECT pg_catalog.set_config(
    'request.jwt.claim.sub',
    '10000000-0000-4000-8000-000000000001',
    true
);
SELECT pg_catalog.set_config(
    'request.jwt.claims',
    '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',
    true
);

INSERT INTO public.farms (id, owner_id, name, currency_code, timezone)
VALUES (
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'Medicine Test Farm A',
    'USD',
    'UTC'
);

SELECT pg_catalog.set_config(
    'request.jwt.claim.sub',
    '10000000-0000-4000-8000-000000000002',
    true
);
SELECT pg_catalog.set_config(
    'request.jwt.claims',
    '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}',
    true
);

INSERT INTO public.farms (id, owner_id, name, currency_code, timezone)
VALUES (
    '20000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000002',
    'Medicine Test Farm B',
    'USD',
    'UTC'
);

INSERT INTO public.animals (id, farm_id, species, sex, acquired_on)
VALUES
    (
        '40000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        'goat',
        'female',
        CURRENT_DATE
    ),
    (
        '40000000-0000-4000-8000-000000000002',
        '20000000-0000-4000-8000-000000000001',
        'goat',
        'female',
        CURRENT_DATE
    ),
    (
        '40000000-0000-4000-8000-000000000003',
        '20000000-0000-4000-8000-000000000002',
        'goat',
        'female',
        CURRENT_DATE
    );

INSERT INTO public.inventory_items (id, farm_id, name, category, unit)
VALUES
    (
        '30000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        'Medicine A',
        'medicine',
        'ml'
    ),
    (
        '30000000-0000-4000-8000-000000000002',
        '20000000-0000-4000-8000-000000000001',
        'Medicine A Alternate',
        'medicine',
        'ml'
    ),
    (
        '30000000-0000-4000-8000-000000000003',
        '20000000-0000-4000-8000-000000000001',
        'Feed A',
        'feed',
        'kg'
    ),
    (
        '30000000-0000-4000-8000-000000000004',
        '20000000-0000-4000-8000-000000000002',
        'Medicine B',
        'medicine',
        'ml'
    );

INSERT INTO public.purchases (id, farm_id, purchased_on)
VALUES
    (
        '50000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        CURRENT_DATE
    ),
    (
        '50000000-0000-4000-8000-000000000002',
        '20000000-0000-4000-8000-000000000002',
        CURRENT_DATE
    );

INSERT INTO public.purchase_lines (
    id,
    farm_id,
    purchase_id,
    item_id,
    quantity,
    unit_cost
)
VALUES
    (
        '60000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        '50000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',
        10,
        0
    ),
    (
        '60000000-0000-4000-8000-000000000002',
        '20000000-0000-4000-8000-000000000001',
        '50000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000002',
        10,
        0
    ),
    (
        '60000000-0000-4000-8000-000000000003',
        '20000000-0000-4000-8000-000000000001',
        '50000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000003',
        10,
        0
    ),
    (
        '60000000-0000-4000-8000-000000000004',
        '20000000-0000-4000-8000-000000000002',
        '50000000-0000-4000-8000-000000000002',
        '30000000-0000-4000-8000-000000000004',
        10,
        0
    );

SELECT pg_catalog.set_config(
    'request.jwt.claim.sub',
    '10000000-0000-4000-8000-000000000001',
    true
);
SELECT pg_catalog.set_config(
    'request.jwt.claims',
    '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',
    true
);
SET LOCAL ROLE authenticated;

SELECT ok(
    pg_catalog.has_function_privilege(
        'authenticated',
        'public.record_inventory_consumption(uuid,uuid,uuid,numeric,date,uuid,uuid,text)',
        'EXECUTE'
    )
    AND NOT pg_catalog.has_function_privilege(
        'anon',
        'public.record_inventory_consumption(uuid,uuid,uuid,numeric,date,uuid,uuid,text)',
        'EXECUTE'
    ),
    'only authenticated users can execute the generic consumption RPC'
);

SELECT ok(
    NOT pg_catalog.has_table_privilege(
        'authenticated',
        'public.inventory_consumptions',
        'INSERT'
    )
    AND NOT pg_catalog.has_table_privilege(
        'authenticated',
        'public.inventory_consumptions',
        'UPDATE'
    )
    AND NOT pg_catalog.has_table_privilege(
        'authenticated',
        'public.inventory_consumptions',
        'DELETE'
    ),
    'clients cannot write directly to immutable consumption history'
);

SELECT throws_ok(
    $$SELECT public.record_inventory_consumption(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',
        1,
        CURRENT_DATE,
        '40000000-0000-4000-8000-000000000001',
        NULL,
        'Generic medicine use'
    )$$,
    '23514',
    'medicine consumption requires a linked treatment or vaccination record',
    'generic consumption RPC rejects medicine'
);

SELECT lives_ok(
    $$SELECT public.record_inventory_consumption(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000003',
        '30000000-0000-4000-8000-000000000003',
        1,
        CURRENT_DATE,
        '40000000-0000-4000-8000-000000000001',
        NULL,
        'Feed use'
    )$$,
    'ordinary non-medicine consumption still succeeds'
);

SELECT is(
    public.record_inventory_consumption(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000003',
        '30000000-0000-4000-8000-000000000003',
        1,
        CURRENT_DATE,
        NULL,
        NULL,
        'Feed use'
    ),
    (
        SELECT c.id
        FROM public.inventory_consumptions AS c
        WHERE c.farm_id = '20000000-0000-4000-8000-000000000001'
          AND c.item_id = '30000000-0000-4000-8000-000000000003'
    ),
    'ordinary consumption retry returns the original movement'
);

SELECT is(
    (
        SELECT pg_catalog.count(*)
        FROM public.inventory_consumptions AS c
        WHERE c.farm_id = '20000000-0000-4000-8000-000000000001'
          AND c.item_id = '30000000-0000-4000-8000-000000000003'
    ),
    1::bigint,
    'ordinary consumption retry does not deduct stock twice'
);

SELECT throws_ok(
    $$SELECT public.record_inventory_consumption(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000004',
        '30000000-0000-4000-8000-000000000003',
        10,
        CURRENT_DATE,
        NULL,
        NULL,
        'Overdraw attempt'
    )$$,
    '23514',
    'insufficient stock',
    'generic consumption cannot make stock negative'
);

SELECT lives_ok(
    $$SELECT public.record_health_event(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000005',
        '40000000-0000-4000-8000-000000000001',
        NULL,
        'treatment',
        CURRENT_DATE,
        'Medicine security test treatment',
        '30000000-0000-4000-8000-000000000001',
        2,
        NULL
    )$$,
    'treatment workflow records its linked medicine consumption'
);

SELECT is(
    public.record_health_event(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000005',
        '40000000-0000-4000-8000-000000000001',
        NULL,
        'treatment',
        CURRENT_DATE,
        'Medicine security test treatment',
        '30000000-0000-4000-8000-000000000001',
        2,
        NULL
    ),
    (
        SELECT h.id
        FROM public.health_records AS h
        WHERE h.request_id = '70000000-0000-4000-8000-000000000005'
    ),
    'treatment retry returns the original health record'
);

SELECT ok(
    EXISTS (
        SELECT 1
        FROM public.inventory_consumptions AS c
        JOIN public.health_records AS h
          ON h.farm_id = c.farm_id
         AND h.id = c.health_record_id
        WHERE h.request_id = '70000000-0000-4000-8000-000000000005'
          AND h.event_type = 'treatment'
          AND h.medicine_item_id = c.item_id
          AND h.recorded_on = c.consumed_on
          AND h.animal_id = c.animal_id
          AND h.batch_id IS NOT DISTINCT FROM c.batch_id
          AND c.item_id = '30000000-0000-4000-8000-000000000001'
          AND c.quantity = 2
    ),
    'linked consumption matches its health record, item, date, source and quantity'
);

SELECT is(
    (
        SELECT pg_catalog.count(*)
        FROM public.inventory_consumptions AS c
        JOIN public.health_records AS h
          ON h.farm_id = c.farm_id
         AND h.id = c.health_record_id
        WHERE h.request_id = '70000000-0000-4000-8000-000000000005'
    ),
    1::bigint,
    'retries preserve one inventory consumption per health record'
);

SELECT throws_ok(
    $$SELECT public.record_health_event(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000006',
        '40000000-0000-4000-8000-000000000001',
        NULL,
        'treatment',
        CURRENT_DATE,
        'Overdraw medicine test',
        '30000000-0000-4000-8000-000000000001',
        9,
        NULL
    )$$,
    '23514',
    'insufficient medicine stock',
    'treatment workflow cannot make medicine stock negative'
);

SELECT is(
    (
        SELECT pg_catalog.count(*)
        FROM public.health_records AS h
        WHERE h.request_id = '70000000-0000-4000-8000-000000000006'
    ),
    0::bigint,
    'failed treatment submission leaves no partial health record'
);

SELECT is(
    (
        SELECT pg_catalog.count(*)
        FROM public.inventory_consumptions AS c
        WHERE c.item_id = '30000000-0000-4000-8000-000000000001'
    ),
    1::bigint,
    'failed or retried requests do not create duplicate medicine deductions'
);

SELECT throws_ok(
    $$SELECT public.record_inventory_consumption(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000007',
        '30000000-0000-4000-8000-000000000004',
        1,
        CURRENT_DATE,
        NULL,
        NULL,
        'Cross-farm item'
    )$$,
    '23503',
    'item not found in farm',
    'generic consumption rejects an item from another farm'
);

SELECT throws_ok(
    $$SELECT public.record_health_event(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000008',
        '40000000-0000-4000-8000-000000000001',
        NULL,
        'treatment',
        CURRENT_DATE,
        'Cross-farm medicine test',
        '30000000-0000-4000-8000-000000000004',
        1,
        NULL
    )$$,
    '23503',
    'medicine item not found in farm',
    'treatment workflow rejects medicine from another farm'
);

RESET ROLE;

SELECT throws_ok(
    $$INSERT INTO public.inventory_consumptions (
        id, farm_id, item_id, quantity, consumed_on
    )
    VALUES (
        '80000000-0000-4000-8000-000000000000',
        '20000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',
        1,
        CURRENT_DATE
    )$$,
    '23514',
    'medicine consumption requires a linked treatment or vaccination record',
    'the inventory trigger rejects direct unlinked medicine writes'
);

SELECT throws_ok(
    $$INSERT INTO public.inventory_consumptions (
        id, farm_id, item_id, quantity, consumed_on, health_record_id, animal_id
    )
    SELECT
        '80000000-0000-4000-8000-000000000001',
        h.farm_id,
        '30000000-0000-4000-8000-000000000002',
        1,
        h.recorded_on,
        h.id,
        h.animal_id
    FROM public.health_records AS h
    WHERE h.request_id = '70000000-0000-4000-8000-000000000005'$$,
    '23514',
    'linked consumption must match its treatment or vaccination',
    'database rejects a health record linked to the wrong medicine item'
);

SELECT throws_ok(
    $$INSERT INTO public.inventory_consumptions (
        id, farm_id, item_id, quantity, consumed_on, health_record_id, animal_id
    )
    SELECT
        '80000000-0000-4000-8000-000000000002',
        h.farm_id,
        h.medicine_item_id,
        1,
        h.recorded_on + 1,
        h.id,
        h.animal_id
    FROM public.health_records AS h
    WHERE h.request_id = '70000000-0000-4000-8000-000000000005'$$,
    '23514',
    'linked consumption must match its treatment or vaccination',
    'database rejects a linked consumption with a mismatched date'
);

SELECT throws_ok(
    $$INSERT INTO public.inventory_consumptions (
        id, farm_id, item_id, quantity, consumed_on, health_record_id, animal_id
    )
    SELECT
        '80000000-0000-4000-8000-000000000003',
        h.farm_id,
        h.medicine_item_id,
        1,
        h.recorded_on,
        h.id,
        '40000000-0000-4000-8000-000000000002'
    FROM public.health_records AS h
    WHERE h.request_id = '70000000-0000-4000-8000-000000000005'$$,
    '23514',
    'linked consumption must match its treatment or vaccination',
    'database rejects a linked consumption with a mismatched animal'
);

SELECT throws_ok(
    $$INSERT INTO public.inventory_consumptions (
        id, farm_id, item_id, quantity, consumed_on, health_record_id, animal_id
    )
    SELECT
        '80000000-0000-4000-8000-000000000004',
        '20000000-0000-4000-8000-000000000002',
        '30000000-0000-4000-8000-000000000004',
        1,
        h.recorded_on,
        h.id,
        '40000000-0000-4000-8000-000000000003'
    FROM public.health_records AS h
    WHERE h.request_id = '70000000-0000-4000-8000-000000000005'$$,
    '23514',
    'linked consumption must match its treatment or vaccination',
    'database rejects a health record from another farm'
);

SELECT is(
    (
        SELECT b.quantity_on_hand
        FROM public.inventory_balances AS b
        WHERE b.farm_id = '20000000-0000-4000-8000-000000000001'
          AND b.item_id = '30000000-0000-4000-8000-000000000003'
    ),
    9::numeric,
    'ordinary consumption leaves the authoritative stock balance correct'
);

SELECT is(
    (
        SELECT b.quantity_on_hand
        FROM public.inventory_balances AS b
        WHERE b.farm_id = '20000000-0000-4000-8000-000000000001'
          AND b.item_id = '30000000-0000-4000-8000-000000000001'
    ),
    8::numeric,
    'treatment workflow deducts medicine exactly once'
);

SELECT is(
    (
        SELECT pg_catalog.count(*)
        FROM public.inventory_balances AS b
        WHERE b.quantity_on_hand < 0
    ),
    0::bigint,
    'no inventory balance becomes negative'
);

SET LOCAL ROLE authenticated;

SELECT lives_ok(
    $$SELECT public.record_inventory_adjustment(
        '20000000-0000-4000-8000-000000000001',
        '70000000-0000-4000-8000-000000000009',
        '30000000-0000-4000-8000-000000000003',
        1,
        CURRENT_DATE,
        'Inventory trigger field isolation test',
        NULL
    )$$,
    'inventory adjustment does not evaluate fields from other movement tables'
);

SELECT ok(
    NOT pg_catalog.has_function_privilege(
        'authenticated',
        'private.ensure_operation_request_complete()',
        'EXECUTE'
    ),
    'authenticated cannot execute the private constraint trigger function directly'
);

SELECT lives_ok(
    $$SET CONSTRAINTS operation_requests_require_result IMMEDIATE$$,
    'deferred operation check can read its private row as authenticated'
);

RESET ROLE;

SELECT is(
    (
        SELECT b.quantity_on_hand
        FROM public.inventory_balances AS b
        WHERE b.farm_id = '20000000-0000-4000-8000-000000000001'
          AND b.item_id = '30000000-0000-4000-8000-000000000003'
    ),
    10::numeric,
    'inventory adjustment updates the authoritative stock balance'
);

SELECT * FROM finish();
ROLLBACK;
