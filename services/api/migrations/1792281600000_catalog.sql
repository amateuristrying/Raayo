-- Up Migration
CREATE TABLE raayo.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (btrim(name) <> ''),
  provenance text NOT NULL DEFAULT 'production' CHECK (provenance IN ('production','development_fixture')),
  fixture_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((provenance = 'development_fixture') = (fixture_key IS NOT NULL))
);
CREATE TABLE raayo.entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (btrim(name) <> ''),
  entity_type text NOT NULL CHECK (entity_type IN ('person','team','company','organization','product','competition','indicator','other')),
  provenance text NOT NULL DEFAULT 'production' CHECK (provenance IN ('production','development_fixture')),
  fixture_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((provenance = 'development_fixture') = (fixture_key IS NOT NULL))
);
CREATE TABLE raayo.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text NOT NULL CHECK (btrim(title) <> ''),
  status text NOT NULL DEFAULT 'unknown' CHECK (status IN ('unknown','scheduled','ongoing','completed','postponed','cancelled')),
  scheduled_date date,
  starts_at timestamptz, ends_at timestamptz,
  timezone text,
  status_note text,
  provenance text NOT NULL DEFAULT 'production' CHECK (provenance IN ('production','development_fixture')),
  fixture_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR (starts_at IS NOT NULL AND ends_at >= starts_at)),
  CHECK ((starts_at IS NULL AND ends_at IS NULL) OR timezone IS NOT NULL),
  CHECK (status NOT IN ('postponed','cancelled') OR length(btrim(status_note)) > 0 AND status_note IS NOT NULL),
  CHECK ((provenance = 'development_fixture') = (fixture_key IS NOT NULL))
);
CREATE INDEX events_schedule_idx ON raayo.events(status, starts_at, id);
CREATE TABLE raayo.event_entities (
  event_id uuid NOT NULL REFERENCES raayo.events(id), entity_id uuid NOT NULL REFERENCES raayo.entities(id),
  relationship text NOT NULL CHECK (btrim(relationship) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(event_id, entity_id)
);
CREATE INDEX event_entities_reverse_idx ON raayo.event_entities(entity_id, event_id);
CREATE TABLE raayo.category_events (
  category_id uuid NOT NULL REFERENCES raayo.categories(id), event_id uuid NOT NULL REFERENCES raayo.events(id),
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(category_id, event_id)
);
CREATE INDEX category_events_reverse_idx ON raayo.category_events(event_id, category_id);
CREATE TABLE raayo.category_entities (
  category_id uuid NOT NULL REFERENCES raayo.categories(id), entity_id uuid NOT NULL REFERENCES raayo.entities(id),
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(category_id, entity_id)
);
CREATE INDEX category_entities_reverse_idx ON raayo.category_entities(entity_id, category_id);
CREATE TABLE raayo.markets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  event_id uuid NOT NULL REFERENCES raayo.events(id),
  question text NOT NULL CHECK (btrim(question) <> ''),
  market_type text NOT NULL CHECK (market_type IN ('binary','multi_outcome')),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_REVIEW','LIVE','LOCKED','RESOLVING','RESOLVED','ARCHIVED','CANCELLED')),
  creator_id uuid,
  opens_at timestamptz, locks_at timestamptz, resolution_deadline timestamptz,
  active_rule_version integer CHECK (active_rule_version > 0),
  published_at timestamptz,
  change_reason text NOT NULL DEFAULT 'Created' CHECK (btrim(change_reason) <> ''),
  change_actor_id uuid,
  provenance text NOT NULL DEFAULT 'production' CHECK (provenance IN ('production','development_fixture')),
  fixture_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (locks_at IS NULL OR opens_at IS NULL OR locks_at > opens_at),
  CHECK (resolution_deadline IS NULL OR locks_at IS NULL OR resolution_deadline >= locks_at),
  CHECK ((provenance = 'development_fixture') = (fixture_key IS NOT NULL))
);
CREATE INDEX markets_event_idx ON raayo.markets(event_id, id);
CREATE INDEX markets_lifecycle_idx ON raayo.markets(status, locks_at, id);
CREATE INDEX markets_creator_idx ON raayo.markets(creator_id, id) WHERE creator_id IS NOT NULL;
CREATE TABLE raayo.market_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), market_id uuid NOT NULL REFERENCES raayo.markets(id),
  identifier text NOT NULL CHECK (identifier ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  label text NOT NULL CHECK (btrim(label) <> ''), position integer NOT NULL CHECK (position >= 0 AND position < 100),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(market_id, identifier), UNIQUE(market_id, position), UNIQUE(market_id, id)
);
CREATE TABLE raayo.market_rule_versions (
  market_id uuid NOT NULL REFERENCES raayo.markets(id), version integer NOT NULL CHECK(version > 0),
  criteria text NOT NULL CHECK(btrim(criteria) <> ''),
  resolution_deadline timestamptz NOT NULL, timezone text NOT NULL,
  ambiguity_policy text NOT NULL CHECK(btrim(ambiguity_policy) <> ''),
  cancellation_policy text NOT NULL CHECK(btrim(cancellation_policy) <> ''),
  postponement_policy text NOT NULL CHECK(btrim(postponement_policy) <> ''),
  void_refund_policy text NOT NULL CHECK(btrim(void_refund_policy) <> ''),
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(market_id, version)
);
CREATE TABLE raayo.market_rule_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), market_id uuid NOT NULL, rule_version integer NOT NULL,
  authority text NOT NULL CHECK(btrim(authority) <> ''),
  source_url text NOT NULL CHECK(source_url ~ '^https://[^[:space:]/]+(/[^[:space:]]*)?$'),
  is_primary boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(market_id, rule_version) REFERENCES raayo.market_rule_versions(market_id, version),
  UNIQUE(market_id, rule_version, source_url)
);
ALTER TABLE raayo.markets ADD CONSTRAINT markets_active_rule_fk
  FOREIGN KEY(id, active_rule_version) REFERENCES raayo.market_rule_versions(market_id, version)
  DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE raayo.market_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  market_id uuid NOT NULL REFERENCES raayo.markets(id), from_status text, to_status text NOT NULL,
  rule_version integer, actor_id uuid, reason text NOT NULL CHECK(btrim(reason) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(market_id, rule_version) REFERENCES raayo.market_rule_versions(market_id, version)
);
CREATE INDEX market_history_idx ON raayo.market_status_history(market_id, sequence);

