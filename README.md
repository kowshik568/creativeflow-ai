# CREATIVEFLOW

> **Production-Ready AI Creative Agent Workspace**
>
> Built for the GoStudio.ai Product Engineering Intern assignment using exclusively the official **fal Agent SDK** (`@fal-ai/client@1.11.0-alpha.4`) as its AI creative agent and media production engine, paired with a deep-space obsidian studio interface.

---

## Key Capabilities

- **Official fal Agent SDK Engine**: Powered solely by `createFalClient()` from `@fal-ai/client@1.11.0-alpha.4` — using `agent.stream()`, `agent.responses.{retrieve, stream, answer, cancel}`, `agent.plans.run()`, `agent.conversations.list()` (connection probe), `storage.upload()`, `{ type: "input_image" }`, `{ type: "input_file" }`, `{ type: "fal.input_artifact" }`, `fal.on_ambiguity: "ask"`, and `fal.generation_settings_overrides.reviewBeforeGenerating`. Zero fallback providers and zero fabricated generation logic.
- **7-State Server-Side Connection Diagnostics**: Live `/api/agent/health` verification clearly differentiates `NOT_CONFIGURED`, `CONNECTING`, `CONNECTED`, `INVALID_KEY`, `INSUFFICIENT_PERMISSIONS`, `SERVICE_UNAVAILABLE`, and `UNKNOWN_ERROR` across desktop, mobile, and Settings with real HTTP status codes, runtime environment diagnostics, actionable recovery steps, and a **Retry connection** control.
- **Conversational Creative Direction**: Safe formatted assistant prose, clarifying questions (`pending_inputs`), interactive approval cards, structured expandable production plans with per-plan **Approve & execute** / **Revise**, pending-submission visibility, usage cost display, and multi-turn conversation continuity via `conversation_id`.
- **Reliable Media Rendering Pipeline**: Normalizes both SDK response views and plain JSON responses (`final_artifacts`, `artifacts`, `data` fallback), renders multi-output portrait/landscape images & HTML5 video players with expired-link recovery cards, preserves **Intermediate production assets**, supports keyboard-accessible full-screen inspection (`Escape` to close), CORS-safe download proxy with accurate extensions, variation/regeneration preserving reference images, and validated native fal artifact reference reuse.
- **Scene-Level Production Workspace**: Multi-scene plans and multi-output storyboard/video runs render a structured **Scene workspace** with scene previews, status indicators, **Revise scene**, and **Regenerate** actions continuing the active fal conversation.
- **10 Guided Creative Skills**: *Story Video*, *Cinematic Film*, *Product Advertisement*, *UGC Concept*, *Fashion Editorial*, *Music Video*, *Explainer*, *E-commerce Visuals*, *Character Design*, and *Environment Design* — structured creative briefs executed directly through the fal Agent SDK.
- **Persistent Project References & Media Library**: Upload up to 4 reference images directly to fal Storage (validated server-side for MIME type, base64 integrity, size, and binary file signatures), reuse project references across turns via the Composer quick-reuse bar, and manage Generated, Intermediate, Reference, and Saved assets across Grid and List views with search, project association, and inline delete confirmation.

---

## Environment Variables

Copy `.env.example` to `.env` locally (or configure secrets in your hosting Secrets panel) with a server-side `FAL_KEY`:

```env
# Required: fal Agent SDK API key (only AI provider in CREATIVEFLOW)
# Create an API key with the AGENT permission preset at https://fal.ai/dashboard/keys
FAL_KEY="your_fal_api_key_with_agent_preset"

PORT=3000
```

> **Security**: `FAL_KEY` is read exclusively server-side in `server.ts` and `src/lib/fal.ts`. Credentials are never sent to the browser, bundled into `dist/`, logged, or returned by `/api/agent/health`, and error messages automatically redact `Key ...`, `Bearer ...`, and `id:secret` token patterns.

---

## Local Setup, Testing & Running

1. **Install dependencies** (requires Node.js `>= 22.22`):
   ```bash
   npm install
   ```

2. **Run automated unit & HTTP API integration tests**:
   ```bash
   npm test
   ```
   Runs **42 automated tests** (`node:test`) covering fal SDK response normalization, 7-state auth diagnostics, media URL/host/signature guards, SSE stream parsing, storage compaction/recovery, and Express API routes (`/api/agent/health`, `/api/agent/stream`, `/api/agent/plan/run`, `/api/agent/answer`, `/api/agent/cancel`, `/api/agent/responses/:id`, `/api/agent/upload`, `/api/media/download`, `/api/agent/import-reference`, malformed JSON `400`, unknown `/api/*` `404`, and `429` rate limiting).

