-- Up Migration
-- Publication is editorial approval, not event lifecycle or market publication.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['categories','events'] LOOP
    EXECUTE format('ALTER TABLE raayo.%I
      ADD COLUMN publication_state text NOT NULL DEFAULT ''PRIVATE'' CHECK (publication_state IN (''PRIVATE'',''PUBLISHED'',''WITHDRAWN'')),
      ADD COLUMN publication_version bigint NOT NULL DEFAULT 0 CHECK (publication_version BETWEEN 0 AND 9007199254740991),
      ADD COLUMN publication_reason text,
      ADD COLUMN publication_changed_at timestamptz,
      ADD CONSTRAINT publication_metadata CHECK (
        (publication_state=''PRIVATE'' AND publication_version=0 AND publication_reason IS NULL AND publication_changed_at IS NULL)
        OR (publication_state<>''PRIVATE'' AND publication_version>0 AND publication_reason IS NOT NULL
          AND length(btrim(publication_reason)) BETWEEN 1 AND 1000 AND publication_changed_at IS NOT NULL)),
      ADD CONSTRAINT fixture_stays_private CHECK (provenance<>''development_fixture'' OR publication_state=''PRIVATE'')',t);
  END LOOP;
END $$;

CREATE TABLE raayo.catalog_publication_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_type text NOT NULL CHECK (record_type IN ('category','event')),
  category_id uuid REFERENCES raayo.categories(id),
  event_id uuid REFERENCES raayo.events(id),
  record_id uuid GENERATED ALWAYS AS (coalesce(category_id,event_id)) STORED,
  action text NOT NULL CHECK (action IN ('PUBLISH','WITHDRAW')),
  from_state text NOT NULL, to_state text NOT NULL,
  version bigint NOT NULL CHECK (version BETWEEN 1 AND 9007199254740991),
  actor_id uuid NOT NULL REFERENCES raayo.profiles(id),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL,
  CHECK ((record_type='category' AND category_id IS NOT NULL AND event_id IS NULL)
    OR (record_type='event' AND event_id IS NOT NULL AND category_id IS NULL)),
  CHECK ((action='PUBLISH' AND from_state IN ('PRIVATE','WITHDRAWN') AND to_state='PUBLISHED')
    OR (action='WITHDRAW' AND from_state='PUBLISHED' AND to_state='WITHDRAWN')),
  UNIQUE(record_type,record_id,version)
);
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON raayo.catalog_publication_history
  FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.catalog_publication_history
  FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation();

CREATE FUNCTION raayo.guard_catalog_publication() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE actor uuid;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.publication_state<>'PRIVATE' OR NEW.publication_version<>0
      OR NEW.publication_reason IS NOT NULL OR NEW.publication_changed_at IS NOT NULL THEN
      RAISE EXCEPTION 'New catalog records must be private' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.publication_version IS DISTINCT FROM OLD.publication_version
    OR NEW.publication_changed_at IS DISTINCT FROM OLD.publication_changed_at THEN
    RAISE EXCEPTION 'Publication metadata is server controlled' USING ERRCODE='23514';
  END IF;
  IF NEW.publication_state IS NOT DISTINCT FROM OLD.publication_state THEN
    -- Unchanged state is a no-op; a reason cannot be edited independently.
    IF NEW.publication_reason IS DISTINCT FROM OLD.publication_reason THEN
      RAISE EXCEPTION 'Publication reason requires a transition' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  SELECT id INTO actor FROM raayo.profiles
    WHERE provider='supabase' AND provider_issuer=current_setting('raayo.identity_issuer',true)
      AND provider_user_id::text=current_setting('raayo.identity_subject',true)
      AND account_status='ACTIVE' AND role IN ('MODERATOR','ADMIN') FOR SHARE;
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Publication capability required' USING ERRCODE='42501';
  END IF;
  IF NEW.provenance='development_fixture' OR NOT (
    (OLD.publication_state IN ('PRIVATE','WITHDRAWN') AND NEW.publication_state='PUBLISHED')
    OR (OLD.publication_state='PUBLISHED' AND NEW.publication_state='WITHDRAWN')) THEN
    RAISE EXCEPTION 'Invalid publication transition' USING ERRCODE='23514';
  END IF;
  IF NEW.publication_reason IS NULL OR length(btrim(NEW.publication_reason)) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'Publication reason required' USING ERRCODE='23514';
  END IF;
  NEW.publication_reason:=btrim(NEW.publication_reason);
  NEW.publication_version:=OLD.publication_version+1;
  NEW.publication_changed_at:=clock_timestamp();
  RETURN NEW;
END $$;

