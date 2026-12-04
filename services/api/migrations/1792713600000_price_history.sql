-- Up Migration
-- Price history: one immutable snapshot of every outcome's LMSR probability
-- each time a market's book version changes (opening and every prediction).
-- Written by trigger inside the existing SECURITY DEFINER commands, so no
-- command or privilege changes are needed; public reads follow market RLS.

CREATE TABLE raayo.market_price_points (
  market_id uuid NOT NULL REFERENCES raayo.market_pricing(market_id),
  version bigint NOT NULL CHECK (version >= 0),
  probabilities double precision[] NOT NULL CHECK (array_length(probabilities, 1) BETWEEN 2 AND 100),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (market_id, version)
);
CREATE TRIGGER immutable_points BEFORE UPDATE OR DELETE ON raayo.market_price_points FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.market_price_points FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation();

-- Probabilities in outcome-position order, from the current inventory.
CREATE FUNCTION raayo.record_price_point() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE book record; n integer;
BEGIN
  SELECT * INTO book FROM raayo.market_book(NEW.market_id);
  IF book.quantities IS NULL THEN
    -- Opening: inventory rows are inserted after the pricing row, so the book is uniform.
    SELECT count(*) INTO n FROM raayo.market_outcomes WHERE market_id = NEW.market_id;
    INSERT INTO raayo.market_price_points(market_id, version, probabilities)
      VALUES (NEW.market_id, NEW.version, array_fill(1.0 / n, ARRAY[n]));
  ELSE
    INSERT INTO raayo.market_price_points(market_id, version, probabilities)
      VALUES (NEW.market_id, NEW.version, raayo.lmsr_prices(book.quantities, NEW.liquidity));
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION raayo.record_price_point() FROM PUBLIC;
CREATE TRIGGER price_point_open AFTER INSERT ON raayo.market_pricing FOR EACH ROW EXECUTE FUNCTION raayo.record_price_point();
CREATE TRIGGER price_point_trade AFTER UPDATE OF version ON raayo.market_pricing
  FOR EACH ROW WHEN (NEW.version IS DISTINCT FROM OLD.version) EXECUTE FUNCTION raayo.record_price_point();

-- Backfill the current price of markets opened before this migration.
INSERT INTO raayo.market_price_points(market_id, version, probabilities)
  SELECT p.market_id, p.version, raayo.lmsr_prices(b.quantities, p.liquidity)
  FROM raayo.market_pricing p CROSS JOIN LATERAL raayo.market_book(p.market_id) b
  WHERE b.quantities IS NOT NULL;

ALTER TABLE raayo.market_price_points ENABLE ROW LEVEL SECURITY;
CREATE POLICY price_points_public_read ON raayo.market_price_points FOR SELECT USING (EXISTS (SELECT 1 FROM raayo.markets m WHERE m.id = market_id));

DO $$ DECLARE runtime text := current_setting('raayo.runtime_role', true); BEGIN
  IF runtime IS NULL OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = runtime)
    OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname = runtime AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb))
    OR pg_has_role(runtime, current_user, 'MEMBER') THEN
    RAISE EXCEPTION 'Price history migration requires a separate least-privilege runtime role';
  END IF;
  EXECUTE format('GRANT SELECT (market_id, version, probabilities, created_at) ON raayo.market_price_points TO %I', runtime);
END $$;

-- Down Migration
DO $$ BEGIN RAISE EXCEPTION 'Price history rollback requires a reviewed forward migration'; END $$;
