-- Phase 1: rough lots and packets.

CREATE TABLE lots (
  id              SERIAL PRIMARY KEY,
  supplier        TEXT         NOT NULL,
  purchase_date   DATE         NOT NULL DEFAULT CURRENT_DATE,
  total_carats    NUMERIC(10,3) NOT NULL CHECK (total_carats > 0),
  piece_count     INTEGER      NOT NULL CHECK (piece_count > 0),
  purchase_rate   NUMERIC(12,2),
  notes           TEXT,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Sequence that feeds packet barcode numbers. Never reset, so codes never repeat.
CREATE SEQUENCE packet_code_seq START 1;

CREATE TABLE packets (
  id                BIGSERIAL PRIMARY KEY,
  code              TEXT          NOT NULL UNIQUE,  -- the value printed on the barcode
  lot_id            INTEGER       NOT NULL REFERENCES lots(id),
  parent_id         BIGINT        REFERENCES packets(id),  -- set when a packet is split (later phase)
  kind              TEXT          NOT NULL CHECK (kind IN ('single', 'mix')),
  pieces            INTEGER       NOT NULL DEFAULT 1 CHECK (pieces > 0),
  carats            NUMERIC(10,3) NOT NULL CHECK (carats >= 0),
  status            TEXT          NOT NULL DEFAULT 'in_office',
  label_printed_at  TIMESTAMPTZ,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX packets_lot_id_idx ON packets(lot_id);
