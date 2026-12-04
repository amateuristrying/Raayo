-- Up Migration
-- Phase 1 establishes namespaces only; no product/domain tables are created.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA raayo FROM PUBLIC;
REVOKE ALL ON SCHEMA raayo_migrations FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA raayo_migrations FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA raayo REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA raayo REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA raayo REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Down Migration
-- Intentionally non-destructive. Namespace removal requires explicit review.
SELECT 1;
