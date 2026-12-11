# CREATIVEFLOW — Product & Engineering Write-Up

## 1. Problem & Solution

Most generative media interfaces force creative teams into one of two awkward extremes:

1. **Parameter-heavy model forms** that demand checkpoint IDs, schedulers, CFG scales, and seed flags before a creator has even validated their visual direction.
2. **Generic text chatbots** that bolt small thumbnails onto chat bubbles, hide what the system is doing during 15–60 second video renders, and lose track of references, intermediate frames, and downloadable outputs.

**CREATIVEFLOW** solves this by modeling an art-director-to-studio collaboration loop on a low-glare deep-space canvas (`#06070B`): creators begin with a natural-language brief, reference images, or one of **10 guided Creative Skills**, answer targeted clarifying questions when intent is ambiguous, review and approve structured production plans before spending credits, monitor honest real-time production stages, and organize finished stills, videos, and references in a persistent media library and scene workspace.

---

## 2. Key Product & Architecture Decisions

- **Official fal Agent SDK as the sole AI engine**: Every conversational turn, clarification answer, plan execution, live health probe, and reference upload routes exclusively through `@fal-ai/client@1.11.0-alpha.4` behind server-side Express API endpoints (`server.ts` + `src/lib/fal.ts`). There are zero secondary providers, zero fallback chatbots, and zero mock generators in application code.
- **Truthful 7-state connection & progress diagnostics**: Rather than masking API key or upstream errors, `/api/agent/health` probes `agent.conversations.list({ limit: 1 })` live and reports one of seven explicit states (`NOT_CONFIGURED`, `CONNECTING`, `CONNECTED`, `INVALID_KEY`, `INSUFFICIENT_PERMISSIONS`, `SERVICE_UNAVAILABLE`, `UNKNOWN_ERROR`) across desktop, mobile, and Settings—complete with HTTP status, runtime environment metadata, and a one-click **Retry connection** action. During active runs, `AgentActivity` maps real fal Agent fields (`fal.phase`, `fal.activities`, `fal.operation`, `status`) onto production stages rather than fake percentage progress bars.
- **End-to-end reference & artifact continuity**: Uploaded reference images are strictly validated server-side (MIME allowlist, base64 decoding, size cap, and binary file-signature checks) before uploading to `fal.storage.upload()`, then stored in project memory for one-click reuse across turns and regeneration. Real fal artifact IDs are distinguished from local client IDs via `isRealFalArtifactId()` so `fal.input_artifact`, `input_image`, and `input_file` inputs always conform to the SDK contract.
- **Full-stack single-service deployment**: A single Express server (`server.ts`) mounts Vite middleware in development and serves immutable hashed `dist/assets/*` plus `no-cache` SPA `index.html` in production (`NODE_ENV=production node server.ts` on Node 22 native TypeScript), keeping `FAL_KEY` strictly on the server while simplifying Cloud Run deployment.

---

## 3. Agent Workflow & fal Agent SDK Integration

CREATIVEFLOW implements the complete official fal Agent SDK lifecycle:

| Workflow Stage | SDK Method / Schema | Express Route |
| --- | --- | --- |
| Live credential probe | `fal.agent.conversations.list({ limit: 1 })` | `GET /api/agent/health` |
| Start / continue project | `fal.agent.stream({ input, conversation, fal: { on_ambiguity: "ask", generation_settings_overrides } })` | `POST /api/agent/stream` (SSE) |
| Clarification / approval | `fal.agent.responses.answer(responseId, { input_request_id, answer })` + `responses.stream()` | `POST /api/agent/answer` (SSE) |
| Plan execution | `fal.agent.plans.run(planId, { conversation_id, expected_revision })` + `responses.stream()` | `POST /api/agent/plan/run` (SSE) |
| Reload recovery & cancel | `fal.agent.responses.retrieve()`, `responses.stream()`, `responses.cancel()` | `GET /api/agent/responses/:id`, `POST /api/agent/cancel` |
| Reference upload & reuse | `fal.storage.upload(file)` + `input_image` / `input_file` / `fal.input_artifact` | `POST /api/agent/upload`, `POST /api/agent/import-reference` |

---

## 4. Security Hardening

- **Server-only secrets**: `FAL_KEY` is read solely from `process.env.FAL_KEY`, never bundled into `dist/`, never returned by `/api/agent/health`, and stripped from error strings via token redaction (`Key ...`, `Bearer ...`, `id:secret`).
- **Safe download & reference import proxy**: `/api/media/download` and `/api/agent/import-reference` enforce HTTPS on port 443, a strict fal CDN host allowlist (including path-scoped `storage.googleapis.com/falserverless/` and `/fal-cdn/` checks), manual redirect-hop re-validation (max 3 hops), media MIME checks, and streaming byte caps (150 MB download / 10 MB reference import).
- **Strict request & upload validation**: Every resource ID (`conversationId`, `responseId`, `inputRequestId`, `planId`) and answer payload is format-validated; reference uploads require valid image MIME types and matching binary file signatures; malformed JSON returns structured `400` JSON; unknown `/api/*` paths return `404` JSON; per-IP rate limiting returns `429`; and `x-powered-by` is disabled alongside `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy` headers.

---

## 5. Testing & Quality Assurance

- **Automated tests (`npm test`) — 42/42 passing**:
  - **34 unit tests** covering fal SDK snapshot serialization, 7-state auth error classification, media URL/host/signature validation, SSE frame parsing with EOF flush, activity stage mapping, scene extraction, artifact deduplication, and quota-resilient `localStorage` recovery.
  - **8 Express HTTP API route integration tests** (`src/lib/server.test.ts`) testing live Express routes for security headers, malformed JSON `400`, unknown `/api/*` `404`, upload MIME/signature rejection, download/import host blocking, invalid resource ID rejection, and `429` rate limiting.
- **Static & dependency verification**: `npm run lint` (`tsc --noEmit`) passed with 0 errors; `npm run build` compiled cleanly; `NODE_ENV=production node server.ts` verified serving `dist/` and API routes cleanly; `bun audit --production` reported **0 vulnerabilities across 155 production packages**.
- **Multi-viewport Playwright E2E QA (`1440×900`, `1366×768`, `768×1024`, `390×844`)**:
  - Verified live unmocked initial load (`HTTP 403 INSUFFICIENT_PERMISSIONS` state rendered cleanly).
  - Verified full end-to-end UI workflow using controlled Playwright network interception (strictly inside the test script, zero app mocks): reference upload → prompt submission → clarification card → answer → production plan → **Approve & execute** → real JPEG decode → **Save** → full-size lightbox open & `Escape` dismissal (fixing a real focus/backdrop bug caught during QA) → video + Scene workspace → Media Library / Skills / All Conversations → full `page.reload()` persistence → zero horizontal overflow and zero console/page errors across all 4 viewports.

---

## 6. Honest Limitations & Future Improvements

- **External fal credential blocker**: The currently configured workspace `FAL_KEY` lacks the `AGENT` permission preset (`HTTP 403`). Live end-to-end fal image/video generation and fal Storage uploads require updating `FAL_KEY` in the hosting Secrets panel with an `AGENT`-preset key and active fal credits.
- **Single-workspace persistence**: Projects and saved assets currently persist in browser `localStorage` (with JSON export). Adding user accounts and durable object storage (so ephemeral fal CDN URLs never expire) is the primary next milestone.
- **Direct plan editing & keyboard palette**: Future iterations will add inline plan step editing (`agent.plans.update()`) and a `Cmd+K` command palette for instant project, skill, and library navigation.
