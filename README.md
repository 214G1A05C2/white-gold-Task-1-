# White & Gold AI Solutions — Task 1: GTA Real Estate Leads API

A REST API built with **Next.js (App Router + TypeScript)**, **Supabase (PostgreSQL)**, and **Zod** for capturing, deduplicating, filtering, and managing Greater Toronto Area real estate leads across website forms, social ads, phone calls, and referrals.

---

## Endpoints Overview

All `/api/*` routes require an `x-api-key` header.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/leads` | Create a new lead or merge a duplicate submission by normalized phone |
| `GET` | `/api/leads` | List leads with `status` / `source` filters and keyset cursor pagination |
| `GET` | `/api/leads/:id` | Retrieve a single lead with its chronological notes |
| `PATCH` | `/api/leads/:id` | Update a lead's `status` (enforcing workflow rules) and/or append a note |

---

## Local Setup

### 1. Prerequisites
- Node.js 20+ and npm
- A free [Supabase](https://supabase.com/) project

### 2. Database Setup (Supabase)
Run the SQL migration in [`supabase/migrations/001_create_leads.sql`](./supabase/migrations/001_create_leads.sql) using the Supabase **SQL Editor** (or Supabase CLI). It creates:
- `lead_status` and `lead_source` enums
- `public.leads` and `public.lead_notes` tables with constraints and `updated_at` trigger
- Composite indexes for filtered keyset pagination
- Row Level Security (RLS) enabled on both tables (direct anon access disabled; the API accesses Supabase server-side with `SUPABASE_SERVICE_ROLE_KEY`)

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
API_KEYS=your-working-api-key
```

### 4. Install Dependencies & Run

```bash
npm install
npm run dev
```

The API will run at `http://localhost:3000`.

### 5. Run Automated Tests & Checks

```bash
npm test          # Vitest unit + API route integration tests
npm run typecheck # TypeScript strict type-checking
npm run lint      # ESLint checks
npm run build     # Production Next.js build check
```

Tests run completely offline using `InMemoryLeadsRepository` for route handler integration tests alongside unit tests for Canadian phone normalization and workflow state transitions.

---

## Example Requests & Responses

Replace `<BASE_URL>` (e.g. `http://localhost:3000` or your Vercel URL) and `<API_KEY>`.

### `POST /api/leads` — Create a lead (`201 Created`)

```bash
curl -X POST "<BASE_URL>/api/leads" \
  -H "Content-Type: application/json" \
  -H "x-api-key: <API_KEY>" \
  -d '{
    "name": "Priya Patel",
    "phone": "(905) 555-0142",
    "email": "Priya.Patel@example.ca",
    "source": "website",
    "budget": 950000,
    "looking_for": "3-bed detached in Brampton",
    "note": "Prefers evening calls after 6 PM"
  }'
```

Response (`201 Created`):
```json
{
  "data": {
    "id": "b7c8e910-4b2a-4c3d-9f11-8b2f1c2d3e4f",
    "name": "Priya Patel",
    "phone": "+19055550142",
    "phone_raw": "(905) 555-0142",
    "email": "priya.patel@example.ca",
    "source": "website",
    "budget": 950000,
    "looking_for": "3-bed detached in Brampton",
    "status": "new",
    "submission_count": 1,
    "last_submitted_at": "2026-12-02T13:00:00.000Z",
    "notes": [
      {
        "id": "a1111111-2222-4333-8444-555555555555",
        "content": "Prefers evening calls after 6 PM",
        "created_at": "2026-12-02T13:00:00.000Z"
      }
    ],
    "created_at": "2026-12-02T13:00:00.000Z",
    "updated_at": "2026-12-02T13:00:00.000Z"
  },
  "duplicate": false,
  "message": "Lead created successfully."
}
```

### `POST /api/leads` — Duplicate phone submitted (`200 OK`)

Submitting `"+1 905-555-0142"` via `"facebook"` matches `+19055550142`, increments `submission_count`, enriches any missing optional fields, and logs a duplicate note instead of creating a second row:

```json
{
  "data": {
    "id": "b7c8e910-4b2a-4c3d-9f11-8b2f1c2d3e4f",
    "phone": "+19055550142",
    "submission_count": 2,
    "notes": [
      {
        "id": "a1111111-2222-4333-8444-555555555555",
        "content": "Prefers evening calls after 6 PM",
        "created_at": "2026-12-02T13:00:00.000Z"
      },
      {
        "id": "c2222222-3333-4444-8555-666666666666",
        "content": "Duplicate submission received via facebook",
        "created_at": "2026-12-02T13:05:00.000Z"
      }
    ]
  },
  "duplicate": true,
  "message": "Duplicate lead matched by phone number; existing record updated and submission logged."
}
```

### `GET /api/leads` — List & Filter (`200 OK`)

```bash
curl "<BASE_URL>/api/leads?status=new&source=website&limit=20" \
  -H "x-api-key: <API_KEY>"
```

Response (`200 OK`):
```json
{
  "data": [ /* array of Lead objects */ ],
  "pagination": {
    "limit": 20,
    "next_cursor": "eyJjcmVhdGVkX2F0IjoiMjAyNi0xMi0wMlQxMzowMDowMFoiLCJpZCI6Ii4uLiJ9",
    "has_more": true,
    "total": 42
  }
}
```

Pass `&cursor=<next_cursor>` to fetch the next page.

### `GET /api/leads/:id` — Single Lead (`200 OK`)

```bash
curl "<BASE_URL>/api/leads/b7c8e910-4b2a-4c3d-9f11-8b2f1c2d3e4f" \
  -H "x-api-key: <API_KEY>"
```

### `PATCH /api/leads/:id` — Update Status & Append Note (`200 OK`)

