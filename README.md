# CREATIVEFLOW

> **Multi-User AI Creative Studio powered by the official fal Agent SDK & Direct fal.ai Endpoints**
>
> CREATIVEFLOW is a full-stack, Luma-inspired AI creative production studio (`Boards` + `Ideas` Masonry gallery + Floating Bottom Composer) for directing and generating images and videos from natural-language prompts, multi-turn clarifications, structured production plans, and reusable visual references—persisted per user in SQLite and protected by signed HTTP-only session authentication.

---

## Live Demo & Repository

- **Shared App URL (AI Studio / Cloud Run)**: `https://ais-pre-r4q6b4julorjzhglfiqfwy-978025459513.asia-southeast1.run.app`
- **Development App URL**: `https://ais-dev-r4q6b4julorjzhglfiqfwy-978025459513.asia-southeast1.run.app`
- **Reference Vercel Deployment**: `https://creativeflow-ai-five.vercel.app/`
- **GitHub Repository**: `https://github.com/kowshik568/creativeflow-ai`

---

## Product Objective

Creative professionals rarely get production-ready images or video from a single blind prompt. CREATIVEFLOW pairs a calm, canvas-first **Boards & Ideas** studio with an iterative **director-and-agent workflow**:
1. Pick a generation mode (`Image` or `Video`), frame ratio (`16:9`, `9:16`, or `1:1`), and up to 4 visual references in the floating dark-glass composer.
2. See instant optimistic aspect-ratio-matched shimmering cards while the agent plans, asks clarifying creative questions (`fal.on_ambiguity="ask"`), or streams live generation progress over Server-Sent Events (SSE).
3. Organize work into persistent **Boards** and inspect every generated frame across all boards inside the **Ideas** Masonry gallery—bookmarking favorites, reusing stills (`fal.input_artifact`), or downloading via the same-origin proxy.

---

## Implemented Features & Scope

### Implemented (Production-Ready)
- **Server-Side SQLite Persistence & Multi-User Isolation (`node:sqlite` + WAL Mode)**:
  - Normalized relational tables (`users`, `boards`, `messages`, `assets`) with foreign keys and automatic `ON DELETE CASCADE` stored in `data/creativeflow.db` (configurable via `DATABASE_PATH`).
  - Strict `user_id` ownership verification on every endpoint (`/api/boards*`, `/api/assets*`, `/api/agent/stream`, `/api/agent/plan/run`, `/api/agent/answer`), returning `404` for cross-user access attempts.
- **Authentication & Self-Service Sign Up**: Signed `HttpOnly` session cookie auth (`POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/setup`, `POST /api/auth/logout`, `GET /api/auth/me`) gating every `/api/agent/*`, `/api/media/*`, `/api/boards*`, and `/api/assets*` route. Both `EVALUATOR_EMAIL`/`EVALUATOR_PASSWORD` and SQLite-persisted registered creator accounts (`scrypt`-hashed credentials) are supported.
- **Luma-Inspired Boards & Ideas Studio UI**:
  - **Minimal Left Rail**: Streamlined `Boards` and `Ideas` views, `+ New board` CTA, searchable board list, workspace settings, and authenticated profile/sign-out controls.
  - **Floating Bottom Composer**: Dark-glass prompt dock (`backdrop-blur-xl`) with `Image`/`Video` toggle, `16:9` / `9:16` / `1:1` aspect ratio selector, reference uploads, and live stage status.
  - **Ideas Masonry Gallery**: Responsive Masonry & List views across all boards with `All`, `Images`, `Videos`, and `Saved` filters, instant search, lightbox preview, jump-to-board, bookmark persistence (`PATCH /api/assets/:id`), and deletion (`DELETE /api/assets/:id`).
  - **Optimistic Shimmer Feedback**: Immediate aspect-ratio-matched shimmering placeholder cards appear while images or videos are generating.