3. **Run TypeScript checks and production build**:
   ```bash
   npm run lint
   npm run build
   ```

4. **Start the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

5. **Run the production server locally**:
   ```bash
   NODE_ENV=production npm start
   ```
   Serves the compiled `dist/` frontend (with immutable asset caching and `no-cache` SPA `index.html`) alongside all `/api/*` Express routes on `PORT` (default `3000`) using Node 22 native TypeScript execution.

---

## Deployment Architecture

CREATIVEFLOW is configured as a single full-stack Node.js + Express + Vite application ready for Google Cloud Run / AI Studio hosting:

- **Build command**: `npm run build`
- **Start command**: `NODE_ENV=production npm start` (`node server.ts`, binding `0.0.0.0:${PORT || 3000}`)
- **Security hardening**: Server-only `FAL_KEY`, `x-powered-by` disabled, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, strict download/import host & redirect checks, binary file signature validation on uploads, structured JSON error handling (zero stack traces), and per-IP API rate limiting.
- **Hosting URLs (AI Studio / Cloud Run)**:
  - **Development App URL**: `https://ais-dev-r4q6b4julorjzhglfiqfwy-978025459513.asia-southeast1.run.app`
  - **Shared / Published App URL**: `https://ais-pre-r4q6b4julorjzhglfiqfwy-978025459513.asia-southeast1.run.app` (requires user authorization via AI Studio **Publish** to deploy publicly)

---

## Architecture

```text
├── server.ts                         # Express server, security headers, rate limiting, fal Agent SDK SSE proxy, uploads & download proxy
├── src/
│   ├── types/
│   │   ├── agent.ts                  # fal Agent snapshots, 7-state connection diagnostics, artifacts, plans, operations & media types
│   │   └── conversation.ts           # Projects, messages, project references, workspace settings & views
│   ├── lib/
│   │   ├── fal.ts                    # Official @fal-ai/client wrapper, 7-state auth probe, serializer, host & file-signature guards
│   │   ├── agentUtils.ts             # Production stages, final/intermediate artifact extraction, extension & artifact ID validation, scenes
│   │   ├── skills.ts                 # 10 guided Creative Skills + structured brief builder
│   │   ├── suggestions.ts            # 8 space-studio creative starting points
│   │   ├── sse.ts                    # Streaming SSE frame parser with EOF flush
│   │   ├── storage.ts                # Compacted, quota-resilient localStorage persistence
│   │   └── *.test.ts                 # 42 automated unit + Express HTTP API route integration tests
│   ├── hooks/
│   │   ├── useAgent.ts               # SSE streaming, plan execution, clarifications, recovery, ref-safe cancellation, fal Storage uploads
│   │   └── useConversations.ts       # Project history, references, library collections, delete & settings
│   └── components/
│       ├── layout/                   # Sidebar, Topbar (desktop + mobile status), Workspace (lazy-loaded secondary views)
│       ├── chat/                     # SuggestionCards, ChatThread, Message, FormattedText, AgentActivity, PendingInputCard, SceneWorkspace, Composer
│       ├── skills/                   # SkillsView (10 guided creative workflows)
│       ├── projects/                 # ProjectsView (All conversations overview)
│       ├── media/                    # ImageResult, VideoResult, MediaPreview, MediaGalleryView (Grid/List + Categories + Delete)
│       ├── history/                  # ConversationList (inline rename + delete confirmation)
│       ├── modals/                   # SettingsModal (7-state fal Agent SDK diagnostics + Retry connection)
│       └── ui/                       # BrandMark, ErrorBoundary, Toast
├── PRODUCT_WRITEUP.md                # Product & engineering write-up for reviewers
└── walkthrough.md                    # Security summary, verification proofs, and demo walkthrough
```

---

## Honest Limitations

- **External fal API key permissions & credits**: Live image/video generation and fal Storage uploads require a `FAL_KEY` provisioned with the **`AGENT`** permission preset and active fal credits. In the current workspace runtime, the configured `FAL_KEY` returns `HTTP 403` (`"This API key requires the AGENT preset permissions"`), so live fal generation remains blocked externally until an `AGENT`-preset key is saved in the hosting Secrets panel. CREATIVEFLOW surfaces this exact diagnostic state clearly without fabricating responses or media.
- **Local browser persistence**: Conversations, project references, and saved assets are persisted in browser `localStorage` (with activity compaction, schema validation, and JSON export in Settings). Multi-user authentication and cloud database sync are intentionally outside this single-workspace scope.
- **Ephemeral CDN URLs**: Media URLs returned by fal storage/CDN may carry expiration timestamps (`url_expires_at`); expired links render graceful retry/open-source recovery cards rather than broken image/video frames.