```bash
curl -X PATCH "<BASE_URL>/api/leads/b7c8e910-4b2a-4c3d-9f11-8b2f1c2d3e4f" \
  -H "Content-Type: application/json" \
  -H "x-api-key: <API_KEY>" \
  -d '{
    "status": "contacted",
    "note": "Spoke with Priya; booking Saturday tour in Bramalea."
  }'
```

### Failure Example (`401` / `400` / `422`)

```bash
curl "<BASE_URL>/api/leads"
```

Response (`401 Unauthorized`):
```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Missing or invalid x-api-key header."
  }
}
```

---

## Design Decisions & Assumptions

### 1. Duplicate Submissions (Deduplication by Normalized Phone)
- **Phone Normalization**: All incoming phone strings are stripped of whitespace/punctuation and normalized to E.164 (`+1XXXXXXXXXX`). Formats like `(416) 555-0199`, `416.555.0199`, `1-416-555-0199`, and `+1 416 555 0199` all resolve to `+14165550199`.
- **Assumption on Phone Validation**: We validate 10-digit North American Numbering Plan (NANP) rules (`[2-9]XX [2-9]XXXXXX`, rejecting N11 codes like `911`, letters, and non-NANP international numbers like `+44...`) rather than maintaining a hardcoded list of Canadian area codes. This avoids falsely rejecting synthetic test numbers (e.g., `555-555-0199`) or newly introduced area codes.
- **Merge Strategy**: Because `phone` is required and unique per contact channel (whereas `email` is optional and sometimes shared by co-buyers), `phone_normalized` has a `UNIQUE` database constraint. When a duplicate arrives, instead of rejecting with `409` (which causes form webhooks to fail/retry) or creating duplicate rows (which causes agents to follow up twice), the API returns `200 OK` with `duplicate: true`, increments `submission_count`, fills in previously null optional fields (`email`, `budget`, `looking_for`) without overwriting agent-verified values, and appends a duplicate submission entry to `lead_notes`. Concurrent inserts hitting Postgres error `23505` automatically fall back to the merge path.

### 2. Allowed vs. Disallowed Status Changes
Leads always start at `status = "new"` (any client-supplied `status` on `POST` is ignored). Transitions follow a forward-only sales funnel:
- `new` → `contacted`, `qualified`, `closed_lost`
- `contacted` → `qualified`, `closed_won`, `closed_lost`
- `qualified` → `closed_won`, `closed_lost`
- `closed_won` → *(terminal)*
- `closed_lost` → *(terminal)*

Skipping directly from `new` to `closed_won` or moving backward (e.g., `closed_won` → `new`) is rejected with `422 INVALID_STATUS_TRANSITION` and a `details.allowed_transitions` payload. Sending the current status alongside a new note is treated as an idempotent no-op so agents can add notes cleanly.

### 3. Error Handling & Authentication
- **API Key Auth**: Every `/api/*` request validates `x-api-key` against comma-separated `API_KEYS` using constant-time SHA-256 comparison (`crypto.timingSafeEqual`). Missing/invalid keys return `401 UNAUTHORIZED`; missing server config fails closed with `500 SERVER_CONFIG_ERROR`.
- **Consistent Error Envelope**: `{ "error": { "code": "...", "message": "...", "details": ... } }` across `400` (`VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_ID`, `INVALID_CURSOR`), `401` (`UNAUTHORIZED`), `404` (`NOT_FOUND`), `422` (`INVALID_STATUS_TRANSITION`), and `500` (`INTERNAL_ERROR`).

### 4. Handling Thousands of Leads (Pagination & Indexing)
- `GET /api/leads` uses **keyset (cursor) pagination** ordered by `(created_at DESC, id DESC)` with a default `limit` of `20` and a hard cap of `100`.
- Unlike `OFFSET` pagination, keyset pagination maintains O(1) index lookup speed at deep pages using composite indexes (`idx_leads_status_source_created_id`, etc.) and prevents duplicate or skipped rows when new leads arrive mid-scroll.
- `lead_notes` is stored in a normalized child table rather than a single mutable text column so agent notes remain append-only and timestamped.

---

## What Was Skipped / Future Improvements
- **Per-agent identity & RBAC**: Adding agent attribution (`created_by` on notes, `assigned_to` on leads) and scoped per-channel/per-agent API keys.
- **Rate limiting**: Adding sliding-window rate limits per API key/IP (e.g., via Upstash Redis) to protect against noisy webhook retries.
- **Strict Canadian area code toggle / `libphonenumber-js`**: Supporting configurable strict regional phone checks or international buyers.
- **Webhook / alert notifications**: Triggering Slack or email notifications to GTA agents when high-budget leads arrive or repeat leads re-submit.
- **Live DB integration tests in CI**: Running tests against a containerized/ephemeral Postgres instance in addition to the fast in-memory repository test suite.

---

## Note on AI Tool Usage
AI coding tools were used to scaffold Next.js route handlers, Zod schemas, Vitest cases, and SQL migration boilerplate. Three specific issues caught and fixed during review:
1. **Cursor pagination `total` mismatch**: Running `{ count: "exact" }` on the same Supabase query that applied the cursor filter caused `pagination.total` to shrink on page 2+ (reflecting remaining items instead of total matching items). Fixed by splitting the filtered `head: true` count query from the cursor-sliced data query.
2. **Cursor timestamp precision**: Re-formatting Postgres `timestamptz` with `Date.toISOString()` truncates microseconds to milliseconds, breaking keyset tie-breakers (`created_at.eq.<ts>`). Fixed by preserving the raw Postgres timestamp string in the base64url cursor (normalizing only `+00:00` to `Z`).
3. **Concurrent duplicate race condition**: Added a database-level `UNIQUE` constraint on `phone_normalized` and `23505` conflict fallback rather than relying solely on check-then-insert application logic.
