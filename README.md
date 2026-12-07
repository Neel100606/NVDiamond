# NVDiamond – Packet Tracking

Web app for diamond karkhanas: rough lots, packets with unique barcodes, and tracking.
See [PROCESS.md](PROCESS.md) for the step-by-step build log.

## Stack
- Frontend: Vite + React (`client/`)
- API: Node.js + Express (`server/`)
- Database: PostgreSQL (Docker, `docker-compose.yml`)

## Run locally

Start the database (Docker Desktop must be running):

```powershell
docker compose up -d db
```

Set up and start the API (first time: install, then migrate):

```powershell
cd server
npm install
npm run migrate
npm run dev
```

Start the frontend in a second terminal:

```powershell
cd client
npm install
npm run dev
```

Open http://localhost:5173.

## Tests

```powershell
cd server
npm test
```
