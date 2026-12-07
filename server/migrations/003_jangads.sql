-- Phase 3: jangad (transfer slip). One jangad = one batch of packets moved together
-- between the office and one karigar, in one direction, through one stage.

CREATE SEQUENCE jangad_no_seq START 1;

CREATE TABLE jangads (
  id             SERIAL PRIMARY KEY,
  jangad_no      TEXT          NOT NULL UNIQUE,   -- printed on the slip, e.g. JG-000007
  direction      TEXT          NOT NULL CHECK (direction IN ('issue', 'return')),
  worker_id      INTEGER       NOT NULL REFERENCES workers(id),
  stage_id       INTEGER       NOT NULL REFERENCES stages(id),
  packet_count   INTEGER       NOT NULL CHECK (packet_count > 0),
  total_carats   NUMERIC(10,3) NOT NULL,         -- weight out (issue) or weight in (return)
  total_pieces   INTEGER       NOT NULL,
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT now()
);

ALTER TABLE packet_events
  ADD COLUMN jangad_id INTEGER REFERENCES jangads(id);

CREATE INDEX packet_events_jangad_idx ON packet_events(jangad_id);
