-- Up Migration
CREATE TABLE raayo.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'supabase' CHECK (provider = 'supabase'),
  provider_issuer text NOT NULL CHECK (provider_issuer ~ '^https?://[^[:space:]]+/auth/v1$'),
  provider_user_id uuid NOT NULL,
  display_name text CHECK (display_name IS NULL OR length(btrim(display_name)) BETWEEN 1 AND 80),
  bio text CHECK (bio IS NULL OR length(bio) <= 500),
  role text NOT NULL DEFAULT 'USER' CHECK (role IN ('USER','MODERATOR','ADMIN')),
  account_status text NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('ACTIVE','DISABLED','DELETED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_issuer, provider_user_id)
);

CREATE FUNCTION raayo.guard_profile() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Profiles retain identity tombstones; use account status' USING ERRCODE='23514'; END IF;
  IF ROW(NEW.id,NEW.provider,NEW.provider_issuer,NEW.provider_user_id,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.provider,OLD.provider_issuer,OLD.provider_user_id,OLD.created_at) THEN
    RAISE EXCEPTION 'Profile identity is immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.account_status='DELETED' AND NEW.account_status<>'DELETED' THEN
    RAISE EXCEPTION 'Deleted identities cannot be reactivated' USING ERRCODE='23514';
  END IF;
  NEW.updated_at:=clock_timestamp(); RETURN NEW;
END $$;
CREATE TRIGGER guard_profile BEFORE UPDATE OR DELETE ON raayo.profiles FOR EACH ROW EXECUTE FUNCTION raayo.guard_profile();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.profiles FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation();

-- These references intentionally target application identities, not auth.users.
-- Existing non-null orphan UUIDs fail migration rather than being erased.
ALTER TABLE raayo.markets ADD CONSTRAINT markets_creator_fk FOREIGN KEY(creator_id) REFERENCES raayo.profiles(id);
ALTER TABLE raayo.markets ADD CONSTRAINT markets_actor_fk FOREIGN KEY(change_actor_id) REFERENCES raayo.profiles(id);
ALTER TABLE raayo.market_rule_versions ADD CONSTRAINT rules_creator_fk FOREIGN KEY(created_by) REFERENCES raayo.profiles(id);
ALTER TABLE raayo.market_status_history ADD CONSTRAINT history_actor_fk FOREIGN KEY(actor_id) REFERENCES raayo.profiles(id);

ALTER TABLE raayo.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY profile_read ON raayo.profiles FOR SELECT USING (
  provider_issuer = current_setting('raayo.identity_issuer',true)
  AND provider_user_id::text = current_setting('raayo.identity_subject',true)
);
CREATE POLICY profile_create ON raayo.profiles FOR INSERT WITH CHECK (
  provider_issuer = current_setting('raayo.identity_issuer',true)
  AND provider_user_id::text = current_setting('raayo.identity_subject',true)
  AND role='USER' AND account_status='ACTIVE'
);
CREATE POLICY profile_edit ON raayo.profiles FOR UPDATE USING (
  provider_issuer = current_setting('raayo.identity_issuer',true)
  AND provider_user_id::text = current_setting('raayo.identity_subject',true)
  AND account_status='ACTIVE'
) WITH CHECK (
  provider_issuer = current_setting('raayo.identity_issuer',true)
  AND provider_user_id::text = current_setting('raayo.identity_subject',true)
  AND account_status='ACTIVE'
);

-- The runner provides the existing runtime role; no global roles are created.
DO $$ DECLARE runtime text := current_setting('raayo.runtime_role',true); BEGIN
  IF runtime IS NULL OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=runtime)
    OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=runtime AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb))
    OR pg_has_role(runtime,current_user,'MEMBER') THEN
    RAISE EXCEPTION 'Identity migration requires a separate least-privilege runtime role';
  END IF;
  EXECUTE format('GRANT USAGE ON SCHEMA raayo TO %I',runtime);
  EXECUTE format('GRANT SELECT ON raayo.profiles TO %I',runtime);
  EXECUTE format('GRANT INSERT (provider_issuer,provider_user_id) ON raayo.profiles TO %I',runtime);
  EXECUTE format('GRANT UPDATE (display_name,bio) ON raayo.profiles TO %I',runtime);
END $$;

-- Down Migration
DO $$ BEGIN RAISE EXCEPTION 'Identity rollback requires a reviewed forward migration'; END $$;