CREATE FUNCTION raayo.touch_catalog() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, raayo AS $$
BEGIN
  IF NEW.id <> OLD.id OR NEW.created_at <> OLD.created_at
    OR (to_jsonb(NEW)->'slug') IS DISTINCT FROM (to_jsonb(OLD)->'slug')
    OR (to_jsonb(NEW)->'provenance') IS DISTINCT FROM (to_jsonb(OLD)->'provenance')
    OR (to_jsonb(NEW)->'fixture_key') IS DISTINCT FROM (to_jsonb(OLD)->'fixture_key') THEN
    RAISE EXCEPTION 'Identity and creation time are immutable' USING ERRCODE='23514';
  END IF;
  NEW.updated_at := clock_timestamp(); RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['categories','entities','events','markets','market_outcomes'] LOOP
    EXECUTE format('CREATE TRIGGER touch_row BEFORE UPDATE ON raayo.%I FOR EACH ROW EXECUTE FUNCTION raayo.touch_catalog()', t);
  END LOOP;
END $$;
CREATE FUNCTION raayo.validate_timezone() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
BEGIN
  IF NEW.timezone IS NOT NULL AND NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=NEW.timezone) THEN
    RAISE EXCEPTION 'Unknown timezone' USING ERRCODE='23514';
  END IF; RETURN NEW;
