
# QMS Copilot

An AI-assisted complaint intake system for pharmaceutical quality assurance. Upload a customer complaint (PDF or pasted text) and the AI Copilot extracts structured data, runs a risk assessment, and populates a complaint form — with every AI suggestion and manual edit tracked in a full audit trail.

Built with TanStack Start, React, Supabase, and Groq.

---

## Features

- **Two-panel workflow** — structured complaint form on the left, AI chat copilot on the right
- **PDF & text extraction** — upload a complaint PDF or paste raw text/email; the AI extracts 13+ structured fields (customer, product, batch, dates, quantities, category, description)
- **AI risk assessment** — automatically suggests severity (High/Medium/Low), next action, and a reasoned risk narrative covering patient safety, product quality, and scope
- **Conversational corrections** — chat with the copilot to patch specific fields ("the batch number is X") without re-extracting the whole record; only changed fields are updated
- **Full audit trail** — every field change is logged with old value → new value and whether it came from the AI or a manual edit
- **Secure document storage** — uploaded PDFs are stored privately in Supabase Storage, accessed via short-lived signed URLs
- **Status tracking** — complaints move through `pending_triage` → `ready_to_commit` → `committed`

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TanStack Start, TanStack Router, Tailwind CSS |
| UI Components | shadcn/ui (Radix primitives) |
| Backend | TanStack Start server functions (server-only execution) |
| Database | Supabase (PostgreSQL) |
| Auth/Storage | Supabase Auth + Storage (private buckets, signed URLs) |
| AI | Groq (Llama models, tool-use/function calling) |
| PDF parsing | pdf-parse (server-side text extraction) |
| Package manager | Bun |

---

## Getting Started

### Prerequisites

- [Bun](https://bun.sh) installed
- A [Supabase](https://supabase.com) project
- A [Groq](https://console.groq.com) API key

### 1. Clone and install

```bash
git clone https://github.com/sohakousar/qms-copilot.git
cd qms-copilot
bun install
```

### 2. Set up environment variables

Create a `.env` file in the project root (never commit this — it's already in `.gitignore`):

```dotenv
SUPABASE_PROJECT_ID="your-project-id"
SUPABASE_URL="https://your-project-id.supabase.co"
SUPABASE_PUBLISHABLE_KEY="your-anon-key"
SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"

VITE_SUPABASE_PROJECT_ID="your-project-id"
VITE_SUPABASE_URL="https://your-project-id.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="your-anon-key"

GROQ_API_KEY="your-groq-api-key"
```

Get your Supabase values from **Project Settings → API** in your Supabase dashboard. Get your Groq key from **console.groq.com → API Keys**.

### 3. Set up the database

Run the migrations in `supabase/migrations/` against your Supabase project via the **SQL Editor** in the Supabase dashboard (paste each file's contents and run in order).

This creates:
- `complaints` — the main complaint record
- `audit_log` — field-level change history (AI vs. user attribution)
- `chat_messages` — persisted copilot conversation per complaint

### 4. Create the storage bucket

In Supabase Storage, create a **private** bucket named exactly `complaint-documents`. The migration SQL includes the access policies for this bucket, so it must match this name.

### 5. Run the app

```bash
bun run dev
```

Open the local URL it prints in your browser.

---

## Project Structure

```
src/
├── components/
│   ├── ai-copilot.tsx          # Chat panel UI
│   ├── complaint-form.tsx      # Main form panel
│   ├── audit-history.tsx       # Collapsible change history panel
│   ├── normalized-select.tsx   # Dropdown with AI-value normalization
│   └── normalized-date.tsx     # Date field with normalization
├── lib/
│   ├── complaint-ai.server.ts       # Server-side Groq extraction logic
│   ├── complaint-ai.functions.ts    # extractComplaint / chatPatch server functions
│   ├── complaint-store.ts           # Supabase read/write helpers
│   ├── date-normalize.ts            # Date parsing/normalization
│   └── select-options.ts            # Dropdown option definitions + synonym mapping
├── integrations/supabase/
│   ├── client.ts                    # Browser Supabase client
│   ├── client.server.ts             # Server Supabase client (service role)
│   └── types.ts                     # Generated database types
└── routes/
    └── index.tsx                    # Main app route
supabase/
└── migrations/                      # SQL schema, RLS policies, storage policies
```

---

## How Extraction Works

1. User uploads a PDF or pastes text into the AI Copilot panel
2. If a PDF, server-side `pdf-parse` extracts raw text first (Groq doesn't accept PDF files directly)
3. The extracted text is sent to Groq with a strict tool-use schema covering all complaint fields
4. A second Groq call generates the risk assessment (severity, next action, reasoning) grounded in the extracted data
5. Extracted fields are written to the `complaints` table; each field change is logged to `audit_log` with `changed_by = 'ai'`
6. Subsequent chat corrections send only a diff (changed fields) back to the form, logged with `changed_by = 'user'`

---

## Security Notes

- `GROQ_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are read only in server-side files (`*.server.ts`) — never exposed to the browser bundle
- Uploaded PDFs are stored in a **private** bucket, accessed only via short-lived signed URLs
- Row Level Security (RLS) is enabled on all tables; current policies allow full access to `authenticated` and `anon` roles for development — **tighten this before any public/production deployment**

---

## Known Limitations / Next Steps

- No per-user/per-org access scoping yet — any authenticated user can see all complaints
- Risk assessment is a general LLM judgment, not grounded in actual SOP/quality manual text (RAG integration would strengthen this for real audit use)
- Anonymous (`anon`) role currently has full read/write access — intended for development only

---

## License

Private project — not licensed for redistribution.