-- Narrow trigger-only privilege elevation: the runtime cannot insert audit rows.
-- It does not grant catalog writes or bypass profile authorization for callers.
CREATE FUNCTION raayo.audit_catalog_publication() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE actor uuid;
BEGIN
  IF TG_TABLE_SCHEMA<>'raayo' OR TG_TABLE_NAME NOT IN ('categories','events') OR TG_OP<>'UPDATE' THEN
    RAISE EXCEPTION 'Invalid audit target' USING ERRCODE='42501';
  END IF;
  SELECT id INTO actor FROM raayo.profiles
    WHERE provider='supabase' AND provider_issuer=current_setting('raayo.identity_issuer',true)
      AND provider_user_id::text=current_setting('raayo.identity_subject',true)
      AND account_status='ACTIVE' AND role IN ('MODERATOR','ADMIN') FOR SHARE;
  IF actor IS NULL THEN RAISE EXCEPTION 'Publication capability required' USING ERRCODE='42501'; END IF;
  INSERT INTO raayo.catalog_publication_history
    (record_type,category_id,event_id,action,from_state,to_state,version,actor_id,reason,created_at)
    VALUES (CASE TG_TABLE_NAME WHEN 'categories' THEN 'category' ELSE 'event' END,
      CASE WHEN TG_TABLE_NAME='categories' THEN NEW.id END,
      CASE WHEN TG_TABLE_NAME='events' THEN NEW.id END,
      CASE NEW.publication_state WHEN 'PUBLISHED' THEN 'PUBLISH' ELSE 'WITHDRAW' END,
      OLD.publication_state,NEW.publication_state,NEW.publication_version,actor,NEW.publication_reason,NEW.publication_changed_at);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION raayo.audit_catalog_publication() FROM PUBLIC;

DO $$ DECLARE t text; runtime text:=current_setting('raayo.runtime_role',true); BEGIN
  IF runtime IS NULL OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=runtime)
    OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=runtime AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb))
    OR pg_has_role(runtime,current_user,'MEMBER') THEN
    RAISE EXCEPTION 'Publication migration requires a separate least-privilege runtime role';
  END IF;
  FOREACH t IN ARRAY ARRAY['categories','events'] LOOP
    EXECUTE format('CREATE TRIGGER guard_publication BEFORE INSERT OR UPDATE ON raayo.%I FOR EACH ROW EXECUTE FUNCTION raayo.guard_catalog_publication()',t);
    EXECUTE format('CREATE TRIGGER audit_publication AFTER UPDATE ON raayo.%I FOR EACH ROW WHEN (OLD.publication_state IS DISTINCT FROM NEW.publication_state) EXECUTE FUNCTION raayo.audit_catalog_publication()',t);
    EXECUTE format('ALTER TABLE raayo.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY reviewer_read ON raayo.%I FOR SELECT USING (EXISTS (
      SELECT 1 FROM raayo.profiles p WHERE p.provider=''supabase''
        AND p.provider_issuer=current_setting(''raayo.identity_issuer'',true)
        AND p.provider_user_id::text=current_setting(''raayo.identity_subject'',true)
        AND p.account_status=''ACTIVE'' AND p.role IN (''MODERATOR'',''ADMIN'')))',t);
    EXECUTE format('CREATE POLICY reviewer_publish ON raayo.%I FOR UPDATE USING (EXISTS (
      SELECT 1 FROM raayo.profiles p WHERE p.provider=''supabase''
        AND p.provider_issuer=current_setting(''raayo.identity_issuer'',true)
        AND p.provider_user_id::text=current_setting(''raayo.identity_subject'',true)
        AND p.account_status=''ACTIVE'' AND p.role IN (''MODERATOR'',''ADMIN''))) WITH CHECK (EXISTS (
      SELECT 1 FROM raayo.profiles p WHERE p.provider=''supabase''
        AND p.provider_issuer=current_setting(''raayo.identity_issuer'',true)
        AND p.provider_user_id::text=current_setting(''raayo.identity_subject'',true)
        AND p.account_status=''ACTIVE'' AND p.role IN (''MODERATOR'',''ADMIN'')))',t);
    EXECUTE format('GRANT SELECT (id,publication_state,publication_version) ON raayo.%I TO %I',t,runtime);
    EXECUTE format('GRANT UPDATE (publication_state,publication_reason) ON raayo.%I TO %I',t,runtime);
  END LOOP;
  EXECUTE format('REVOKE ALL ON FUNCTION raayo.audit_catalog_publication() FROM %I',runtime);
END $$;

-- Down Migration
DO $$ BEGIN RAISE EXCEPTION 'Publication rollback requires a reviewed forward migration'; END $$;
