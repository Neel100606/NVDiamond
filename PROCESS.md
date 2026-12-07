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

## Step 12 – First push to GitHub

- **Commit:** `5dcfaec` – "Phase 1: lots, packets, Code 128 barcodes, and label printing" (25 files).
- **Command:** `git push -u origin main` → `main` now tracks `origin/main` on `github.com/Neel100606/NVDiamond`.
- **Note:** The `gh` CLI is not installed, so the push used plain `git` with the remote already configured.

## Docker – what it is and why it is used

- **Problem it solves:** The app needs PostgreSQL. Installing PostgreSQL directly on Windows means installers, service setup, and version differences. Another developer, or the production server, could end up with a different version.
- **What Docker does:** It runs software in a *container*: a sealed package with the exact program, version, and settings. The container runs the same way on any machine.
- **Pieces used here:**
  - *Image* – `postgres:16`, a template downloaded once from Docker Hub.
  - *Container* – `nvdiamond-db`, a running copy of that image.
  - *Volume* – `nvdiamond_nvdiamond_pgdata`, where the database files are stored. It survives when the container is stopped or recreated, so data is kept.
  - *Port mapping* – `5432:5432` makes the database reachable at `localhost:5432` from the Node API.
  - *docker-compose.yml* – a single file describing all of the above, started with one command.
- **Commands used:**
  - `docker compose up -d db` – start the database in the background (the first run downloads the image).
  - `docker exec nvdiamond-db pg_isready -U nvdiamond` – check the database is ready.
- **Why it matters for this website:** The Node API and the database are kept separate. Anyone who clones the repo runs one command and gets the same database, so the schema and data behave the same for everyone.
- **What Docker is not doing (yet):** The API and the Vite frontend run directly on Node, not in containers. Containerizing them is a deployment step to do later, when the app is hosted.

## Step 13 – Phase 2 design

- **Goal:** Track each packet through the pipeline, with issue and return events, weight, piece counts, and loss alerts.
- **Rules decided:**
  - A packet can only be issued to the next stage in order. Skipping a stage needs an override reason.
  - A packet can only be issued if it is not already with a karigar.
  - Issue requires the karigar's PIN, so a packet is never issued to the wrong person by mistake.
  - A return is refused (409) if the weight loss is above the stage's limit, if the weight went up, or if the piece count does not match. The return is saved only after an override reason is given.
  - Every issue and return is one row in `packet_events`. That table is the packet's history.
- **Default pipeline (from the spec):** Planning, Marking, Laser Sawing, Bruting (Ghat, 15% loss limit), Blocking, Polishing (5% loss limit), Boiling/Cleaning, Final Grading.

## Step 14 – Phase 2 database

- **File:** `server/migrations/002_stages_and_movements.sql`
- **Tables:**
  - `stages` – pipeline in order, with `max_loss_pct` and `expected_days`
  - `workers` – karigars, with the PIN stored as a salted hash
  - `packet_events` – one row per issue or return
  - `packets` gains `current_stage_id`, `holder_worker_id`, `holder_since`
- **Command:** `node src/migrate.js` → `applied 002_stages_and_movements.sql`.

## Step 15 – PIN hashing

- **File:** `server/src/pin.js`
- **What it does:** Hashes a PIN with Node's built-in `scrypt` and a random salt. Checks it with `timingSafeEqual`, which avoids leaking information through response timing.
- **Why:** A plain-text PIN in the database would be exposed in any data leak.

## Step 16 – Movement rules

- **File:** `server/src/movements.js`
- **Functions:** `issuePacket` and `returnPacket`. Each runs in one transaction with `SELECT … FOR UPDATE`, so two scans of the same packet at the same moment cannot both succeed.
- **Error type:** `RuleError` carries an HTTP status and extra details (such as the loss percentage and the list of alerts).

## Step 17 – Routes for stages, workers, and movements

- **Files:** `server/src/routes/stages.js`, `server/src/routes/workers.js`, and the new routes in `server/src/routes/packets.js`
- **New endpoints:**
  - `GET /api/stages`, `PATCH /api/stages/:id` (set loss limit or expected days)
  - `GET /api/workers`, `POST /api/workers` (PIN must be 4 to 8 digits; the hash is never returned)
  - `POST /api/packets/by-code/:code/issue`
  - `POST /api/packets/by-code/:code/return`
  - `GET /api/packets/by-code/:code/history`
- **Error handler:** `server/src/index.js` now returns `RuleError` responses with their own status instead of a generic 500.

