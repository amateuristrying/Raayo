-- Up Migration
-- Phase 5: virtual points, LMSR pricing, predictions, settlement, the market
-- review workflow, saved items and audited role changes.
--
-- Authority model: every write in this migration happens inside a SECURITY
-- DEFINER function owned by the migration role. The runtime role receives only
-- EXECUTE on those functions plus RLS-scoped SELECT for reads. Identity comes
-- from the transaction-local raayo.identity_* settings that the API sets after
-- verifying a bearer token, exactly like the Phase 3/4 profile and publication
-- paths. Points are whole integers; shares are integer micro-shares (1e-6).
-- No deposits, withdrawals or cash value exist anywhere in this model.

-- ── Identity helpers ────────────────────────────────────────────────────────
CREATE FUNCTION raayo.current_profile_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
  SELECT id FROM raayo.profiles
  WHERE provider='supabase'
    AND provider_issuer=current_setting('raayo.identity_issuer',true)
    AND provider_user_id::text=current_setting('raayo.identity_subject',true)
    AND account_status='ACTIVE'
$$;

CREATE FUNCTION raayo.require_actor(allowed text[]) RETURNS raayo.profiles
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE p raayo.profiles;
BEGIN
  SELECT * INTO p FROM raayo.profiles
  WHERE provider='supabase'
    AND provider_issuer=current_setting('raayo.identity_issuer',true)
    AND provider_user_id::text=current_setting('raayo.identity_subject',true)
  FOR SHARE;
  IF NOT FOUND OR p.account_status<>'ACTIVE' THEN
    RAISE EXCEPTION 'RAAYO:ACCOUNT_UNAVAILABLE' USING ERRCODE='42501';
  END IF;
  IF allowed IS NOT NULL AND NOT (p.role = ANY(allowed)) THEN
    RAISE EXCEPTION 'RAAYO:FORBIDDEN' USING ERRCODE='42501';
  END IF;
  RETURN p;
END $$;

-- ── Audited role changes ────────────────────────────────────────────────────
-- Roles are never granted through the API. Operators use scripts/grant-role.ts
-- with migration credentials; every change, however made, is recorded here.
CREATE TABLE raayo.role_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  profile_id uuid NOT NULL REFERENCES raayo.profiles(id),
  from_role text NOT NULL,
  to_role text NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
  changed_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER immutable_history BEFORE UPDATE OR DELETE ON raayo.role_changes FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.role_changes FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation();
CREATE FUNCTION raayo.audit_role_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
BEGIN
  INSERT INTO raayo.role_changes(profile_id,from_role,to_role,reason,changed_by)
  VALUES (NEW.id, OLD.role, NEW.role,
    left(coalesce(nullif(btrim(current_setting('raayo.role_change_reason',true)),''),'Direct database change (no reason supplied)'),1000),
    session_user);
  RETURN NULL;
END $$;
CREATE TRIGGER audit_role AFTER UPDATE OF role ON raayo.profiles
  FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION raayo.audit_role_change();

-- ── Double-entry points ledger ──────────────────────────────────────────────
-- Every transaction's postings sum to zero. User and market-collateral
-- balances can never go negative; platform accounts record issuance and
-- subsidy exposure and are allowed to be negative.
CREATE TABLE raayo.ledger_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('USER_POINTS','MARKET_COLLATERAL','PLATFORM_ISSUANCE','PLATFORM_SUBSIDY')),
  profile_id uuid REFERENCES raayo.profiles(id),
  market_id uuid REFERENCES raayo.markets(id),
  balance bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((kind='USER_POINTS') = (profile_id IS NOT NULL)),
  CHECK ((kind='MARKET_COLLATERAL') = (market_id IS NOT NULL)),
  CONSTRAINT non_negative_balance CHECK (kind IN ('PLATFORM_ISSUANCE','PLATFORM_SUBSIDY') OR balance >= 0)
);
CREATE UNIQUE INDEX ledger_user_account ON raayo.ledger_accounts(profile_id) WHERE kind='USER_POINTS';
CREATE UNIQUE INDEX ledger_market_account ON raayo.ledger_accounts(market_id) WHERE kind='MARKET_COLLATERAL';
CREATE UNIQUE INDEX ledger_platform_account ON raayo.ledger_accounts(kind) WHERE kind IN ('PLATFORM_ISSUANCE','PLATFORM_SUBSIDY');
INSERT INTO raayo.ledger_accounts(kind) VALUES ('PLATFORM_ISSUANCE'),('PLATFORM_SUBSIDY');

CREATE TABLE raayo.ledger_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  kind text NOT NULL CHECK (kind IN ('SIGNUP_GRANT','MARKET_SUBSIDY','PREDICTION','PAYOUT','REFUND','SUBSIDY_RETURN')),
  market_id uuid REFERENCES raayo.markets(id),
  profile_id uuid REFERENCES raayo.profiles(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX ledger_one_signup_grant ON raayo.ledger_transactions(profile_id) WHERE kind='SIGNUP_GRANT';
CREATE INDEX ledger_transactions_market_idx ON raayo.ledger_transactions(market_id, sequence) WHERE market_id IS NOT NULL;

CREATE TABLE raayo.ledger_postings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id uuid NOT NULL REFERENCES raayo.ledger_transactions(id),
  account_id uuid NOT NULL REFERENCES raayo.ledger_accounts(id),
  amount bigint NOT NULL CHECK (amount <> 0),
  UNIQUE (transaction_id, account_id)
);
CREATE INDEX ledger_postings_account_idx ON raayo.ledger_postings(account_id, id);

CREATE FUNCTION raayo.guard_ledger_account() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,raayo,pg_temp AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Ledger accounts are permanent' USING ERRCODE='23514'; END IF;
  IF ROW(NEW.id,NEW.kind,NEW.profile_id,NEW.market_id,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.kind,OLD.profile_id,OLD.market_id,OLD.created_at) THEN
    RAISE EXCEPTION 'Ledger account identity is immutable' USING ERRCODE='23514';
  END IF;
  -- Balances move only through the posting trigger below (trigger depth 2).
  IF NEW.balance IS DISTINCT FROM OLD.balance AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'Balances change only through ledger postings' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_account BEFORE UPDATE OR DELETE ON raayo.ledger_accounts FOR EACH ROW EXECUTE FUNCTION raayo.guard_ledger_account();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.ledger_accounts FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation();

CREATE FUNCTION raayo.apply_posting() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,raayo,pg_temp AS $$
BEGIN
  UPDATE raayo.ledger_accounts SET balance = balance + NEW.amount WHERE id = NEW.account_id;
  RETURN NULL;
END $$;
CREATE TRIGGER apply_posting AFTER INSERT ON raayo.ledger_postings FOR EACH ROW EXECUTE FUNCTION raayo.apply_posting();

