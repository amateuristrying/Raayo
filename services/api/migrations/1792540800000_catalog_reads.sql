-- Up Migration
-- Public policies are independent of reviewer visibility. API public reads clear
-- identity context and also filter explicitly, even for authenticated callers.
CREATE POLICY category_public_read ON raayo.categories FOR SELECT USING (
  publication_state='PUBLISHED' AND provenance='production'
);
CREATE POLICY event_public_read ON raayo.events FOR SELECT USING (
  publication_state='PUBLISHED' AND provenance='production'
);
ALTER TABLE raayo.category_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY category_event_public_read ON raayo.category_events FOR SELECT USING (
  EXISTS(SELECT 1 FROM raayo.categories c WHERE c.id=category_id AND c.publication_state='PUBLISHED' AND c.provenance='production')
  AND EXISTS(SELECT 1 FROM raayo.events e WHERE e.id=event_id AND e.publication_state='PUBLISHED' AND e.provenance='production')
);
ALTER TABLE raayo.markets ENABLE ROW LEVEL SECURITY;
CREATE POLICY market_public_read ON raayo.markets FOR SELECT USING (
  provenance='production' AND published_at IS NOT NULL
  AND status IN ('LIVE','LOCKED','RESOLVING','RESOLVED','ARCHIVED')
  AND EXISTS(SELECT 1 FROM raayo.events e WHERE e.id=event_id AND e.publication_state='PUBLISHED' AND e.provenance='production')
);
ALTER TABLE raayo.market_outcomes ENABLE ROW LEVEL SECURITY;
CREATE POLICY outcome_public_read ON raayo.market_outcomes FOR SELECT USING (
  EXISTS(SELECT 1 FROM raayo.markets m WHERE m.id=market_id)
);
ALTER TABLE raayo.market_rule_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY rule_public_read ON raayo.market_rule_versions FOR SELECT USING (
  EXISTS(SELECT 1 FROM raayo.markets m WHERE m.id=market_id AND m.active_rule_version=version)
);
ALTER TABLE raayo.market_rule_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY source_public_read ON raayo.market_rule_sources FOR SELECT USING (
  EXISTS(SELECT 1 FROM raayo.markets m WHERE m.id=market_id AND m.active_rule_version=rule_version)
);
CREATE INDEX categories_public_id_idx ON raayo.categories(id) WHERE publication_state='PUBLISHED' AND provenance='production';
CREATE INDEX events_public_id_idx ON raayo.events(id) WHERE publication_state='PUBLISHED' AND provenance='production';
CREATE INDEX markets_public_id_idx ON raayo.markets(id) WHERE published_at IS NOT NULL AND provenance='production';

DO $$ DECLARE runtime text := current_setting('raayo.runtime_role',true); BEGIN
  IF runtime IS NULL OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=runtime)
    OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=runtime AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb))
    OR pg_has_role(runtime,current_user,'MEMBER') THEN
    RAISE EXCEPTION 'Catalog reads require a separate least-privilege runtime role';
  END IF;
  EXECUTE format('GRANT SELECT (id,slug,name,publication_state,provenance) ON raayo.categories TO %I',runtime);
  EXECUTE format('GRANT SELECT (id,slug,title,status,scheduled_date,starts_at,ends_at,timezone,publication_state,provenance) ON raayo.events TO %I',runtime);
  EXECUTE format('GRANT SELECT (category_id,event_id) ON raayo.category_events TO %I',runtime);
  EXECUTE format('GRANT SELECT (id,slug,event_id,question,market_type,status,opens_at,locks_at,resolution_deadline,active_rule_version,published_at,provenance) ON raayo.markets TO %I',runtime);
  EXECUTE format('GRANT SELECT (id,market_id,identifier,label,position) ON raayo.market_outcomes TO %I',runtime);
  EXECUTE format('GRANT SELECT (market_id,version,criteria,resolution_deadline,timezone,ambiguity_policy,cancellation_policy,postponement_policy,void_refund_policy) ON raayo.market_rule_versions TO %I',runtime);
  EXECUTE format('GRANT SELECT (market_id,rule_version,authority,source_url,is_primary) ON raayo.market_rule_sources TO %I',runtime);
END $$;

-- Down Migration
DO $$ BEGIN RAISE EXCEPTION 'Catalog read rollback requires a reviewed forward migration'; END $$;
