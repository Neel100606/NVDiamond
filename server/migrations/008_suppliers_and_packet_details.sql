-- Phase 9: suppliers as their own list, packet details entered by hand,
-- and packets that leave the workplace (sent out or removed) stay in history only.

CREATE TABLE suppliers (
  id          SERIAL PRIMARY KEY,
  name        TEXT        NOT NULL UNIQUE,
  phone       TEXT,
  city        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Turn each supplier name already typed on a lot into a supplier row.
INSERT INTO suppliers (name)
SELECT DISTINCT supplier FROM lots WHERE supplier IS NOT NULL
ON CONFLICT (name) DO NOTHING;

ALTER TABLE lots ADD COLUMN supplier_id INTEGER REFERENCES suppliers(id);
UPDATE lots SET supplier_id = s.id FROM suppliers s WHERE s.name = lots.supplier;

-- Details that the barcode does not carry; typed in by the admin.
ALTER TABLE packets
  ADD COLUMN shape          TEXT,
  ADD COLUMN colour         TEXT,
  ADD COLUMN clarity        TEXT,
  ADD COLUMN packet_note    TEXT,
  ADD COLUMN sent_out_at    TIMESTAMPTZ,
  ADD COLUMN removed_at     TIMESTAMPTZ,
  ADD COLUMN removed_reason TEXT;

CREATE INDEX packets_status_idx ON packets(status);
