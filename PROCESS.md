# NVDiamond – Build Process Log

This file records, step by step, how the NVDiamond packet-tracking website was built.
Each entry says: **what file was worked on**, **which command was run**, **what code was written**, and **which section was finished next**.
Read it top to bottom to understand how the system came together.

Stack: Vite + React (frontend), Node.js + Express (API), PostgreSQL (database), Docker (local database).

---

## Step 1 – Environment check

- **Command:** `node -v`, `npm -v`, `docker --version`
- **Result:** Node v24.1.0, npm 11.5.2, Docker 29.x available. `psql` was not installed, so PostgreSQL runs inside Docker instead.
- **Why:** Docker lets the database run the same way on any machine without a local install.

## Step 2 – Process log created

- **File:** `PROCESS.md` (this file)
- **Why:** Record every step from the start, so the process can be read later for documentation or interview preparation.

## Step 3 – Local PostgreSQL with Docker Compose

- **File:** `docker-compose.yml`
- **Command:** `docker compose up -d db`
- **What it does:** Starts a PostgreSQL 16 container on port 5432 with a volume, so data survives restarts.
- **Why:** One command gives a clean, reproducible database for development.

## Step 4 – Database container started

- **Problem:** `docker compose up -d db` failed with `dockerDesktopLinuxEngine ... cannot find the file`. Docker Desktop was installed but not running.
- **Fix:** Started Docker Desktop from `C:\Users\neelm\AppData\Local\Programs\DockerDesktop\Docker Desktop.exe`, waited until `docker info` succeeded, then ran `docker compose up -d db`.
- **Check:** `docker exec nvdiamond-db pg_isready -U nvdiamond` printed ready.
- **Why:** The app needs a real PostgreSQL server; the Docker container provides one with no local install.

## Step 5 – API server folder created

- **Files:** `server/package.json`, `.gitignore` (root)
- **Command:** `npm install express pg bwip-js cors` (run inside `server/`)
- **What each package does:**
  - `express` – HTTP routes for `/api/...`
  - `pg` – PostgreSQL client
  - `bwip-js` – generates Code 128 barcodes as SVG
  - `cors` – lets the Vite frontend (port 5173) call the API (port 4000)
- **Check:** `bwip-js` produced an SVG string from a test code, so barcode generation works.

## Step 6 – Database connection

- **File:** `server/src/db.js`
- **What it does:** Creates a `pg` connection pool (defaults to the Docker database) and a `withTransaction` helper. The helper commits when the work succeeds and rolls back when it fails, so a half-created packet batch can never be saved.
- **Decision:** DATE columns are returned as plain `YYYY-MM-DD` strings. Without this, JavaScript shifted dates by the timezone offset (a bug found during testing and fixed in this step).

## Step 7 – Database schema (migration)

- **File:** `server/migrations/001_init.sql`
- **Tables created:**
  - `lots` – rough lots (supplier, date, total carats, piece count, rate)
  - `packets` – one row per packet, with a unique `code` (the barcode value), a link to its lot, status, and a `label_printed_at` timestamp
- **Sequence:** `packet_code_seq` feeds the barcode numbers, so codes are never reused, even after a packet is deleted.
- **File:** `server/src/migrate.js` – runs every `.sql` file in order once and records it in `schema_migrations`.
- **Command:** `node src/migrate.js` → output `applied 001_init.sql`.

## Step 8 – Barcode logic

- **File:** `server/src/barcode.js`
- **Code format:** `NV` + 6-digit sequence + 1 Luhn check digit, e.g. `NV0000018`.
- **Functions:**
  - `luhnCheckDigit` – computes the check digit
  - `buildPacketCode(seq)` – builds a code from a sequence number
  - `isValidPacketCode(code)` – rejects typos and wrong formats
  - `barcodeSvg(code)` – Code 128 barcode with the readable code printed underneath
- **Test file:** `server/test/barcode.test.js` (6 tests: check digit, format, 2000 generated codes all validate, one wrong digit rejected, malformed values rejected, overflow rejected).
- **Command:** `node --test test/barcode.test.js` → 6 pass, 0 fail.
- **Mistake found and fixed:** my first expected value (`NV0000017`) was wrong; the correct Luhn check digit for `000001` is 8, so the code is `NV0000018`. The test was corrected to match the algorithm.

## Step 9 – API routes

- **Files:** `server/src/routes/lots.js`, `server/src/routes/packets.js`, `server/src/index.js`
- **Endpoints:**
  - `POST /api/lots` – register a rough lot (validates supplier, carats, piece count)
  - `GET /api/lots` – list lots with carats already used
  - `POST /api/lots/:id/packets` – create packets in one transaction; each gets its own code. Rejects requests that would exceed the lot's total carats (HTTP 409 with the remaining carats).
  - `GET /api/packets` – list packets (`?unlabeled=1` for packets without a printed label)
  - `GET /api/packets/by-code/:code` – look up a scanned code; invalid check digits return 400
  - `GET /api/packets/by-code/:code/label.svg` – barcode image for printing
  - `POST /api/packets/by-code/:code/label-printed` – marks a label as printed
  - `GET /api/health` – server check
- **Smoke test run (curl):**
  - Created a lot of 10 ct, then 2 single packets (2.5 ct each) and 1 mix packet (3 ct) → codes `NV0000018`, `NV0000026`, `NV0000034`.
  - Tried to add 9 ct more to a lot with 2 ct left → rejected with 409 and `remaining_carats: 2`.
  - Looked up `NV0000018` → packet returned. Looked up `NV0000019` and `NV0000012` → rejected as invalid check digits.
  - Barcode SVG returned for `NV0000018`.
- **Problem found:** an old API process kept port 4000, so the fix was not live. Found it with `netstat -ano`, stopped it with `taskkill`, and restarted.

## Step 10 – Frontend (Vite + React)

- **Files:**
  - `client/package.json`, `client/vite.config.js` – Vite dev server on port 5173, with `/api` proxied to port 4000
  - `client/index.html`, `client/src/main.jsx` – entry point with React Router
  - `client/src/api.js` – one place for all API calls
  - `client/src/App.jsx` – top navigation and routes
  - `client/src/pages/LotsPage.jsx` – register a lot, create packets in a lot, list lots
  - `client/src/pages/ScanPage.jsx` – scan box (USB scanners type the code and press Enter) and packet details
  - `client/src/pages/LabelsPage.jsx` – select packets, show barcode labels in a grid, print on A4, mark as printed
  - `client/src/styles.css` – layout and print styles (`@page A4`, hides the menu when printing)
- **Commands:** `npm install react react-dom react-router-dom`, `npm install -D vite @vitejs/plugin-react`, `npx vite build` → build succeeded.

## Step 11 – Browser verification

- **Commands:** started the API (`node src/index.js`) and the frontend (`npx vite --host localhost`), then opened the pages in the built-in browser.
- **Results:**
  - `/` – the lot from the smoke test is shown, with 8.000 of 10.000 ct used.
  - `/labels` – the three packets from the smoke test are listed with their codes.
  - `/scan` – no console errors.

## What is not built yet (next phases)

- Login and roles (Owner, Manager, Worker). Right now anyone with the URL can use the app.
- Issue, return, and handover events with weight recording (Phase 2).
- Stage pipeline and loss-threshold alerts (Phase 2).
- Jangad slips (Phase 3), karigar wages (Phase 4), dashboards and audit reports (Phase 5).
- Packet splitting and merging (lineage tree).
- Voiding and reprinting a label.

<!-- Further steps are appended below as the build continues. -->