-- Deferred checks fire at COMMIT as the session role, outside the definer
-- command, so they must run as owner to see every posting through RLS.
CREATE FUNCTION raayo.check_transaction_balanced() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE target uuid; total numeric; n integer;
BEGIN
  IF TG_TABLE_NAME='ledger_transactions' THEN
    target := NEW.id;
  ELSE
    target := NEW.transaction_id;
  END IF;
  SELECT coalesce(sum(amount),0), count(*) INTO total, n FROM raayo.ledger_postings WHERE transaction_id = target;
  IF n < 2 OR total <> 0 THEN
    RAISE EXCEPTION 'Ledger transaction must have balanced postings' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER balanced_postings AFTER INSERT ON raayo.ledger_postings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION raayo.check_transaction_balanced();
CREATE CONSTRAINT TRIGGER balanced_transaction AFTER INSERT ON raayo.ledger_transactions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION raayo.check_transaction_balanced();
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['ledger_transactions','ledger_postings'] LOOP
    EXECUTE format('CREATE TRIGGER immutable_ledger BEFORE UPDATE OR DELETE ON raayo.%I FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation()', t);
    EXECUTE format('CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.%I FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation()', t);
  END LOOP;
END $$;

-- Posts one balanced transaction. Accounts are written in the order given,
-- which callers keep consistent to avoid lock-order inversions.
CREATE FUNCTION raayo.post_transaction(p_kind text, p_market uuid, p_profile uuid, p_accounts uuid[], p_amounts bigint[])
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE txn uuid; i integer;
BEGIN
  INSERT INTO raayo.ledger_transactions(kind,market_id,profile_id) VALUES (p_kind,p_market,p_profile) RETURNING id INTO txn;
  FOR i IN 1..array_length(p_accounts,1) LOOP
    INSERT INTO raayo.ledger_postings(transaction_id,account_id,amount) VALUES (txn,p_accounts[i],p_amounts[i]);
  END LOOP;
  RETURN txn;
END $$;

CREATE FUNCTION raayo.platform_account(p_kind text) RETURNS uuid
LANGUAGE sql STABLE SET search_path=pg_catalog,raayo,pg_temp AS $$
  SELECT id FROM raayo.ledger_accounts WHERE kind=p_kind
$$;

-- Every cached balance equals the sum of its postings, and the whole ledger nets to zero.
CREATE FUNCTION raayo.ledger_reconciles() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,raayo,pg_temp AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM raayo.ledger_accounts a
    LEFT JOIN (SELECT account_id, sum(amount) AS total FROM raayo.ledger_postings GROUP BY account_id) p ON p.account_id=a.id
    WHERE a.balance <> coalesce(p.total,0)
  ) AND (SELECT coalesce(sum(balance),0) FROM raayo.ledger_accounts) = 0
$$;

-- ── LMSR pricing (model LMSR_V1) ────────────────────────────────────────────
-- C(q) = b·ln Σ exp(q_i / b); price_i = exp(q_i/b) / Σ exp(q_j/b).
-- Computed in float8 with log-sum-exp shifting. Underflowing terms (< e^-700)
-- contribute zero rather than raising. Buyers pay ceil(cost) whole points and
-- receive floor(shares) micro-shares, so rounding always favours collateral.
CREATE FUNCTION raayo.lmsr_cost(q double precision[], b double precision) RETURNS double precision
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE SET search_path=pg_catalog AS $$
DECLARE m double precision; s double precision := 0; x double precision; v double precision;
BEGIN
  SELECT max(e) / b INTO m FROM unnest(q) e;
  FOREACH v IN ARRAY q LOOP
    x := v / b - m;
    IF x > -700 THEN s := s + exp(x); END IF;
  END LOOP;
  RETURN b * (m + ln(s));
END $$;

CREATE FUNCTION raayo.lmsr_prices(q double precision[], b double precision) RETURNS double precision[]
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE SET search_path=pg_catalog AS $$
DECLARE m double precision; s double precision := 0; x double precision; v double precision; result double precision[] := '{}';
BEGIN
  SELECT max(e) / b INTO m FROM unnest(q) e;
  FOREACH v IN ARRAY q LOOP
    x := v / b - m;
    IF x > -700 THEN s := s + exp(x); END IF;
  END LOOP;
  FOREACH v IN ARRAY q LOOP
    x := v / b - m;
    result := result || CASE WHEN x > -700 THEN exp(x) / s ELSE 0 END;
  END LOOP;
  RETURN result;
END $$;

-- Largest micro-share quantity of outcome k whose rounded-up cost fits the budget.
CREATE FUNCTION raayo.lmsr_buy(q double precision[], b double precision, k integer, budget bigint,
  OUT shares bigint, OUT charged bigint)
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE SET search_path=pg_catalog,raayo AS $$
DECLARE m double precision; sigma double precision := 0; own double precision := 0; x double precision;
  i integer; base double precision; target double precision; delta bigint; step bigint := 1;
  q2 double precision[]; cost double precision;