## Step 18 – Phase 2 API test run

I ran the flow with curl against packet `NV0000018` (2.5 ct):

| # | Action | Expected | Result |
|---|---|---|---|
| 1 | Issue to Ramesh, correct PIN | 201 | 201 |
| 2 | Issue again while with a karigar | 409 | 409 "already with a karigar" |
| 3 | Return at 2.2 ct, 1 piece | 201, 12% loss, no limit at Planning | 201 |
| 4 | Issue with wrong PIN | 401 | 401 "wrong PIN" |
| 5 | Skip to Bruting without override | 409, expected "Marking" | 409 |
| 6–7 | Issue Marking, return at 2.0 ct | 201 | 201 |
| 8 | Issue Bruting using an override | 201 | 201 |
| 9 | Return at 1.5 ct, 25% loss over 15% limit | 409 with alert | 409 "loss 25% is above the Bruting (Ghat) limit of 15.00%" |
| 10 | Same return with override reason | 201, alert saved | 201 |
| 11 | Packet state | in_office, 1.500 ct | in_office, 1.500 ct, Bruting (Ghat) |

- **Problem found during testing:** My first attempt to restart the API used `taskkill /IM node.exe`, which kills every Node process, including the Vite dev server. The permission check blocked that command. I replaced it with a targeted kill of the one process listening on port 4000 (found with `netstat -ano`).

## Step 19 – Frontend for Phase 2

- **Files:**
  - `client/src/pages/MovementsPage.jsx` – scan a packet, issue it to a karigar with a PIN, or return it with weight and pieces. If a rule blocks the step, the reason is shown and an override box appears. The history table is shown underneath, with alert rows highlighted.
  - `client/src/pages/TeamPage.jsx` – add karigars and set each stage's loss limit and expected days.
  - `client/src/api.js`, `client/src/App.jsx`, `client/src/styles.css` – new API calls, navigation, and styles.
- **Commands:** `npx vite build` succeeded. `/movements` and `/team` load in the browser with no console errors.

## Step 20 – Phase 3 design: jangad slips

- **What a jangad is:** the numbered transfer slip (e.g. `JG-000003`) that goes with packets when they move between the office and a karigar. One jangad = one batch of packets moved together, in one direction, at one stage.
- **Rules decided:**
  - Every packet in a jangad goes to the same stage. Mixed stages must be split into two jangads.
  - A return jangad must come from one karigar.
  - A batch is all-or-nothing: if one packet fails a rule, nothing in the batch moves.
  - A single-packet issue or return is now a batch of one, so it also gets a jangad.

## Step 21 – Migration 003

- **File:** `server/migrations/003_jangads.sql`
- **Adds:** a `jangads` table, a `jangad_no_seq` sequence for the printed numbers, and a `jangad_id` column on `packet_events`, so every event points to its slip.
- **Command:** `node src/migrate.js` → `applied 003_jangads.sql`.

## Step 22 – Refactor movements into batches

- **File:** `server/src/movements.js` (rewritten)
- **Change:** `issuePacket` and `returnPacket` became `issueBatch` and `returnBatch`. Each takes a list of packets and runs in one transaction. Each packet is locked with `SELECT … FOR UPDATE` before it is checked.
- **Why:** The old one-packet functions could not produce one slip for many packets. A batch is the same logic run in a loop inside one transaction.
- **Routes updated:** `server/src/routes/packets.js` now calls the batch functions with a single packet.

## Step 23 – Jangad routes

- **File:** `server/src/routes/jangads.js`, mounted in `server/src/index.js`
- **Endpoints:**
  - `GET /api/jangads` – recent jangads
  - `GET /api/jangads/:no` – one jangad with its packets (the printable slip)
  - `POST /api/jangads/issue` – body: `codes`, `worker_id`, `pin`, optional `stage_id` and `override_reason`
  - `POST /api/jangads/return` – body: `items` (`code`, `carats`, `pieces`), optional `override_reason`

## Step 24 – API test run

| # | Action | Expected | Result |
|---|---|---|---|
| A | Issue NV0000026 and NV0000034 together | One jangad, 201 | JG-000001, 2 packets, 5.500 ct |
| B | Issue a batch where one packet is already out | 409, nothing moves | 409 "already with a karigar" |
| C | Return both packets, no problems | One jangad | JG-000002, 5.300 ct |
| E | Return with a piece-count mismatch | 409, problem listed | 409 "NV0000034: piece count 3 does not match 4 issued" |
| F | Same return with an override reason | 201 | 201, JG-000004 |
| G | Slip view of JG-000003 | Packets listed with weights | Listed correctly |

