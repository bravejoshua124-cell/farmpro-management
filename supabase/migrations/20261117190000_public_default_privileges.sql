-- FarmPro V1 public-schema default privilege hardening.
-- Run after 20261112194728_identity_and_farm_foundation.sql and before
-- migrations that add further FarmPro application objects.

DO $migration_role_guard$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION
            'FarmPro default-privilege migration requires current_user = postgres; current_user is %',
            current_user
            USING ERRCODE = '42501';
    END IF;
END;
$migration_role_guard$;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL PRIVILEGES ON TABLES
    FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL PRIVILEGES ON SEQUENCES
    FROM PUBLIC, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    REVOKE ALL PRIVILEGES ON FUNCTIONS
    FROM anon, authenticated, service_role;
