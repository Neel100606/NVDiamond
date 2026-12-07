-- Phase 10: one handover process for every move of a packet.
-- Each handover records the packet, who gave it, who received it, and the weight once
-- (the same number is the "before" for the next person). Karigars no longer use a PIN.

CREATE SEQUENCE handover_batch_seq START 1;

CREATE TABLE handovers (
  id           BIGSERIAL PRIMARY KEY,
  batch_no     TEXT          NOT NULL,              -- printed on the slip, e.g. HO-000007
  packet_id    BIGINT        NOT NULL REFERENCES packets(id),
  from_kind    TEXT          NOT NULL CHECK (from_kind IN ('office', 'manager', 'karigar')),
  from_id      INTEGER,                             -- users.id for a manager, workers.id for a karigar
  to_kind      TEXT          NOT NULL CHECK (to_kind IN ('office', 'manager', 'karigar')),
  to_id        INTEGER,
  stage_id     INTEGER       REFERENCES stages(id), -- the work done when a karigar receives
  carats       NUMERIC(10,3) NOT NULL CHECK (carats >= 0),  -- weight at this handover
  pieces       INTEGER       NOT NULL CHECK (pieces >= 0),  -- piece count at this handover
  loss_pct     NUMERIC(6,2),
  alert        BOOLEAN       NOT NULL DEFAULT false,
  alert_reason TEXT,
  override_reason TEXT,
  note         TEXT,
  actor        TEXT          NOT NULL,              -- the admin or manager who recorded it
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX handovers_packet_idx ON handovers(packet_id, created_at, id);
CREATE INDEX handovers_batch_idx ON handovers(batch_no);

-- Karigars no longer need a PIN. Existing PIN hashes stay in the table but are ignored.
ALTER TABLE workers ALTER COLUMN pin_hash DROP NOT NULL;