BEGIN
  shares := 0; charged := 0;
  IF budget < 1 OR k < 1 OR k > array_length(q,1) OR budget::double precision / b > 600 THEN RETURN; END IF;
  SELECT max(e) / b INTO m FROM unnest(q) e;
  FOR i IN 1..array_length(q,1) LOOP
    x := q[i] / b - m;
    IF x > -700 THEN
      sigma := sigma + exp(x);
      IF i = k THEN own := exp(x); END IF;
    END IF;
  END LOOP;
  -- Closed form: exp(q_k'/b - m) = Σ·e^{B/b} - Σ_{j≠k} exp(q_j/b - m)
  target := sigma * exp(budget::double precision / b) - (sigma - own);
  delta := floor((b * (m + ln(target)) - q[k]) * 1000000)::bigint;
  base := raayo.lmsr_cost(q, b);
  FOR i IN 1..64 LOOP
    IF delta <= 0 THEN RETURN; END IF;
    q2 := q;
    q2[k] := q[k] + delta::double precision / 1000000;
    cost := raayo.lmsr_cost(q2, b) - base;
    IF ceil(cost) <= budget THEN
      shares := delta;
      charged := greatest(ceil(cost)::bigint, 1);
      RETURN;
    END IF;
    delta := delta - step;
    step := step * 2;
  END LOOP;
END $$;

CREATE TABLE raayo.market_pricing (
  market_id uuid PRIMARY KEY REFERENCES raayo.markets(id),
  model text NOT NULL DEFAULT 'LMSR_V1' CHECK (model='LMSR_V1'),
  liquidity integer NOT NULL CHECK (liquidity BETWEEN 100 AND 1000000),
  subsidy bigint NOT NULL CHECK (subsidy > 0),
  version bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
  volume bigint NOT NULL DEFAULT 0 CHECK (volume >= 0),
  trade_count integer NOT NULL DEFAULT 0 CHECK (trade_count >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE raayo.market_inventory (
  market_id uuid NOT NULL REFERENCES raayo.market_pricing(market_id),
  outcome_id uuid NOT NULL,
  quantity bigint NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  PRIMARY KEY (market_id, outcome_id),
  FOREIGN KEY (market_id, outcome_id) REFERENCES raayo.market_outcomes(market_id, id)
);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['market_pricing','market_inventory'] LOOP
    EXECUTE format('CREATE TRIGGER no_delete BEFORE DELETE ON raayo.%I FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation()', t);
    EXECUTE format('CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.%I FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation()', t);
  END LOOP;
END $$;

-- Opens the order book when a market goes LIVE: uniform starting prices and a
-- platform subsidy of ceil(b·ln n), the LMSR worst-case loss, so collateral
-- always covers the winning payout.
CREATE FUNCTION raayo.open_market_pricing(p_market uuid, p_liquidity integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE n integer; amount bigint; collateral uuid;
BEGIN
  SELECT count(*) INTO n FROM raayo.market_outcomes WHERE market_id=p_market;
  amount := ceil(p_liquidity * ln(n))::bigint;
  INSERT INTO raayo.market_pricing(market_id,liquidity,subsidy) VALUES (p_market,p_liquidity,amount)
    ON CONFLICT (market_id) DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO raayo.market_inventory(market_id,outcome_id) SELECT market_id,id FROM raayo.market_outcomes WHERE market_id=p_market;
  INSERT INTO raayo.ledger_accounts(kind,market_id) VALUES ('MARKET_COLLATERAL',p_market) RETURNING id INTO collateral;
  PERFORM raayo.post_transaction('MARKET_SUBSIDY', p_market, NULL,
    ARRAY[raayo.platform_account('PLATFORM_SUBSIDY'), collateral], ARRAY[-amount, amount]);
END $$;
REVOKE ALL ON FUNCTION raayo.open_market_pricing(uuid,integer) FROM PUBLIC;

CREATE FUNCTION raayo.market_went_live() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE liquidity integer;
BEGIN
  liquidity := coalesce(nullif(current_setting('raayo.market_liquidity',true),'')::integer, 1000);
  PERFORM raayo.open_market_pricing(NEW.id, liquidity);
  RETURN NULL;
END $$;
CREATE TRIGGER open_pricing AFTER UPDATE OF status ON raayo.markets
  FOR EACH ROW WHEN (NEW.status='LIVE' AND OLD.status<>'LIVE') EXECUTE FUNCTION raayo.market_went_live();

SELECT raayo.open_market_pricing(id, 1000) FROM raayo.markets
  WHERE status IN ('LIVE','LOCKED','RESOLVING') AND published_at IS NOT NULL;
-- Run the deferred balance checks for the backfill now; later DDL needs no pending trigger events.
SET CONSTRAINTS ALL IMMEDIATE;
SET CONSTRAINTS ALL DEFERRED;

-- ── Positions and predictions ───────────────────────────────────────────────
-- Buy-only in this phase: positions only grow, so a void refunds net cost.
CREATE TABLE raayo.positions (
  profile_id uuid NOT NULL REFERENCES raayo.profiles(id),
  market_id uuid NOT NULL,
  outcome_id uuid NOT NULL,
  shares bigint NOT NULL CHECK (shares > 0),
  cost bigint NOT NULL CHECK (cost > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (profile_id, market_id, outcome_id),
  FOREIGN KEY (market_id, outcome_id) REFERENCES raayo.market_outcomes(market_id, id)
);
CREATE INDEX positions_market_idx ON raayo.positions(market_id, outcome_id);
CREATE TRIGGER no_delete BEFORE DELETE ON raayo.positions FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.positions FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation();

CREATE TABLE raayo.predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  profile_id uuid NOT NULL REFERENCES raayo.profiles(id),
  market_id uuid NOT NULL,
  outcome_id uuid NOT NULL,
  points bigint NOT NULL CHECK (points > 0),
  shares bigint NOT NULL CHECK (shares > 0),
  probability_before double precision NOT NULL CHECK (probability_before BETWEEN 0 AND 1),
  probability_after double precision NOT NULL CHECK (probability_after BETWEEN 0 AND 1),
  pricing_version bigint NOT NULL CHECK (pricing_version > 0),
  ledger_transaction_id uuid NOT NULL UNIQUE REFERENCES raayo.ledger_transactions(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (market_id, outcome_id) REFERENCES raayo.market_outcomes(market_id, id),
  UNIQUE (market_id, pricing_version)
);
CREATE INDEX predictions_profile_idx ON raayo.predictions(profile_id, sequence);
CREATE INDEX predictions_market_idx ON raayo.predictions(market_id, sequence);
CREATE TRIGGER immutable_predictions BEFORE UPDATE OR DELETE ON raayo.predictions FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.predictions FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation();

-- Defence in depth: the trading window is re-checked by the database itself.
CREATE FUNCTION raayo.guard_prediction_window() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,raayo,pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM raayo.markets m JOIN raayo.events e ON e.id=m.event_id
    WHERE m.id=NEW.market_id AND m.status='LIVE' AND m.provenance='production' AND m.published_at IS NOT NULL
      AND m.opens_at <= clock_timestamp() AND clock_timestamp() < m.locks_at
      AND e.publication_state='PUBLISHED' AND e.provenance='production') THEN
    RAISE EXCEPTION 'RAAYO:MARKET_NOT_TRADING' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trading_window BEFORE INSERT ON raayo.predictions FOR EACH ROW EXECUTE FUNCTION raayo.guard_prediction_window();

CREATE TABLE raayo.prediction_requests (
  profile_id uuid NOT NULL REFERENCES raayo.profiles(id),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9_-]{16,128}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  prediction_id uuid NOT NULL UNIQUE REFERENCES raayo.predictions(id),
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (profile_id, idempotency_key)
);
CREATE TRIGGER immutable_requests BEFORE UPDATE OR DELETE ON raayo.prediction_requests FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.prediction_requests FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation();

-- ── Settlement ──────────────────────────────────────────────────────────────
CREATE TABLE raayo.market_resolutions (
  market_id uuid PRIMARY KEY REFERENCES raayo.markets(id),
  kind text NOT NULL CHECK (kind IN ('OUTCOME','VOID')),
  outcome_id uuid,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 2000),
  evidence_url text NOT NULL CHECK (evidence_url ~ '^https://[^[:space:]/]+(/[^[:space:]]*)?$' AND length(evidence_url) <= 2000),
  resolved_by uuid NOT NULL REFERENCES raayo.profiles(id),
  total_paid bigint NOT NULL DEFAULT 0 CHECK (total_paid >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((kind='OUTCOME') = (outcome_id IS NOT NULL)),
  FOREIGN KEY (market_id, outcome_id) REFERENCES raayo.market_outcomes(market_id, id)
);
CREATE TABLE raayo.settlements (
  market_id uuid NOT NULL REFERENCES raayo.market_resolutions(market_id),
  profile_id uuid NOT NULL REFERENCES raayo.profiles(id),
  amount bigint NOT NULL CHECK (amount > 0),
  ledger_transaction_id uuid NOT NULL REFERENCES raayo.ledger_transactions(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (market_id, profile_id)
);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['market_resolutions','settlements'] LOOP
    EXECUTE format('CREATE TRIGGER immutable_settlement BEFORE DELETE ON raayo.%I FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation()', t);
    EXECUTE format('CREATE TRIGGER no_truncate BEFORE TRUNCATE ON raayo.%I FOR EACH STATEMENT EXECUTE FUNCTION raayo.reject_mutation()', t);
  END LOOP;
END $$;
CREATE TRIGGER immutable_settlement_update BEFORE UPDATE ON raayo.settlements FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();
-- Only total_paid may be filled in, once, by the settling transaction.
CREATE FUNCTION raayo.guard_resolution() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,raayo,pg_temp AS $$
BEGIN
  IF ROW(NEW.market_id,NEW.kind,NEW.outcome_id,NEW.reason,NEW.evidence_url,NEW.resolved_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.market_id,OLD.kind,OLD.outcome_id,OLD.reason,OLD.evidence_url,OLD.resolved_by,OLD.created_at)
    OR OLD.total_paid <> 0 THEN
    RAISE EXCEPTION 'Final resolutions are immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_resolution BEFORE UPDATE ON raayo.market_resolutions FOR EACH ROW EXECUTE FUNCTION raayo.guard_resolution();

-- Lifecycle: add RESOLVING -> RESOLVED, permitted only once a final resolution exists.
CREATE OR REPLACE FUNCTION raayo.guard_market() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,raayo AS $$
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
      OR (OLD.status='LIVE' AND NEW.status='LOCKED') OR (OLD.status='LOCKED' AND NEW.status='RESOLVING')
      OR (OLD.status='RESOLVING' AND NEW.status='RESOLVED')) THEN
      RAISE EXCEPTION 'Invalid or not-yet-supported lifecycle transition' USING ERRCODE='23514';
    END IF;
    IF NEW.status='RESOLVED' AND NOT EXISTS (SELECT 1 FROM raayo.market_resolutions r WHERE r.market_id=NEW.id) THEN
      RAISE EXCEPTION 'Resolution requires a recorded final decision' USING ERRCODE='23514';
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

-- The Phase 2 deferred market-integrity check likewise fires at COMMIT after
-- draft/review commands; it only validates and locks, so it runs as owner.
ALTER FUNCTION raayo.check_market_deferred() SECURITY DEFINER;
REVOKE ALL ON FUNCTION raayo.check_market_deferred() FROM PUBLIC;
REVOKE ALL ON FUNCTION raayo.check_transaction_balanced() FROM PUBLIC;

-- ── Saved items (bookmarks and watchlist) ───────────────────────────────────
CREATE TABLE raayo.saved_items (
  profile_id uuid NOT NULL REFERENCES raayo.profiles(id),
  item_type text NOT NULL CHECK (item_type IN ('market','event','category')),
  item_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (profile_id, item_type, item_id)
);
CREATE FUNCTION raayo.guard_saved_item() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE visible boolean;
BEGIN
  IF NEW.item_type='market' THEN
    visible := EXISTS (SELECT 1 FROM raayo.markets WHERE id=NEW.item_id AND published_at IS NOT NULL AND provenance='production');
  ELSIF NEW.item_type='event' THEN
    visible := EXISTS (SELECT 1 FROM raayo.events WHERE id=NEW.item_id AND publication_state='PUBLISHED' AND provenance='production');
  ELSE
    visible := EXISTS (SELECT 1 FROM raayo.categories WHERE id=NEW.item_id AND publication_state='PUBLISHED' AND provenance='production');
  END IF;
  IF NOT visible THEN
    RAISE EXCEPTION 'RAAYO:NOT_FOUND' USING ERRCODE='P0001';
  END IF;
  IF (SELECT count(*) FROM raayo.saved_items WHERE profile_id=NEW.profile_id) >= 500 THEN
    RAISE EXCEPTION 'RAAYO:SAVED_LIMIT' USING ERRCODE='P0001';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_saved_item BEFORE INSERT ON raayo.saved_items FOR EACH ROW EXECUTE FUNCTION raayo.guard_saved_item();
CREATE TRIGGER no_update BEFORE UPDATE ON raayo.saved_items FOR EACH ROW EXECUTE FUNCTION raayo.reject_mutation();

-- ── Commands (SECURITY DEFINER; identity from verified session settings) ───
CREATE FUNCTION raayo.ensure_wallet() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE actor raayo.profiles; account uuid; created boolean := false;
BEGIN
  actor := raayo.require_actor(NULL);
  INSERT INTO raayo.ledger_accounts(kind,profile_id) VALUES ('USER_POINTS',actor.id)
    ON CONFLICT (profile_id) WHERE kind='USER_POINTS' DO NOTHING RETURNING id INTO account;
  IF account IS NOT NULL THEN
    created := true;
    PERFORM raayo.post_transaction('SIGNUP_GRANT', NULL, actor.id,
      ARRAY[raayo.platform_account('PLATFORM_ISSUANCE'), account], ARRAY[-1000::bigint, 1000::bigint]);
  END IF;
  RETURN (SELECT jsonb_build_object('balance', a.balance, 'created', created)
    FROM raayo.ledger_accounts a WHERE a.kind='USER_POINTS' AND a.profile_id=actor.id);
END $$;

-- Market state for pricing, ordered by outcome position.
CREATE FUNCTION raayo.market_book(p_market uuid, OUT outcome_ids uuid[], OUT quantities double precision[])
LANGUAGE sql STABLE SET search_path=pg_catalog,raayo,pg_temp AS $$
  SELECT array_agg(o.id ORDER BY o.position), array_agg(i.quantity::double precision / 1000000 ORDER BY o.position)
  FROM raayo.market_outcomes o JOIN raayo.market_inventory i ON i.market_id=o.market_id AND i.outcome_id=o.id
  WHERE o.market_id=p_market
$$;

CREATE FUNCTION raayo.market_is_trading(p_market uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,raayo,pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM raayo.markets m JOIN raayo.events e ON e.id=m.event_id
    WHERE m.id=p_market AND m.status='LIVE' AND m.provenance='production' AND m.published_at IS NOT NULL
      AND m.opens_at <= clock_timestamp() AND clock_timestamp() < m.locks_at
      AND e.publication_state='PUBLISHED' AND e.provenance='production')
$$;

CREATE FUNCTION raayo.quote_prediction(p_market uuid, p_outcome uuid, p_points bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE pr raayo.market_pricing; book record; k integer; buy record; q double precision[]; before double precision[]; after double precision[];
BEGIN
  IF p_points IS NULL OR p_points < 1 OR p_points > 100000 THEN RAISE EXCEPTION 'RAAYO:INVALID_REQUEST' USING ERRCODE='P0001'; END IF;
  SELECT * INTO pr FROM raayo.market_pricing WHERE market_id=p_market;
  IF NOT FOUND OR NOT raayo.market_is_trading(p_market) THEN RAISE EXCEPTION 'RAAYO:MARKET_NOT_TRADING' USING ERRCODE='P0001'; END IF;
  SELECT * INTO book FROM raayo.market_book(p_market);
  k := array_position(book.outcome_ids, p_outcome);
  IF k IS NULL THEN RAISE EXCEPTION 'RAAYO:INVALID_OUTCOME' USING ERRCODE='P0001'; END IF;
  q := book.quantities;
  SELECT * INTO buy FROM raayo.lmsr_buy(q, pr.liquidity::double precision, k, p_points);
  IF buy.shares <= 0 THEN RAISE EXCEPTION 'RAAYO:AMOUNT_TOO_SMALL' USING ERRCODE='P0001'; END IF;
  before := raayo.lmsr_prices(q, pr.liquidity);
  q[k] := q[k] + buy.shares::double precision / 1000000;
  after := raayo.lmsr_prices(q, pr.liquidity);
  RETURN jsonb_build_object('marketId',p_market,'outcomeId',p_outcome,'points',buy.charged,'shares',buy.shares,
    'probabilityBefore',before[k],'probabilityAfter',after[k],'pricingVersion',pr.version,
    'potentialPayout',buy.shares / 1000000);
END $$;

CREATE FUNCTION raayo.place_prediction(p_market uuid, p_outcome uuid, p_points bigint, p_min_shares bigint, p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE actor raayo.profiles; h text; previous record; pr raayo.market_pricing; book record; k integer; buy record;
  q double precision[]; before double precision[]; after double precision[]; wallet raayo.ledger_accounts; collateral uuid;
  txn uuid; pred record; response jsonb;
BEGIN
  actor := raayo.require_actor(NULL);
  IF p_market IS NULL OR p_outcome IS NULL OR p_points IS NULL OR p_points < 1 OR p_points > 100000
    OR p_min_shares IS NULL OR p_min_shares < 1 OR p_key IS NULL OR p_key !~ '^[A-Za-z0-9_-]{16,128}$' THEN
    RAISE EXCEPTION 'RAAYO:INVALID_REQUEST' USING ERRCODE='P0001';
  END IF;
  h := encode(sha256(convert_to(concat_ws('|', p_market, p_outcome, p_points, p_min_shares), 'UTF8')), 'hex');
  -- Serialise same-key retries, then replay or reject a changed payload.
  PERFORM pg_advisory_xact_lock(hashtextextended(actor.id::text || ':' || p_key, 0));
  SELECT r.request_hash, r.response INTO previous FROM raayo.prediction_requests r
    WHERE r.profile_id=actor.id AND r.idempotency_key=p_key;
  IF FOUND THEN
    IF previous.request_hash <> h THEN RAISE EXCEPTION 'RAAYO:IDEMPOTENCY_CONFLICT' USING ERRCODE='P0001'; END IF;
    RETURN previous.response || jsonb_build_object('replayed', true);
  END IF;
  -- Lock order everywhere: market pricing, then user wallet, then collateral.
  SELECT * INTO pr FROM raayo.market_pricing WHERE market_id=p_market FOR UPDATE;
  IF NOT FOUND OR NOT raayo.market_is_trading(p_market) THEN RAISE EXCEPTION 'RAAYO:MARKET_NOT_TRADING' USING ERRCODE='P0001'; END IF;
  SELECT * INTO book FROM raayo.market_book(p_market);
  k := array_position(book.outcome_ids, p_outcome);
  IF k IS NULL THEN RAISE EXCEPTION 'RAAYO:INVALID_OUTCOME' USING ERRCODE='P0001'; END IF;
  q := book.quantities;
  SELECT * INTO buy FROM raayo.lmsr_buy(q, pr.liquidity::double precision, k, p_points);
  IF buy.shares <= 0 THEN RAISE EXCEPTION 'RAAYO:AMOUNT_TOO_SMALL' USING ERRCODE='P0001'; END IF;
  IF buy.shares < p_min_shares THEN RAISE EXCEPTION 'RAAYO:PRICE_MOVED' USING ERRCODE='P0001'; END IF;
  SELECT * INTO wallet FROM raayo.ledger_accounts WHERE kind='USER_POINTS' AND profile_id=actor.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RAAYO:WALLET_REQUIRED' USING ERRCODE='P0001'; END IF;
  IF wallet.balance < buy.charged THEN RAISE EXCEPTION 'RAAYO:INSUFFICIENT_POINTS' USING ERRCODE='P0001'; END IF;
  SELECT id INTO collateral FROM raayo.ledger_accounts WHERE kind='MARKET_COLLATERAL' AND market_id=p_market;
  before := raayo.lmsr_prices(q, pr.liquidity);
  q[k] := q[k] + buy.shares::double precision / 1000000;
  after := raayo.lmsr_prices(q, pr.liquidity);
  txn := raayo.post_transaction('PREDICTION', p_market, actor.id, ARRAY[wallet.id, collateral], ARRAY[-buy.charged, buy.charged]);
  UPDATE raayo.market_inventory SET quantity = quantity + buy.shares WHERE market_id=p_market AND outcome_id=p_outcome;
  UPDATE raayo.market_pricing SET version = version + 1, volume = volume + buy.charged, trade_count = trade_count + 1,
    updated_at = clock_timestamp() WHERE market_id=p_market;
  INSERT INTO raayo.positions(profile_id,market_id,outcome_id,shares,cost) VALUES (actor.id,p_market,p_outcome,buy.shares,buy.charged)
    ON CONFLICT (profile_id,market_id,outcome_id) DO UPDATE
    SET shares = raayo.positions.shares + EXCLUDED.shares, cost = raayo.positions.cost + EXCLUDED.cost, updated_at = clock_timestamp();
  INSERT INTO raayo.predictions(profile_id,market_id,outcome_id,points,shares,probability_before,probability_after,pricing_version,ledger_transaction_id)
    VALUES (actor.id,p_market,p_outcome,buy.charged,buy.shares,before[k],after[k],pr.version+1,txn)
    RETURNING id, created_at INTO pred;
  response := jsonb_build_object('predictionId',pred.id,'marketId',p_market,'outcomeId',p_outcome,'points',buy.charged,
    'shares',buy.shares,'probabilityBefore',before[k],'probabilityAfter',after[k],'pricingVersion',pr.version+1,
    'balance',wallet.balance-buy.charged,'createdAt',pred.created_at);
  INSERT INTO raayo.prediction_requests(profile_id,idempotency_key,request_hash,prediction_id,response)
    VALUES (actor.id,p_key,h,pred.id,response);
  RETURN response || jsonb_build_object('replayed', false);
END $$;

-- Users draft markets on published events; reviewers approve them.
CREATE FUNCTION raayo.create_market_draft(p_event uuid, p_slug text, p_question text, p_market_type text, p_outcomes text[],
  p_opens_at timestamptz, p_locks_at timestamptz, p_deadline timestamptz, p_timezone text, p_criteria text,
  p_ambiguity text, p_cancellation text, p_postponement text, p_void text, p_authority text, p_source_url text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE actor raayo.profiles; market uuid; i integer; ident text;
BEGIN
  actor := raayo.require_actor(NULL);
  IF NOT EXISTS (SELECT 1 FROM raayo.events WHERE id=p_event AND publication_state='PUBLISHED' AND provenance='production') THEN
    RAISE EXCEPTION 'RAAYO:NOT_FOUND' USING ERRCODE='P0001';
  END IF;
  IF (SELECT count(*) FROM raayo.markets WHERE creator_id=actor.id AND status IN ('DRAFT','PENDING_REVIEW')) >= 20 THEN
    RAISE EXCEPTION 'RAAYO:DRAFT_LIMIT' USING ERRCODE='P0001';
  END IF;
  IF p_market_type NOT IN ('binary','multi_outcome') OR array_length(p_outcomes,1) IS NULL
    OR (p_market_type='binary' AND array_length(p_outcomes,1)<>2) OR array_length(p_outcomes,1) NOT BETWEEN 2 AND 20 THEN
    RAISE EXCEPTION 'RAAYO:INVALID_REQUEST' USING ERRCODE='P0001';
  END IF;
  INSERT INTO raayo.markets(slug,event_id,question,market_type,creator_id,opens_at,locks_at,resolution_deadline,change_reason,change_actor_id)
    VALUES (p_slug,p_event,p_question,p_market_type,actor.id,p_opens_at,p_locks_at,p_deadline,'Draft created',actor.id)
    RETURNING id INTO market;
  FOR i IN 1..array_length(p_outcomes,1) LOOP
    ident := CASE WHEN p_market_type='binary' THEN (ARRAY['yes','no'])[i] ELSE 'outcome-' || i END;
    INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES (market,ident,p_outcomes[i],i-1);
  END LOOP;
  INSERT INTO raayo.market_rule_versions(market_id,version,criteria,resolution_deadline,timezone,ambiguity_policy,
    cancellation_policy,postponement_policy,void_refund_policy,created_by)
    VALUES (market,1,p_criteria,p_deadline,p_timezone,p_ambiguity,p_cancellation,p_postponement,p_void,actor.id);
  INSERT INTO raayo.market_rule_sources(market_id,rule_version,authority,source_url) VALUES (market,1,p_authority,p_source_url);
  UPDATE raayo.markets SET active_rule_version=1 WHERE id=market;
  RETURN market;
END $$;

CREATE FUNCTION raayo.review_market(p_market uuid, p_action text, p_expected text, p_reason text, p_liquidity integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE actor raayo.profiles; m raayo.markets; target text; reviewer boolean;
BEGIN
  actor := raayo.require_actor(NULL);
  reviewer := actor.role IN ('MODERATOR','ADMIN');
  IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'RAAYO:INVALID_REQUEST' USING ERRCODE='P0001'; END IF;
  -- Pricing is locked first (when it exists) so a lock cannot race a trade.
  PERFORM 1 FROM raayo.market_pricing WHERE market_id=p_market FOR UPDATE;
  SELECT * INTO m FROM raayo.markets WHERE id=p_market FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RAAYO:NOT_FOUND' USING ERRCODE='P0001'; END IF;
  IF m.status<>p_expected THEN RAISE EXCEPTION 'RAAYO:STALE_STATUS' USING ERRCODE='P0001'; END IF;
  CASE p_action
    WHEN 'SUBMIT' THEN
      IF m.creator_id IS DISTINCT FROM actor.id AND NOT reviewer THEN RAISE EXCEPTION 'RAAYO:FORBIDDEN' USING ERRCODE='42501'; END IF;
      target := 'PENDING_REVIEW';
    WHEN 'CANCEL' THEN
      IF m.creator_id IS DISTINCT FROM actor.id AND NOT reviewer THEN RAISE EXCEPTION 'RAAYO:FORBIDDEN' USING ERRCODE='42501'; END IF;
      target := 'CANCELLED';
    WHEN 'APPROVE' THEN
      IF NOT reviewer THEN RAISE EXCEPTION 'RAAYO:FORBIDDEN' USING ERRCODE='42501'; END IF;
      IF m.creator_id = actor.id THEN RAISE EXCEPTION 'RAAYO:SELF_REVIEW' USING ERRCODE='42501'; END IF;
      IF NOT EXISTS (SELECT 1 FROM raayo.events WHERE id=m.event_id AND publication_state='PUBLISHED' AND provenance='production') THEN
        RAISE EXCEPTION 'RAAYO:EVENT_NOT_PUBLISHED' USING ERRCODE='P0001';
      END IF;
      IF p_liquidity IS NOT NULL AND p_liquidity NOT BETWEEN 100 AND 1000000 THEN RAISE EXCEPTION 'RAAYO:INVALID_REQUEST' USING ERRCODE='P0001'; END IF;
      PERFORM set_config('raayo.market_liquidity', coalesce(p_liquidity,1000)::text, true);
      target := 'LIVE';
    WHEN 'REJECT' THEN
      IF NOT reviewer THEN RAISE EXCEPTION 'RAAYO:FORBIDDEN' USING ERRCODE='42501'; END IF;
      target := 'DRAFT';
    WHEN 'LOCK' THEN
      IF NOT reviewer THEN RAISE EXCEPTION 'RAAYO:FORBIDDEN' USING ERRCODE='42501'; END IF;
      target := 'LOCKED';
    ELSE RAISE EXCEPTION 'RAAYO:INVALID_REQUEST' USING ERRCODE='P0001';
  END CASE;
  UPDATE raayo.markets SET status=target, change_reason=btrim(p_reason), change_actor_id=actor.id WHERE id=p_market;
  PERFORM set_config('raayo.market_liquidity', '', true);
  RETURN jsonb_build_object('marketId', p_market, 'status', target);
END $$;

CREATE FUNCTION raayo.resolve_market(p_market uuid, p_outcome uuid, p_reason text, p_evidence_url text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE actor raayo.profiles; m raayo.markets; collateral raayo.ledger_accounts; v_kind text; total bigint := 0;
  accounts uuid[] := '{}'; amounts bigint[] := '{}'; payees uuid[] := '{}'; payee_amounts bigint[] := '{}';
  r record; txn uuid; i integer;
BEGIN
  actor := raayo.require_actor(ARRAY['MODERATOR','ADMIN']);
  IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 2000 OR p_evidence_url IS NULL
    OR p_evidence_url !~ '^https://[^[:space:]/]+(/[^[:space:]]*)?$' OR length(p_evidence_url) > 2000 THEN
    RAISE EXCEPTION 'RAAYO:INVALID_REQUEST' USING ERRCODE='P0001';
  END IF;
  PERFORM 1 FROM raayo.market_pricing WHERE market_id=p_market FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RAAYO:NOT_FOUND' USING ERRCODE='P0001'; END IF;
  SELECT * INTO m FROM raayo.markets WHERE id=p_market FOR UPDATE;
  IF m.creator_id = actor.id THEN RAISE EXCEPTION 'RAAYO:SELF_REVIEW' USING ERRCODE='42501'; END IF;
  IF m.status NOT IN ('LIVE','LOCKED','RESOLVING') THEN RAISE EXCEPTION 'RAAYO:STALE_STATUS' USING ERRCODE='P0001'; END IF;
  IF m.status='LIVE' AND clock_timestamp() < m.locks_at THEN RAISE EXCEPTION 'RAAYO:TRADING_OPEN' USING ERRCODE='P0001'; END IF;
  IF p_outcome IS NOT NULL AND NOT EXISTS (SELECT 1 FROM raayo.market_outcomes WHERE market_id=p_market AND id=p_outcome) THEN
    RAISE EXCEPTION 'RAAYO:INVALID_OUTCOME' USING ERRCODE='P0001';
  END IF;
  v_kind := CASE WHEN p_outcome IS NULL THEN 'VOID' ELSE 'OUTCOME' END;
  IF m.status='LIVE' THEN
    UPDATE raayo.markets SET status='LOCKED', change_reason='Locked for resolution', change_actor_id=actor.id WHERE id=p_market;
  END IF;
  IF m.status IN ('LIVE','LOCKED') THEN
    UPDATE raayo.markets SET status='RESOLVING', change_reason='Resolution opened', change_actor_id=actor.id WHERE id=p_market;
  END IF;
  INSERT INTO raayo.market_resolutions(market_id,kind,outcome_id,reason,evidence_url,resolved_by)
    VALUES (p_market,v_kind,p_outcome,btrim(p_reason),p_evidence_url,actor.id);
  SELECT * INTO collateral FROM raayo.ledger_accounts WHERE ledger_accounts.kind='MARKET_COLLATERAL' AND market_id=p_market FOR UPDATE;
  -- Winners receive one point per whole share; a void refunds each user's net cost.
  FOR r IN
    SELECT a.id AS account, p.profile_id,
      CASE WHEN p_outcome IS NULL THEN sum(p.cost) ELSE div(sum(p.shares), 1000000) END AS amount
    FROM raayo.positions p JOIN raayo.ledger_accounts a ON a.kind='USER_POINTS' AND a.profile_id=p.profile_id
    WHERE p.market_id=p_market AND (p_outcome IS NULL OR p.outcome_id=p_outcome)
    GROUP BY a.id, p.profile_id ORDER BY a.id
  LOOP
    IF r.amount > 0 THEN
      accounts := accounts || r.account; amounts := amounts || r.amount::bigint;
      payees := payees || r.profile_id; payee_amounts := payee_amounts || r.amount::bigint;
      total := total + r.amount;
    END IF;
  END LOOP;
  IF total > collateral.balance THEN RAISE EXCEPTION 'RAAYO:COLLATERAL_SHORTFALL' USING ERRCODE='P0001'; END IF;
  IF total > 0 THEN
    txn := raayo.post_transaction(CASE WHEN p_outcome IS NULL THEN 'REFUND' ELSE 'PAYOUT' END, p_market, NULL,
      ARRAY[collateral.id] || accounts, ARRAY[-total] || amounts);
    FOR i IN 1..array_length(payees,1) LOOP
      INSERT INTO raayo.settlements(market_id,profile_id,amount,ledger_transaction_id) VALUES (p_market,payees[i],payee_amounts[i],txn);
    END LOOP;
  END IF;
  IF collateral.balance - total > 0 THEN
    PERFORM raayo.post_transaction('SUBSIDY_RETURN', p_market, NULL,
      ARRAY[collateral.id, raayo.platform_account('PLATFORM_SUBSIDY')], ARRAY[-(collateral.balance - total), collateral.balance - total]);
  END IF;
  UPDATE raayo.market_resolutions SET total_paid=total WHERE market_id=p_market AND total > 0;
  UPDATE raayo.markets SET status='RESOLVED', change_reason=btrim(p_reason), change_actor_id=actor.id WHERE id=p_market;
  RETURN jsonb_build_object('marketId',p_market,'kind',v_kind,'outcomeId',p_outcome,'totalPaid',total,'recipients',coalesce(array_length(payees,1),0));
END $$;

-- Reviewer authoring of private catalog records (published separately, with audit).
CREATE FUNCTION raayo.create_category(p_slug text, p_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM raayo.require_actor(ARRAY['MODERATOR','ADMIN']);
  INSERT INTO raayo.categories(slug,name) VALUES (p_slug,btrim(p_name)) RETURNING categories.id INTO v_id;
  RETURN v_id;
END $$;

CREATE FUNCTION raayo.create_event(p_slug text, p_title text, p_scheduled date, p_starts timestamptz, p_ends timestamptz,
  p_timezone text, p_categories uuid[]) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE v_id uuid; c uuid;
BEGIN
  PERFORM raayo.require_actor(ARRAY['MODERATOR','ADMIN']);
  INSERT INTO raayo.events(slug,title,status,scheduled_date,starts_at,ends_at,timezone)
    VALUES (p_slug,btrim(p_title),CASE WHEN p_scheduled IS NULL AND p_starts IS NULL THEN 'unknown' ELSE 'scheduled' END,
      p_scheduled,p_starts,p_ends,p_timezone)
    RETURNING events.id INTO v_id;
  FOREACH c IN ARRAY coalesce(p_categories,'{}') LOOP
    INSERT INTO raayo.category_events(category_id,event_id) VALUES (c,v_id) ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN v_id;
END $$;

-- Review queue and the caller's own drafts. Reviewers see unpublished work here only.
CREATE FUNCTION raayo.market_summary(p_market uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,raayo,pg_temp AS $$
  SELECT jsonb_build_object('id',m.id,'slug',m.slug,'question',m.question,'marketType',m.market_type,'status',m.status,
    'eventId',e.id,'eventTitle',e.title,'eventPublished',e.publication_state='PUBLISHED',
    'opensAt',m.opens_at,'locksAt',m.locks_at,'resolutionDeadline',m.resolution_deadline,
    'creatorId',m.creator_id,'creatorName',cp.display_name,'updatedAt',m.updated_at,
    'outcomes',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label) ORDER BY o.position),'[]') FROM raayo.market_outcomes o WHERE o.market_id=m.id),
    'criteria',r.criteria,'timezone',r.timezone,
    'sources',(SELECT coalesce(jsonb_agg(jsonb_build_object('authority',s.authority,'url',s.source_url)),'[]') FROM raayo.market_rule_sources s WHERE s.market_id=m.id AND s.rule_version=m.active_rule_version),
    'lastReason',(SELECT h.reason FROM raayo.market_status_history h WHERE h.market_id=m.id ORDER BY h.sequence DESC LIMIT 1))
  FROM raayo.markets m JOIN raayo.events e ON e.id=m.event_id
  LEFT JOIN raayo.profiles cp ON cp.id=m.creator_id
  LEFT JOIN raayo.market_rule_versions r ON r.market_id=m.id AND r.version=m.active_rule_version
  WHERE m.id=p_market
$$;

CREATE FUNCTION raayo.review_queue() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
BEGIN
  PERFORM raayo.require_actor(ARRAY['MODERATOR','ADMIN']);
  RETURN jsonb_build_object(
    'markets', (SELECT coalesce(jsonb_agg(raayo.market_summary(m.id) ORDER BY m.updated_at),'[]') FROM (
      SELECT id, updated_at FROM raayo.markets WHERE provenance='production' AND status IN ('PENDING_REVIEW','LIVE','LOCKED','RESOLVING')
      ORDER BY updated_at LIMIT 200) m),
    'categories', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'slug',slug,'name',name,'state',publication_state,'version',publication_version) ORDER BY name),'[]')
      FROM (SELECT * FROM raayo.categories WHERE provenance='production' ORDER BY name LIMIT 500) c),
    'events', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'slug',slug,'title',title,'state',publication_state,'version',publication_version,'scheduledDate',scheduled_date) ORDER BY created_at DESC),'[]')
      FROM (SELECT * FROM raayo.events WHERE provenance='production' ORDER BY created_at DESC LIMIT 500) e));