- **3-Tier Media Router (`fal Agent` -> `fal Direct` -> `Pollinations Free Fallback`) + Session BYOK**:
  - **Primary (`Connected · fal Agent`)**: Uses `@fal-ai/client@1.11.0-alpha.4` (`agent.stream`, `agent.responses.{retrieve, stream, answer, cancel}`, `agent.plans.run`, `agent.conversations.list`) when `FAL_KEY` (or the user's session key) has `AGENT` preset permissions.
  - **Tier 2 (`Connected · fal Direct Mode`)**: When `/api/agent/health` or `/api/agent/stream` encounters `HTTP 403` (`INSUFFICIENT_PERMISSIONS` from a standard non-`AGENT` fal key), server routes automatically generate real images (`fal-ai/flux/schnell`, `fal-ai/flux/dev/image-to-image`) and real videos (`fal-ai/minimax/video-01`, `fal-ai/kling-video/v1.6/standard/image-to-video`) via `@fal-ai/client` (`client.subscribe`) respecting the selected aspect ratio.
  - **Tier 3 (`Free Fallback · Pollinations FLUX`)**: When `fal.ai` returns `HTTP 403` (exhausted balance / locked account) and `POLLINATIONS_API_KEY` is configured on the server, image prompts automatically fall back to `https://gen.pollinations.ai/image/{prompt}?model=flux&width={w}&height={h}`, store the validated image bytes in SQLite (`local_media`), serve them privately via `GET /api/media/local/:id`, and transparently badge every generated result with `Free Fallback · Pollinations FLUX`. Video requests honestly report exhausted credits (no fake video).
  - **Session-Only BYOK (`POST/DELETE /api/auth/fal-key`)**: In **Connection settings**, evaluators can enter their own funded `fal.ai` API key. It is stored strictly in server memory keyed to a SHA-256 fingerprint of their signed session cookie (never in `localStorage`, SQLite, or logs; never returned to the browser; immediately cleared on logout).
- **3 Real-Asset Studio Workflows & 10 Creative Skills**: Pre-structured starter cards (`Product Photo -> Promo Video`, `Multi-Step Ad Campaign`, `Studio Portrait Refresh`) plus full guided workflow templates and scene-level workspace controls.
- **Automated Verification Suite**: **Unit and HTTP integration tests** (`node:test`) covering SQLite schema/WAL/isolation, 3-tier fal/Pollinations routing, session-only BYOK isolation, local media auth/download, auth/registration, CSRF origin checks, SSRF/upload hardening, SSE framing, and local settings preferences.

### Intentionally Postponed (P2)
- **Team Sharing & RBAC Workspaces**: Boards and assets are strictly private per authenticated user account (`user_id` isolation); shared team workspaces and role invitations are outside current scope.
- **Background Job Webhooks**: Long-running video generations stream and recover via active polling/SSE resumption (`/api/agent/responses/:id/stream`) rather than external webhook workers.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend Framework** | React 19, TypeScript 7, Vite 8 |
| **Styling & Motion** | Tailwind CSS 4 (`@tailwindcss/vite`), Lucide Icons, Motion |
| **Backend Server** | Node.js (≥ 22), Express 4 (`tsx server.ts` / `node server.ts`) |
| **Database** | Built-in `node:sqlite` (`DatabaseSync`, WAL mode, foreign keys) |
| **AI & Media Engine** | Official `@fal-ai/client@1.11.0-alpha.4` (fal Agent SDK, Queue Subscribe & Storage CDN) |
| **Testing & Tooling** | Native `node:test` + `tsx`, `tsc --noEmit` |

---

## Architecture & Request Flow

```mermaid
flowchart LR
    U["Browser UI<br/>(React 19 + Vite SPA)"] -->|Session Cookie + JSON / SSE| E["Express Server<br/>(server.ts)"]
    E -->|Verify HMAC Cookie + Origin| A["Auth Layer<br/>(src/lib/auth.ts)"]
    E -->|User-Isolated CRUD & Snapshots| DB[("SQLite WAL DB<br/>(src/lib/db.ts)")]
    E -->|Protected /api/agent/*| F["fal Client Wrapper<br/>(src/lib/fal.ts)"]
    E -->|Protected /api/media/download<br/>Allowlisted Hosts Only| CDN["fal Storage & Media CDN<br/>(*.fal.media / *.fal.ai)"]
    F -->|Server or Session BYOK Key<br/>AGENT Preset| FAL["Official fal Agent API<br/>(https://fal.ai/api/agent-v2/sdk)"]
    F -->|403 Non-Agent Key Fallback<br/>client.subscribe| DIRECT["Direct fal.ai Queue Endpoints<br/>(flux/schnell · flux/dev · minimax/video-01 · kling-video)"]
    E -->|403 Exhausted Balance<br/>Image Mode + POLLINATIONS_API_KEY| POLL["Pollinations.ai FLUX<br/>(gen.pollinations.ai/image)"]
    POLL -->|Validated Image Bytes| DB
```

### Repository Structure

```text
├── server.ts                         # Express entry point: auth, user-isolated boards/assets REST API, SSE agent proxy & media download proxy
├── .env.example                      # Documented environment variables (no real secrets)
├── src/
│   ├── App.tsx                       # Auth-gated root router (LoginScreen vs Workspace)
│   ├── types/
│   │   ├── agent.ts                  # fal Agent snapshots, aspect ratios, 7-state diagnostics, auth session types & media contracts
│   │   └── conversation.ts           # Boards, messages, references, settings & view types
│   ├── lib/
│   │   ├── db.ts                     # Parameterized node:sqlite WAL database layer & user-scoped CRUD
│   │   ├── auth.ts                   # HMAC-SHA256 cookies, scrypt password hashing, timing-safe comparison & CSRF origin validation
│   │   ├── fal.ts                    # @fal-ai/client wrapper, aspect-ratio endpoint planner, health probe, error redaction & media validators
│   │   ├── agentUtils.ts             # Artifact normalization, stage derivation, scene grouping & URL helpers
│   │   ├── skills.ts                 # 10 guided creative workflows
│   │   ├── suggestions.ts            # 3 Real-Asset Studio Workflow starter cards
│   │   ├── sse.ts                    # Streaming SSE parser with trailing EOF flush
│   │   ├── storage.ts                # Settings preferences persistence
│   │   └── *.test.ts                 # 59 automated unit & HTTP integration tests
│   ├── hooks/
│   │   ├── useAuth.ts                # Session state, login, sign up, first-run setup, logout & 401 handling
│   │   ├── useAgent.ts               # Auth-gated health polling, SSE streams, plan runs, upload & cancellation
│   │   └── useConversations.ts       # Server-synced SQLite boards, messages & Ideas asset library
│   └── components/
│       ├── auth/                     # LoginScreen (Sign in, Sign up & first-run evaluator setup)
│       ├── layout/                   # Minimal Sidebar (Boards + Ideas), Topbar & Workspace
│       ├── chat/                     # SuggestionCards, ChatThread, Message (optimistic shimmer), Floating Composer, PendingInputCard, SceneWorkspace
│       ├── media/                    # ImageResult, VideoResult, MediaPreview, MediaGalleryView (Ideas Masonry)
│       ├── skills/                   # SkillsView
│       ├── projects/                 # ProjectsView (Boards overview grid)
│       ├── history/                  # ConversationList
│       ├── modals/                   # SettingsModal (fal diagnostics, aspect ratio defaults, SQLite export/delete)
│       └── ui/                       # BrandMark, ErrorBoundary, Toast
├── PRODUCT_WRITEUP.md                # Product & engineering design write-up
└── walkthrough.md                    # Verification walkthrough & QA notes
```

---

## Environment Variables

Configure these server-side variables in `.env` locally or in your hosting Secrets panel (see `.env.example`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `FAL_KEY` | Recommended | Server-side fal API key (`AGENT` preset recommended; standard keys work via Direct Mode fallback). Evaluators can also supply a session-only BYOK key in Connection settings. |
| `POLLINATIONS_API_KEY` | Optional | Server-side Pollinations.ai API key for automatic free FLUX image fallback when `FAL_KEY` returns `HTTP 403` (exhausted balance). Images are stored privately in SQLite (`local_media`). |
| `EVALUATOR_EMAIL` | Recommended | Primary evaluator email allowed to sign in (optional if using Sign Up or first-run setup). |
| `EVALUATOR_PASSWORD` | Recommended | Password verified via constant-time comparison for `EVALUATOR_EMAIL`. |
| `AUTH_SECRET` | Recommended | HMAC signing key for session cookies. Defaults to a per-process ephemeral 32-byte random secret if unset. |
| `DATABASE_PATH` | Optional | SQLite database file path (defaults to `data/creativeflow.db`). |
| `PORT` | Optional | HTTP port (defaults to `3000`). |
| `APP_URL` | Optional | Public deployment origin URL. |

---

## Local Setup, Testing & Deployment

### 1. Local Setup (Node.js ≥ 22.22)

```bash
npm install
cp .env.example .env
# Add your FAL_KEY and optional EVALUATOR_EMAIL / EVALUATOR_PASSWORD to .env
npm run dev
```

Open `http://localhost:3000`.

### 2. Automated Verification

```bash
# TypeScript static typecheck
npm run lint

# Run all 59 unit & Express integration tests (SQLite, multi-user isolation, auth, dual-mode fal, SSE, media pipeline)
npm test

# Build frontend bundle into dist/
npm run build
```

### 3. Production Deployment

CREATIVEFLOW runs as a unified Node.js + Express full-stack service binding `0.0.0.0:${PORT || 3000}`:

```bash
npm run build
NODE_ENV=production npm start
```
