-- Phase 4: karigar wages. Piece-rate or carat-rate per stage, with carat-size bands.
-- Earnings are written when a packet is returned, with the rate used at that moment,
-- so a later rate change does not alter past pay.

CREATE TABLE wage_rates (
  id              SERIAL PRIMARY KEY,
  stage_id        INTEGER       NOT NULL REFERENCES stages(id),
  basis           TEXT          NOT NULL CHECK (basis IN ('carat', 'piece')),
  min_carats      NUMERIC(10,3) NOT NULL DEFAULT 0 CHECK (min_carats >= 0),
  max_carats      NUMERIC(10,3) CHECK (max_carats IS NULL OR max_carats > min_carats),  -- NULL = no upper limit
  rate            NUMERIC(12,2) NOT NULL CHECK (rate >= 0),  -- Rs per carat or per piece
  effective_from  DATE          NOT NULL DEFAULT CURRENT_DATE,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE TABLE earnings (
  id               BIGSERIAL PRIMARY KEY,
  packet_event_id  BIGINT        NOT NULL UNIQUE REFERENCES packet_events(id),  -- one earning per return
  worker_id        INTEGER       NOT NULL REFERENCES workers(id),
  stage_id         INTEGER       NOT NULL REFERENCES stages(id),
  basis            TEXT          NOT NULL,
  quantity         NUMERIC(10,3) NOT NULL,
  rate             NUMERIC(12,2) NOT NULL,
  amount           NUMERIC(12,2) NOT NULL,
  period_month     CHAR(7)       NOT NULL,   -- YYYY-MM, Indian time
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX earnings_worker_period_idx ON earnings(worker_id, period_month);

CREATE TABLE advances (
  id            SERIAL PRIMARY KEY,
  worker_id     INTEGER       NOT NULL REFERENCES workers(id),
  amount        NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  note          TEXT,
  given_on      DATE          NOT NULL,
  period_month  CHAR(7)       NOT NULL,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX advances_worker_period_idx ON advances(worker_id, period_month);

CREATE TABLE deductions (
  id            SERIAL PRIMARY KEY,
  worker_id     INTEGER       NOT NULL REFERENCES workers(id),
  amount        NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  reason        TEXT          NOT NULL,
  on_date       DATE          NOT NULL,
  period_month  CHAR(7)       NOT NULL,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX deductions_worker_period_idx ON deductions(worker_id, period_month);