END $$;

CREATE FUNCTION raayo.my_markets() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,raayo,pg_temp AS $$
DECLARE actor raayo.profiles;
BEGIN
  actor := raayo.require_actor(NULL);
  RETURN (SELECT coalesce(jsonb_agg(raayo.market_summary(id) ORDER BY created_at DESC),'[]')
    FROM (SELECT id, created_at FROM raayo.markets WHERE creator_id=actor.id ORDER BY created_at DESC LIMIT 100) m);
END $$;

-- ── Row-level security and runtime grants ───────────────────────────────────
ALTER TABLE raayo.ledger_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_account ON raayo.ledger_accounts FOR SELECT USING (kind='USER_POINTS' AND profile_id=raayo.current_profile_id());
ALTER TABLE raayo.ledger_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_transaction ON raayo.ledger_transactions FOR SELECT USING (EXISTS (
  SELECT 1 FROM raayo.ledger_postings p JOIN raayo.ledger_accounts a ON a.id=p.account_id
  WHERE p.transaction_id=ledger_transactions.id AND a.kind='USER_POINTS' AND a.profile_id=raayo.current_profile_id()));
ALTER TABLE raayo.ledger_postings ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_posting ON raayo.ledger_postings FOR SELECT USING (EXISTS (
  SELECT 1 FROM raayo.ledger_accounts a WHERE a.id=account_id AND a.kind='USER_POINTS' AND a.profile_id=raayo.current_profile_id()));
