-- FarmPro V1 supports one farm per authenticated account.
-- Keep this as a forward migration because deployment status for the
-- foundation migration has not been verified outside the local workspace.

DO $migration$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.farms
        GROUP BY owner_id
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Cannot enforce one farm per account: duplicate farm owners exist. Reconcile duplicate farms and their farm-scoped records before retrying.'
            USING ERRCODE = '23505';
    END IF;
END;
$migration$;

ALTER TABLE public.farms
    ADD CONSTRAINT farms_owner_id_unique UNIQUE (owner_id);

DROP INDEX IF EXISTS public.farms_owner_id_idx;
