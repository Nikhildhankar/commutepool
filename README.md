# CommutePool

Verified, community-scoped recurring commute carpooling for campuses and workplaces (starting with the Raipur / Bhilai / Chhattisgarh corridor).

## Architecture

```mermaid
flowchart LR
  FE["React (JSX) + Vite + Tailwind v4 + MapLibre GL JS"] -->|/api| API["FastAPI + Pydantic v2"]
  API --> DB["PostgreSQL 16 + PostGIS"]
  API --> OSRM["Self-hosted OSRM (MLD)"]
  WORKER["APScheduler Worker (60-day rides, expiry, email outbox)"] --> DB
```

- **Pure domain core:** `backend/app/geo/` and `backend/app/scoring/` import zero web or database frameworks and are verified with Hypothesis property tests.
- **Two-stage matching:** PostGIS Stage 1 corridor & direction filter (`<=10` candidates) → OSRM Stage 2 (`<=20` routing calls/search) evaluating *Door pickup* vs *Meet on route*.
- **Atomic capacity:** `accept_booking_group` locks `rides` rows in ascending `ride.id` order (`FOR UPDATE`) and computes `seats_total - COUNT(accepted)`.
- **Privacy:** ~300 m deterministic grid snapping, 500 m route-end trimming, and contact/plate/exact-point reveal only for accepted bookings until 24h after the ride.

## Local Development (Hybrid)

1. **Prepare OSRM Chhattisgarh extract (one-time):**
   ```bash
   ./scripts/prepare-osrm.sh
   ```
2. **Start PostGIS + OSRM in Docker:**
   ```bash
   cp .env.example .env
   docker compose up -d
   ```
3. **Run backend migrations, optional demo seed & API:**
   ```bash
   cd backend
   .venv/bin/alembic upgrade head
   .venv/bin/python -m app.jobs.seed_demo   # optional [DEMO] data
   .venv/bin/uvicorn app.main:app --reload
   ```
4. **Run frontend:**
   ```bash
   cd frontend
   npm run dev
   ```

To run everything in containers: `docker compose --profile full up --build`.

## Verification

```bash
cd backend && .venv/bin/ruff check . && .venv/bin/pytest -v
cd frontend && npm run lint && npm test -- --run && npm run build
```