ALTER TABLE raayo.positions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_position ON raayo.positions FOR SELECT USING (profile_id=raayo.current_profile_id());
ALTER TABLE raayo.predictions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_prediction ON raayo.predictions FOR SELECT USING (profile_id=raayo.current_profile_id());
ALTER TABLE raayo.settlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_settlement ON raayo.settlements FOR SELECT USING (profile_id=raayo.current_profile_id());
ALTER TABLE raayo.saved_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_saved_read ON raayo.saved_items FOR SELECT USING (profile_id=raayo.current_profile_id());
CREATE POLICY own_saved_insert ON raayo.saved_items FOR INSERT WITH CHECK (profile_id=raayo.current_profile_id());
CREATE POLICY own_saved_delete ON raayo.saved_items FOR DELETE USING (profile_id=raayo.current_profile_id());
-- Prices and resolutions are public wherever the market itself is public (markets RLS applies inside).
ALTER TABLE raayo.market_pricing ENABLE ROW LEVEL SECURITY;
CREATE POLICY pricing_public_read ON raayo.market_pricing FOR SELECT USING (EXISTS (SELECT 1 FROM raayo.markets m WHERE m.id=market_id));
ALTER TABLE raayo.market_inventory ENABLE ROW LEVEL SECURITY;
CREATE POLICY inventory_public_read ON raayo.market_inventory FOR SELECT USING (EXISTS (SELECT 1 FROM raayo.markets m WHERE m.id=market_id));
ALTER TABLE raayo.market_resolutions ENABLE ROW LEVEL SECURITY;
CREATE POLICY resolution_public_read ON raayo.market_resolutions FOR SELECT USING (EXISTS (SELECT 1 FROM raayo.markets m WHERE m.id=market_id));
ALTER TABLE raayo.role_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE raayo.prediction_requests ENABLE ROW LEVEL SECURITY;