## Step 25 – Frontend: jangad page

- **File:** `client/src/pages/JangadPage.jsx`
- **What it does:**
  - Scan several packets into one list, then issue or return them in one step.
  - In return mode, the carats and pieces can be edited per packet.
  - An override box appears when the server refuses the batch, and the override applies to the whole jangad.
  - After saving, the numbered slip appears for printing. Recent jangads can be reopened.
- **Printing:** `styles.css` has a print rule that hides the menu and forms and prints only the slip on A4, with signature lines at the bottom.
- **Commands:** `npx vite build` succeeded. `/jangads` loads in the browser with no console errors.

## Step 26 – Phase 4 design: karigar wages

- **Pay basis:** each stage has a rate per carat or per piece. Rates can have carat-size bands (for example, 0 to 1 ct at one rate, 1 ct and above at another).
- **When pay is recorded:** when a packet is returned. The earning is written at that moment with the rate in force, so a later rate change does not change past pay.
- **Quantity:** carats use the weight returned (the processing weight). Pieces use the piece count returned.
- **Payroll month:** Indian time (Asia/Kolkata), so a return at 1 a.m. IST is not counted in the previous month.
- **No rate:** the return still goes through, and the packet and stage are listed in `missing_rates` in the response. No earning is recorded for it.
- **Net pay:** earnings minus advances minus deductions, for one calendar month.

## Step 27 – Migration 004

- **File:** `server/migrations/004_wages.sql`
- **Tables:**
  - `wage_rates` – stage, basis, carat band, rate, effective date
  - `earnings` – one row per return, unique on the packet event, so no return is paid twice
  - `advances` and `deductions` – per karigar, with the month they belong to
- **Command:** `node src/migrate.js` → `applied 004_wages.sql`.

## Step 28 – Wage rules and earning hook

- **Files:** `server/src/wages.js` (new), `server/src/movements.js` (edited)
- **Rate lookup:** the latest rate with an effective date on or before today, where the weight falls in the band (min ≤ carats < max).
- **Hook:** `returnBatch` now records an earning for each returned packet inside the same transaction. If the earning fails, the return fails too.

## Step 29 – Wage API

- **File:** `server/src/routes/wages.js`, mounted at `/api/wages`
- **Endpoints:**
  - `GET /api/wages/rates`, `POST /api/wages/rates` – rate card
  - `POST /api/wages/advances`, `POST /api/wages/deductions` – money given to or taken from a karigar
  - `GET /api/wages/payroll?month=YYYY-MM` – all karigars for a month, with net payable
  - `GET /api/wages/payroll/:workerId?month=YYYY-MM` – one payslip with each line

## Step 30 – API test run

- **Setup:** rate Laser Sawing at Rs 200 per carat (band 0 and above); advance Rs 1,000; deduction Rs 100.
- **Test:** issued NV0000026 and NV0000034 to Laser Sawing, then returned them at 2.4 ct and 2.0 ct.
- **Result:**
  - NV0000026: 2.400 ct × 200 = Rs 480.00
  - NV0000034: 2.000 ct × 200 = Rs 400.00
  - Earnings Rs 880, advances Rs 1,000, deductions Rs 100, net **−Rs 220**. The advance is larger than the month's earnings, so the balance shows as negative.
- **Note:** the first return attempt was refused with a piece-count mismatch. NV0000034 had been returned with 3 pieces in Phase 3, so 4 pieces was correctly rejected. The retry used 3 pieces.

## Step 31 – Frontend: payroll page

- **File:** `client/src/pages/PayrollPage.jsx`
- **What it does:**
  - Month picker with a payroll table and totals
  - Payslip view for one karigar, with earnings, advances, and deductions, and a print button
  - Rate card table and a form to add a rate
  - Form to record an advance or a deduction
- **Commands:** `npx vite build` succeeded. `/payroll` loads in the browser with no console errors.

## Not in Phase 4 (deferred)

- **Jobwork bills for external units.** Billing outside units needs their own rates, GST, and invoice numbers, so it is a separate piece of work.
- **Carry-forward of a negative balance** into the next month.
- **Showing `missing_rates`** on the jangad page. The API returns it, but the page does not display it yet.

## Step 32 – Phase 5 design: dashboards, audit trail, polish approval