END $$;
CREATE TRIGGER event_timezone BEFORE INSERT OR UPDATE ON raayo.events FOR EACH ROW EXECUTE FUNCTION raayo.validate_timezone();
CREATE TRIGGER rule_timezone BEFORE INSERT ON raayo.market_rule_versions FOR EACH ROW EXECUTE FUNCTION raayo.validate_timezone();

CREATE FUNCTION raayo.assert_market(target uuid, complete boolean) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
DECLARE m raayo.markets; n integer; binary_ok boolean;
BEGIN
  SELECT * INTO m FROM raayo.markets WHERE id=target FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT count(*), bool_and(identifier IN ('yes','no')) INTO n,binary_ok FROM raayo.market_outcomes WHERE market_id=target;
  IF n < 2 OR n > 100 OR (m.market_type='binary' AND (n<>2 OR NOT binary_ok)) THEN
    RAISE EXCEPTION 'Market requires valid explicit outcomes' USING ERRCODE='23514';
  END IF;
  IF complete AND (m.opens_at IS NULL OR m.locks_at IS NULL OR m.resolution_deadline IS NULL OR m.active_rule_version IS NULL
    OR NOT EXISTS(SELECT 1 FROM raayo.market_rule_versions r WHERE r.market_id=target AND r.version=m.active_rule_version AND r.resolution_deadline=m.resolution_deadline)
    OR NOT EXISTS(SELECT 1 FROM raayo.market_rule_sources s WHERE s.market_id=target AND s.rule_version=m.active_rule_version AND s.is_primary)) THEN
    RAISE EXCEPTION 'Review requires dates, active rules and authoritative source references' USING ERRCODE='23514';
  END IF;
END $$;
CREATE FUNCTION raayo.check_market_deferred() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
DECLARE target uuid; state text;
BEGIN
  IF TG_TABLE_NAME='markets' THEN target:=NEW.id;
  ELSE target:=COALESCE(NEW.market_id, OLD.market_id); END IF;
  SELECT status INTO state FROM raayo.markets WHERE id=target;
  PERFORM raayo.assert_market(target, state NOT IN ('DRAFT','CANCELLED'));
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER market_integrity AFTER INSERT OR UPDATE ON raayo.markets DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION raayo.check_market_deferred();
CREATE CONSTRAINT TRIGGER outcome_integrity AFTER INSERT OR UPDATE OR DELETE ON raayo.market_outcomes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION raayo.check_market_deferred();
CREATE CONSTRAINT TRIGGER source_integrity AFTER INSERT OR UPDATE OR DELETE ON raayo.market_rule_sources DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION raayo.check_market_deferred();

CREATE FUNCTION raayo.guard_child_definition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
DECLARE m raayo.markets; target uuid;
BEGIN
  target:=COALESCE(NEW.market_id,OLD.market_id);
  SELECT * INTO m FROM raayo.markets WHERE id=target FOR UPDATE;
  IF TG_OP='UPDATE' AND NEW.market_id <> OLD.market_id THEN
    RAISE EXCEPTION 'Cannot move a definition to another market' USING ERRCODE='23514';
  END IF;
  IF m.published_at IS NOT NULL THEN
    RAISE EXCEPTION 'Published definitions are immutable' USING ERRCODE='23514';
  END IF;
  RETURN COALESCE(NEW,OLD);
END $$;
CREATE TRIGGER protect_outcomes BEFORE INSERT OR UPDATE OR DELETE ON raayo.market_outcomes FOR EACH ROW EXECUTE FUNCTION raayo.guard_child_definition();
CREATE TRIGGER protect_sources BEFORE INSERT OR UPDATE OR DELETE ON raayo.market_rule_sources FOR EACH ROW EXECUTE FUNCTION raayo.guard_child_definition();
CREATE FUNCTION raayo.reject_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
BEGIN RAISE EXCEPTION 'Append-only record; mutation is forbidden' USING ERRCODE='23514'; END $$;
CREATE TRIGGER immutable_rules BEFORE UPDATE OR DELETE ON raayo.market_rule_versions FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON raayo.market_status_history FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();
CREATE FUNCTION raayo.guard_history_insert() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
BEGIN
  IF pg_trigger_depth() < 2 THEN RAISE EXCEPTION 'History must be generated by a market transition' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER history_insert BEFORE INSERT ON raayo.market_status_history FOR EACH ROW EXECUTE FUNCTION raayo.guard_history_insert();

