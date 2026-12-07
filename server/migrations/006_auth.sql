-- Phase 6: logins for the owner and managers. Karigars still use their PIN, not a login.

CREATE TABLE users (
  id             SERIAL PRIMARY KEY,
  username       TEXT        NOT NULL UNIQUE,
  password_hash  TEXT        NOT NULL,        -- "salt:hash", never the plain password
  role           TEXT        NOT NULL CHECK (role IN ('owner', 'manager')),
  active         BOOLEAN     NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A session is one logged-in browser. Only a hash of the token is stored.
CREATE TABLE sessions (
  token_hash  TEXT        PRIMARY KEY,
  user_id     INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_idx ON sessions(user_id);