DO $$ DECLARE runtime text := current_setting('raayo.runtime_role',true); f text; BEGIN
  IF runtime IS NULL OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=runtime)
    OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=runtime AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb))
    OR pg_has_role(runtime,current_user,'MEMBER') THEN
    RAISE EXCEPTION 'Trading migration requires a separate least-privilege runtime role';
  END IF;
  EXECUTE format('GRANT SELECT (id,kind,profile_id,balance,created_at) ON raayo.ledger_accounts TO %I',runtime);
  EXECUTE format('GRANT SELECT (id,sequence,kind,market_id,created_at) ON raayo.ledger_transactions TO %I',runtime);
  EXECUTE format('GRANT SELECT (transaction_id,account_id,amount) ON raayo.ledger_postings TO %I',runtime);
  EXECUTE format('GRANT SELECT (profile_id,market_id,outcome_id,shares,cost,created_at,updated_at) ON raayo.positions TO %I',runtime);
  EXECUTE format('GRANT SELECT (id,sequence,profile_id,market_id,outcome_id,points,shares,probability_before,probability_after,ledger_transaction_id,created_at) ON raayo.predictions TO %I',runtime);
  EXECUTE format('GRANT SELECT (market_id,profile_id,amount,created_at) ON raayo.settlements TO %I',runtime);
  EXECUTE format('GRANT SELECT (profile_id,item_type,item_id,created_at) ON raayo.saved_items TO %I',runtime);
  EXECUTE format('GRANT INSERT (profile_id,item_type,item_id) ON raayo.saved_items TO %I',runtime);
  EXECUTE format('GRANT DELETE ON raayo.saved_items TO %I',runtime);
  EXECUTE format('GRANT SELECT (market_id,model,liquidity,version,volume,trade_count,updated_at) ON raayo.market_pricing TO %I',runtime);
  EXECUTE format('GRANT SELECT (market_id,outcome_id,quantity) ON raayo.market_inventory TO %I',runtime);
  EXECUTE format('GRANT SELECT (market_id,kind,outcome_id,reason,evidence_url,created_at) ON raayo.market_resolutions TO %I',runtime);
  FOREACH f IN ARRAY ARRAY[
    'raayo.current_profile_id()','raayo.ensure_wallet()',
    'raayo.quote_prediction(uuid,uuid,bigint)','raayo.place_prediction(uuid,uuid,bigint,bigint,text)',
    'raayo.create_market_draft(uuid,text,text,text,text[],timestamptz,timestamptz,timestamptz,text,text,text,text,text,text,text,text)',
    'raayo.review_market(uuid,text,text,text,integer)','raayo.resolve_market(uuid,uuid,text,text)',
    'raayo.create_category(text,text)','raayo.create_event(text,text,date,timestamptz,timestamptz,text,uuid[])',
    'raayo.review_queue()','raayo.my_markets()'] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', f, runtime);
  END LOOP;
END $$;

-- Down Migration
DO $$ BEGIN RAISE EXCEPTION 'Trading rollback requires a reviewed forward migration'; END $$;