CREATE FUNCTION raayo.guard_market() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'DRAFT' OR NEW.published_at IS NOT NULL THEN RAISE EXCEPTION 'Markets begin as unpublished drafts' USING ERRCODE='23514'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Markets retain their audit history; use cancellation' USING ERRCODE='23514'; END IF;
  IF NEW.published_at IS DISTINCT FROM OLD.published_at THEN RAISE EXCEPTION 'Publication timestamp is server controlled' USING ERRCODE='23514'; END IF;
  IF OLD.published_at IS NOT NULL AND ROW(NEW.event_id,NEW.question,NEW.slug,NEW.market_type,NEW.creator_id,NEW.opens_at,NEW.locks_at,NEW.resolution_deadline,NEW.active_rule_version,NEW.provenance,NEW.fixture_key)
    IS DISTINCT FROM ROW(OLD.event_id,OLD.question,OLD.slug,OLD.market_type,OLD.creator_id,OLD.opens_at,OLD.locks_at,OLD.resolution_deadline,OLD.active_rule_version,OLD.provenance,OLD.fixture_key) THEN
    RAISE EXCEPTION 'Published market terms are immutable' USING ERRCODE='23514';
  END IF;
  IF NEW.status<>OLD.status THEN
    IF NOT ((OLD.status='DRAFT' AND NEW.status IN ('PENDING_REVIEW','CANCELLED'))
      OR (OLD.status='PENDING_REVIEW' AND NEW.status IN ('DRAFT','LIVE','CANCELLED'))
      OR (OLD.status='LIVE' AND NEW.status='LOCKED') OR (OLD.status='LOCKED' AND NEW.status='RESOLVING')) THEN
      RAISE EXCEPTION 'Invalid or not-yet-supported lifecycle transition' USING ERRCODE='23514';
    END IF;
    IF NEW.status='LIVE' THEN
      IF NEW.provenance='development_fixture' THEN RAISE EXCEPTION 'Development fixtures cannot be published' USING ERRCODE='23514'; END IF;
      IF NEW.locks_at <= clock_timestamp() OR NEW.opens_at > clock_timestamp() THEN
        RAISE EXCEPTION 'Publication requires an open trading window' USING ERRCODE='23514';
      END IF;
      NEW.published_at:=clock_timestamp();
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_market BEFORE INSERT OR UPDATE OR DELETE ON raayo.markets FOR EACH ROW EXECUTE FUNCTION raayo.guard_market();
CREATE FUNCTION raayo.record_market_status() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.status<>OLD.status THEN
    IF NEW.status NOT IN ('DRAFT','CANCELLED') THEN PERFORM raayo.assert_market(NEW.id,true); END IF;
    INSERT INTO raayo.market_status_history(market_id,from_status,to_status,rule_version,actor_id,reason)
    VALUES(NEW.id,CASE WHEN TG_OP='INSERT' THEN NULL ELSE OLD.status END,NEW.status,NEW.active_rule_version,NEW.change_actor_id,NEW.change_reason);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER record_status AFTER INSERT OR UPDATE ON raayo.markets FOR EACH ROW EXECUTE FUNCTION raayo.record_market_status();
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['markets','market_outcomes','market_rule_versions','market_rule_sources','market_status_history'] LOOP
    EXECUTE format('CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.%I FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation()',t);
  END LOOP;
END $$;

-- Down Migration
DO $$ BEGIN RAISE EXCEPTION 'Catalog rollback requires a reviewed forward migration'; END $$;
