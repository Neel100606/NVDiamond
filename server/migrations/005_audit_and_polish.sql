-- Phase 5: audit trail and owner approval of polished stock.

-- Every important change is written here: lots, packets, karigars, rates,
-- advances, deductions, stage limits, jangads (issue and return), and polish approvals.
CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  action      TEXT        NOT NULL,            -- e.g. jangad.issue, lot.create
  entity      TEXT        NOT NULL,            -- e.g. jangad, lot, worker
  entity_id   TEXT,
  details     JSONB       NOT NULL DEFAULT '{}'::jsonb,
  actor       TEXT        NOT NULL DEFAULT 'system',  -- no login yet, so this is the default
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_created_idx ON audit_log(created_at DESC);
CREATE INDEX audit_log_action_idx ON audit_log(action);

-- Set when the owner approves a packet that finished every stage.
ALTER TABLE packets ADD COLUMN polished_at TIMESTAMPTZ;
