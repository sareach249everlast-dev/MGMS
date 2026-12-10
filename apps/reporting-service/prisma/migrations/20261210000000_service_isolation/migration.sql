BEGIN;
DO $$
BEGIN
  IF current_database() <> 'wgms_reporting_db' OR current_user <> 'reporting_migrator' THEN
    RAISE EXCEPTION 'Unexpected migration database or identity';
  END IF;
END $$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO reporting_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO reporting_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO reporting_app;
COMMIT;
