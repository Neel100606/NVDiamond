-- Phase 2: pipeline stages, karigars (workers), issue/return movements, loss alerts.

CREATE TABLE stages (
  id             SERIAL PRIMARY KEY,
  name           TEXT          NOT NULL UNIQUE,
  position       INTEGER       NOT NULL UNIQUE,      -- order in the pipeline
  expected_days  INTEGER       CHECK (expected_days IS NULL OR expected_days > 0),
  max_loss_pct   NUMERIC(5,2)  CHECK (max_loss_pct IS NULL OR max_loss_pct >= 0)  -- NULL = no limit
);

-- Default pipeline from the spec. Owners can change limits and days later.
INSERT INTO stages (name, position, expected_days, max_loss_pct) VALUES
  ('Planning',         1, 1, NULL),
  ('Marking',          2, 1, NULL),
  ('Laser Sawing',     3, 2, NULL),
  ('Bruting (Ghat)',   4, 3, 15.00),
  ('Blocking',         5, 2, NULL),
  ('Polishing',        6, 5, 5.00),
  ('Boiling/Cleaning', 7, 1, NULL),
  ('Final Grading',    8, 1, NULL);

CREATE TABLE workers (
  id          SERIAL PRIMARY KEY,
  name        TEXT        NOT NULL,
  grade       TEXT,
  pin_hash    TEXT        NOT NULL,   -- "salt:hash", never the plain PIN
  active      BOOLEAN     NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE packets
  ADD COLUMN current_stage_id INTEGER REFERENCES stages(id),
  ADD COLUMN holder_worker_id INTEGER REFERENCES workers(id),
  ADD COLUMN holder_since     TIMESTAMPTZ;

-- Every issue and return is one row. This is the packet's history.
CREATE TABLE packet_events (
  id               BIGSERIAL PRIMARY KEY,
  packet_id        BIGINT        NOT NULL REFERENCES packets(id),
  event_type       TEXT          NOT NULL CHECK (event_type IN ('issue', 'return')),
  stage_id         INTEGER       NOT NULL REFERENCES stages(id),
  worker_id        INTEGER       NOT NULL REFERENCES workers(id),
  carats_before    NUMERIC(10,3) NOT NULL,   -- weight when issued
  pieces_before    INTEGER       NOT NULL,
  carats_after     NUMERIC(10,3),            -- weight when returned
  pieces_after     INTEGER,
  loss_pct         NUMERIC(6,2),
  alert            BOOLEAN       NOT NULL DEFAULT false,
  alert_reason     TEXT,
  override_reason TEXT,
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX packet_events_packet_idx ON packet_events(packet_id, created_at);
