-- Phase 7: managers see only what the owner assigned to them.
-- Owner assigns packets to a manager; the manager accepts them; the owner assigns karigars to a manager.

ALTER TABLE packets
  ADD COLUMN manager_id          INTEGER REFERENCES users(id),
  ADD COLUMN manager_accepted_at TIMESTAMPTZ;

ALTER TABLE workers
  ADD COLUMN manager_id INTEGER REFERENCES users(id);

CREATE INDEX packets_manager_idx ON packets(manager_id);
CREATE INDEX workers_manager_idx ON workers(manager_id);