- **Dashboard (owner):** rough stock, packets with karigars and in the office, polished stock, yield, work in progress per karigar, overdue packets, packets at each stage, and average turnaround per karigar.
- **Work in progress value:** carats × the lot's purchase rate. This is a valuation estimate, not an accounting figure.
- **Overdue:** a packet is overdue when it has been with a karigar longer than its stage's `expected_days`. This closes the gap left in Phase 2, where the field was stored but not used.
- **Turnaround:** average days from each issue to its matching return, per karigar.
- **Yield:** polished carats ÷ all rough carats bought, as a percentage. It is only meaningful once the owner has approved some packets as polished.
- **Polish approval:** the owner scans a packet that has passed the final stage and is in the office. The packet is then marked as polished stock.
- **Audit trail:** one row for each lot, packet batch, karigar, stage-limit change, rate, advance, deduction, jangad issue and return, and polish approval.
- **Actor:** every row says `system`, because there is no login yet. Real user names come with the login work.

## Step 33 – Migration 005

- **File:** `server/migrations/005_audit_and_polish.sql`
- **Adds:** an `audit_log` table (action, entity, entity id, details as JSON, actor, time), and a `polished_at` column on `packets`.
- **Command:** `node src/migrate.js` → `applied 005_audit_and_polish.sql`.

## Step 34 – Audit helper and audit calls

- **File:** `server/src/audit.js` (new). `audit(client, {...})` writes one row. When it is given a transaction client, the row is saved or rolled back with the change it records.
- **Where it is called:** lot create and packet create (`routes/lots.js`), karigar create (`routes/workers.js`), stage-limit update (`routes/stages.js`), rate, advance and deduction (`routes/wages.js`), jangad issue and return (`movements.js`, inside the same transaction).
- **Not yet logged:** label printing and the single-packet lookups. Lookups are not changes, so they are not logged.

## Step 35 – Dashboard and polish API

- **File:** `server/src/routes/dashboard.js`
- **Endpoints:**
  - `GET /api/dashboard` – one call with every number on the page. The queries run in parallel with `Promise.all`.
  - `POST /api/dashboard/polish/:code` – approve a finished packet. It is refused (409) unless the packet is at the final stage, in the office, and not already polished. The check and update happen in one `UPDATE` statement.
- **Audit route:** `server/src/routes/audit.js` – `GET /api/audit`, newest first, with optional `action` and `entity` filters.

## Step 36 – API test run

- **Dashboard:** with NV0000026 out to Ramesh, the work in progress showed 2.400 ct valued at Rs 2,880 (2.4 ct × Rs 1,200 purchase rate).
- **Polish refused:** NV0000034 was not at the final stage, so the request returned 409 with a clear message.
- **Overdue:** I moved NV0000026's issue time back 10 days. Bruting allows 3 days, so it appeared as overdue with 10 days out. I then restored the time, and the overdue list was empty again.
- **Polish approved:** a test packet (NV0000042, 1 ct) at the final stage was approved (200). A second approval was refused (409). Yield then showed 1 ct out of 11 ct rough, 9.09%.
- **Audit:** the polish approval and the jangad issue both appear.
- **Test data:** the overdue check and the polish test changed the development database directly. NV0000042 and its 1 ct lot ("Polish test") remain in it as test data.

## Step 37 – Frontend: dashboard and audit pages

- **Files:** `client/src/pages/DashboardPage.jsx` (new, now the home page), `client/src/pages/AuditPage.jsx` (new). The lots page moved to `/lots`.
- **Commands:** `npx vite build` succeeded. `/` and `/audit` load in the browser with no console errors.

## Step 38 – Phase 6 design: login and roles

- **Who logs in:** the owner and managers, with a username and password. Karigars still confirm with their PIN at the station, so they have no login.
- **Roles:**
  - **Owner:** everything.
  - **Manager:** packet scans, issue and return, jangad slips, and the stage and packet lists. Managers cannot see purchase rates, dashboard values, audit, payroll, rates, advances, deductions, team or logins, label printing, or stage limits.
- **Not built yet:** managers only see their own assigned workers and packets (the spec asks for this). Right now a manager can see every packet.
- **Sessions:** a random token in an HttpOnly cookie. Only a hash of the token is stored in the database. Sessions last 12 hours and end on log out.
- **Brute-force protection:** five wrong passwords for one username locks it for 15 minutes.
- **Audit actor:** the audit log now records the logged-in username. Before this, every row said `system`.

## Step 39 – Migration 006

- **File:** `server/migrations/006_auth.sql`
- **Tables:** `users` (username, password hash, role, active) and `sessions` (token hash, user, expiry).
- **Command:** `node src/migrate.js` → `applied 006_auth.sql`.

