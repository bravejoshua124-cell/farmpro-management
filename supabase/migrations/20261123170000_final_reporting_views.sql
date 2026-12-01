-- FarmPro V1 final reporting views.
-- Requires groups 1 through 8, including sale_lines and record_poultry_event.
-- This migration adds only the approved views not already created earlier.

DO $migration_role_guard$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION
            'FarmPro final reporting views migration requires current_user = postgres; current_user is %',
            current_user USING ERRCODE = '42501';
    END IF;
END;
$migration_role_guard$;

CREATE VIEW public.poultry_batch_balances WITH (security_invoker = true) AS
WITH event_totals AS (
    SELECT e.farm_id, e.batch_id,
           pg_catalog.sum(e.quantity_change::numeric) AS event_delta
    FROM public.poultry_batch_events AS e
    GROUP BY e.farm_id, e.batch_id
), sale_totals AS (
    SELECT s.farm_id, s.batch_id,
           pg_catalog.sum(s.quantity) AS sold_count
    FROM public.sale_lines AS s
    WHERE s.batch_id IS NOT NULL
    GROUP BY s.farm_id, s.batch_id
)
SELECT b.farm_id,
       b.id AS batch_id,
       (b.initial_count::numeric
        + COALESCE(e.event_delta, 0)
        - COALESCE(s.sold_count, 0)) AS current_count
FROM public.poultry_batches AS b
LEFT JOIN event_totals AS e
  ON e.farm_id = b.farm_id AND e.batch_id = b.id
LEFT JOIN sale_totals AS s
  ON s.farm_id = b.farm_id AND s.batch_id = b.id;

CREATE VIEW public.animal_status WITH (security_invoker = true) AS
SELECT a.farm_id,
       a.id AS animal_id,
       CASE
           WHEN EXISTS (
               SELECT 1
               FROM public.health_records AS h
               WHERE h.farm_id = a.farm_id
                 AND h.animal_id = a.id
                 AND h.event_type = 'death'
           ) THEN 'dead'::text
           WHEN EXISTS (
               SELECT 1
               FROM public.sale_lines AS s
               WHERE s.farm_id = a.farm_id
                 AND s.animal_id = a.id
           ) THEN 'sold'::text
           ELSE 'active'::text
       END AS status
FROM public.animals AS a;

CREATE VIEW public.purchase_totals WITH (security_invoker = true) AS
SELECT pl.farm_id,
       pl.purchase_id,
       pg_catalog.sum(pg_catalog.round(pl.quantity * pl.unit_cost, 0))::numeric(18,0)
           AS total_amount
FROM public.purchase_lines AS pl
GROUP BY pl.farm_id, pl.purchase_id;

REVOKE ALL PRIVILEGES ON TABLE
    public.poultry_batch_balances,
    public.animal_status,
    public.purchase_totals
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE
    public.poultry_batch_balances,
    public.animal_status,
    public.purchase_totals
TO authenticated;