## Step 40 – Auth code

- **Files:**
  - `server/src/auth.js` – session create, read, and delete; the cookie helpers; `authenticate` (finds the user for each request); `policy` (the owner-only list).
  - `server/src/routes/auth.js` – `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
  - `server/src/routes/users.js` – `GET` and `POST /api/users` (owner only).
  - `server/src/create-user.js` – makes the first owner from the command line.
- **Reused:** the scrypt password hashing from `pin.js`, so passwords are hashed the same way as PINs.
- **Request context:** `AsyncLocalStorage` holds the logged-in user during each request, so the audit code can read it without passing it through every function.
- **Policy:** `index.js` puts `authenticate` and `policy` in front of every `/api` route, except `/api/health` and `/api/auth/*`. The owner-only list in `auth.js` is the one place to change who can do what.

## Step 41 – Creating the first owner

- **Command (PowerShell):**

  ```powershell
  cd "C:\Users\neelm\OneDrive\Desktop\Projectssss\NVDiamond\server"
  $env:NVD_PASSWORD = "your-password-here"
  node src/create-user.js owner your-username
  Remove-Item Env:NVD_PASSWORD
  ```

- **Why an environment variable:** the password does not go into the command history or onto the screen.
- **Result in testing:** created `admin` as owner.

## Step 42 – API test run

| # | Check | Expected | Result |
|---|---|---|---|
| 1 | Request with no login | 401 | 401 |
| 2 | Wrong password | 401 | 401 |
| 3 | Owner login, then `/me` | 200 with role owner | 200, owner |
| 4 | Owner creates a manager | 201 | 201 |
| 5 | Manager opens dashboard | 403 | 403 |
| 6 | Manager opens payroll | 403 | 403 |
| 7 | Manager opens lots | 403 | 403 |
| 8 | Manager lists packets | 200 | 200 |
| 9 | Manager issues a jangad with the karigar's PIN | 201 | 201 |
| 10 | Manager creates a karigar | 403 | 403 |
| 11 | Audit rows show who acted | username | `jangad.issue` by `ravi`, `auth.login` by `ravi`, `user.create` by `admin` |
| 12 | After logout, `/me` | 401 | 401 |

## Step 43 – Frontend: login and roles

- **Files:**
  - `client/src/pages/LoginPage.jsx` (new)
  - `client/src/App.jsx` – checks the session on load, shows the login page when there is none, shows only the links each role may use, and sends managers away from owner pages. A 401 from any request returns the user to the login page.
  - `client/src/pages/TeamPage.jsx` – a section to create manager or owner logins
  - `client/src/api.js` – login, logout, `me`, users, and the 401 event
- **Browser check:** the owner signed in and saw the full dashboard. The manager signed in and landed on the movements page.
- **Build:** `npx vite build` succeeded.

## Step 44 – Phase 7 design: manager scope

- **Owner assigns:** packets to a manager (`POST /api/assignments`), and karigars to a manager (`PATCH /api/workers/:id`). Only packets in the office and not polished can be assigned.
- **Manager accepts:** a packet given to them must be accepted (`POST /api/packets/by-code/:code/accept`) before they can issue or return it. This follows the spec's rule that a manager must verify and accept a packet before it enters their custody.
- **Manager sees:** only their own packets, their own karigars, and the jangads for their karigars. A packet that is not theirs returns 404, so a manager cannot tell it exists.
- **Manager cannot:** assign packets or karigars, change karigar assignments, or act on a packet or karigar outside their scope. The owner is never limited.
- **Owner remains unrestricted:** the owner's existing flows are unchanged.

## Step 45 – Migration 007

- **File:** `server/migrations/007_manager_scope.sql`
- **Adds:** `packets.manager_id`, `packets.manager_accepted_at`, and `workers.manager_id`, with indexes on both.
- **Existing data:** nothing is assigned, so existing packets and karigars are owner-only until the owner assigns them.
- **Command:** `node src/migrate.js` → `applied 007_manager_scope.sql`.

## Step 46 – Scope checks

- **Files:**
  - `server/src/scope.js` (new) – `checkPackets` (403 if not assigned to this manager, 409 if not accepted) and `checkWorker` (403 if the karigar is not theirs). Both pass straight through for the owner.
  - `server/src/routes/packets.js` (rewritten) – lists and lookups are filtered for managers, and issue and return call the checks first.
  - `server/src/routes/jangads.js` – the list and slip are filtered, and issue and return call the checks.
  - `server/src/routes/workers.js` – managers see only their karigars. `PATCH` lets the owner assign a karigar to a manager.
  - `server/src/routes/assignments.js` (new) – the owner's packet assignment, with an audit entry.
- **Policy:** `auth.js` now blocks managers from `/api/assignments` and from `PATCH /api/workers`.
- **Design choice:** the checks run before the movement, and the movement code is unchanged. Both the single-packet and batch routes use the same checks.

## Step 47 – API test run

- **Setup:** Ramesh (karigar 1) was assigned to ravi. Suresh (karigar 2) was created with no manager. Packet NV0000059 was created and assigned to ravi.

| # | Check | Expected | Result |
|---|---|---|---|
| 1 | Owner assigns a packet that is already with a karigar | 409 | 409 (NV0000034 was out with Ramesh) |
| 2 | Manager lists packets | Only assigned packets | Only NV0000059 |
| 3 | Manager issues before accepting | 409 | 409 "accept it first" |
| 4 | Manager accepts | 200 | 200 |
| 5 | Manager accepts again | 409 | 409 |
| 6 | Manager issues to Suresh (not theirs) | 403 | 403 "karigar is not assigned to you" |
| 7 | Manager issues to Ramesh (theirs) | 201 | 201 |
| 8 | Manager looks up a packet not theirs | 404 | 404 |
| 9 | Manager issues a packet not theirs in a jangad | 403 | 403 |
| 10 | Manager lists karigars | Only Ramesh | Only Ramesh |
| 11 | Manager lists jangads | Only their karigars' slips | Only Ramesh's slips |
| 12 | Manager reassigns a karigar | 403 | 403 |
| 13 | Manager assigns a packet | 403 | 403 |
| 14 | Owner lists packets | All | 4 at that point |
| 15 | Audit log actors | Owner, and manager for their own actions | `packet.assign` by admin, `packet.accept` and `jangad.issue` by ravi |

- **Test issues found:** the first run's lot creation was fine, but my script read the wrong value for the new packet code. The API was not at fault. It was re-run with the correct code.

## Step 48 – Frontend: assignments and accept

- **Files:**
  - `client/src/pages/TeamPage.jsx` – a table to assign each karigar to a manager, and a form to give packets (by code) to a manager.
  - `client/src/pages/MovementsPage.jsx` – when a manager scans a packet that was given to them but not yet accepted, an **Accept packet** box appears.
  - `client/src/App.jsx` – passes the logged-in user to the movements page.
  - `client/src/api.js` and `client/src/styles.css` – the new calls and styles.
- **Browser check:** signed in as the manager, scanned NV0000067 (given to them, not accepted), and the accept box appeared.
- **Known gap:** the issue form still shows above the accept box. The server refuses the issue until the packet is accepted, so nothing is moved, but the form could be hidden until acceptance.
- **Build:** `npx vite build` succeeded.

## Step 49 – Finishing items and hosting preparation

- **Issue form hidden until accepted:** a manager scanning a packet that was given to them but not accepted now sees only the accept box. The server already refused the issue; the form is now hidden too.
- **Change password:** `POST /api/auth/password` (needs the current password; ends the user's other sessions) and a page at `/password`, linked from the user name in the header.
  - **Bug found and fixed:** the first version used a helper that was never defined in the route file, so the request returned 500 after the password had already changed. The helper was added and the test was re-run.
  - **Test result:** wrong current password → 401; correct change → 200; the old password stops working and the new one works; another device's session ends, while the device that changed it stays signed in.
- **Secure cookie:** when `NODE_ENV=production`, the session cookie is marked `Secure` (sent only over HTTPS).
- **Hosting settings (no change in local behaviour):**
  - `DATABASE_SSL=true` turns on SSL for a hosted database such as Neon.
  - `CORS_ORIGIN` sets the allowed frontend address on a host. It defaults to `http://localhost:5173`.
  - `trust proxy` is set so that Render's HTTPS proxy is recognised.
- **Frontend routing file:** `client/vercel.json` sends `/api/*` to the Render API and all other pages to `index.html`. The Render address is a placeholder until the API is deployed.

## What is not built yet

- Managers do not yet see a "my packets" list of accepted packets on their own page.
- Jobwork bills for external units.
- Carry-forward of negative payroll balances.
- Packet splitting and merging (the parent-child lineage tree).
- Voiding and reprinting a label.
- Printing checks on real A4 paper.
- HTTPS and a secure cookie flag, needed before the app is hosted on the internet.
