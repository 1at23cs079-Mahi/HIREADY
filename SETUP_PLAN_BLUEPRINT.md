# HiREady Complete Platform Blueprint (Plan + How It Works + Advanced Additions)

_Last updated: 2026-02-18_

This is the **single source of truth** for building, running, operating, and scaling HiREady as one complete platform.

---

## 1) Platform purpose and success criteria

HiREady is an end-to-end AI interview preparation platform where a user can:

1. Sign in
2. Upload resume
3. Receive resume analysis
4. Complete AI-led interview
5. Get final report + recommendations
6. Use voice conversation (STT/TTS)

### Product success goals

- Fast onboarding: user reaches first useful analysis in under 3 minutes.
- Reliable interview flow: no broken sessions, no missing transcript updates.
- Actionable feedback: report provides concrete strengths + improvements.

---

## 2) Technology stack (what to use and why)

### Frontend

- React + TypeScript + Vite
- Tailwind + shadcn/ui
- TanStack Query

**Why**: typed UI, quick build, predictable data fetching, reusable components.

### Backend platform

- Supabase Postgres (data)
- Supabase Auth (identity)
- Supabase Storage (resumes/audio assets)
- Supabase Edge Functions (API layer)

**Why**: one managed backend with RLS security and serverless compute.

### AI and voice providers

- Groq (LLM for interview Q/A and final reporting)
- Deepgram or OpenAI Whisper (speech-to-text)
- ElevenLabs (text-to-speech)

**Why**: specialized providers with focused strengths and good latency.

---

## 3) Current project scope snapshot

- Supabase project: `rxkntgrccfqhaoongyzo`
- Existing frontend env file: `.env` ✅
- Existing edge functions:
  - `resume-upload`
  - `analyze-resume`
  - `speech-to-text`
  - `text-to-speech`
  - `interview-chat`
  - `generate-report`

---

## 4) Functional architecture (how it should work)

```text
User UI (React)
  -> Supabase Auth (JWT)
  -> Edge Function APIs
      -> Supabase DB / Storage
      -> External AI/Voice APIs
  -> UI renders status, transcript, scores, reports
```

### Core workflow

1. User authenticates and receives JWT.
2. UI invokes function with JWT.
3. Function validates user, processes request, stores results.
4. UI updates from response and/or DB state.

### Data ownership model

- Every row belongs to `user_id`.
- RLS enforces user-only read/write where applicable.
- Service-role usage is limited to server-side trusted operations.

---

## 5) End-to-end feature blueprint (module-by-module)

### A) Authentication module

**Inputs**: email/password or OAuth token.

**Outputs**: user session + access token.

**Definition of Done**
- User can sign up/sign in/sign out.
- Protected routes block unauthenticated access.
- Session restores on refresh.

### B) Resume upload module

Function: `resume-upload`

**How it should work**
1. Validate JWT user.
2. Validate file type/size.
3. Save file in storage path `userId/timestamp_filename`.
4. Extract text (or queue extraction if async).
5. Insert `resumes` row.
6. Return `resumeId` and extracted/placeholder text.

**Definition of Done**
- Upload success path works for supported files.
- Error messages are deterministic and user-friendly.
- Record exists in both Storage + DB.

### C) Resume analysis module

Function: `analyze-resume`

**How it should work**
1. Load resume context by `resumeId`.
2. Analyze with deterministic schema.
3. Save structured result in `analysis_result`.
4. Persist audit log to `resume_logs`.

**Definition of Done**
- Analysis JSON schema is stable.
- Scores are present and UI-safe.
- Failure does not corrupt source resume row.

### D) Interview chat module

Function: `interview-chat`

**How it should work**
1. Receive conversation state + interview ID.
2. Inject resume context when available.
3. Ask next question.
4. Evaluate previous answer.
5. Update transcript + rolling averages.

**Definition of Done**
- Transcript persists every turn.
- Next question always returned.
- Running evaluation never breaks JSON shape.

### E) Final report module

Function: `generate-report`

**How it should work**
1. Gather full interview data + running scores.
2. Generate final structured report.
3. Store final report in `analysis_result`.
4. Set interview status to `completed`.

**Definition of Done**
- Final report includes summary, scores, strengths, weaknesses, improvements.
- Interview transitions to terminal state exactly once.

### F) Voice module (STT/TTS)

Functions: `speech-to-text`, `text-to-speech`

**How it should work**
- STT: accept base64 audio, transcribe, return text.
- TTS: accept text, synthesize speech, return base64 MP3.

**Definition of Done**
- Transcript not empty for valid audio.
- Returned TTS audio is playable.

---

## 6) Setup plan (complete implementation order)

### Phase 0 — Access and governance

- Confirm ownership/access to Supabase project and secrets manager.
- Assign roles: developer, reviewer, operator.

### Phase 1 — Local environment

- Install dependencies.
- Confirm `.env` values for frontend are valid.
- Start app and verify homepage/auth loads.

### Phase 2 — Database and storage baseline

- Apply migrations.
- Verify tables and indexes.
- Verify `resumes` bucket and policies.

### Phase 3 — Secrets and function runtime

Configure function secrets:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_PUBLISHABLE_KEY`
- `GROQ_API_KEY`
- `DEEPGRAM_API_KEY`
- `OPENAI_API_KEY`
- `ELEVENLABS_API_KEY`

### Phase 4 — API deployment and validation

- Deploy edge functions.
- Validate auth, CORS, and payload shape for each endpoint.
- Validate error pathways (401/400/500).

### Phase 5 — E2E scenario validation

- Run full user scenario from signup to final report.
- Confirm state transitions and persisted data.

### Phase 6 — Production readiness hardening

- Add strict validation schemas.
- Add monitoring and alerting.
- Add CI/CD quality gates.

---

## 7) Secrets dependency matrix

| Secret | resume-upload | analyze-resume | interview-chat | generate-report | speech-to-text | text-to-speech |
|---|---:|---:|---:|---:|---:|---:|
| `SUPABASE_URL` | ✅ | ✅ | ✅ | ✅ |  |  |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | ✅ |  |  |  |  |
| `SUPABASE_PUBLISHABLE_KEY` |  |  | ✅ | ✅ |  |  |
| `GROQ_API_KEY` |  |  | ✅ | ✅ |  |  |
| `DEEPGRAM_API_KEY` |  |  |  |  | ✅ (default) |  |
| `OPENAI_API_KEY` |  |  |  |  | ✅ (whisper path) |  |
| `ELEVENLABS_API_KEY` |  |  |  |  |  | ✅ |

---

## 8) Advanced things to add (complete platform maturity)

### 8.1 Reliability and scale

- Introduce async jobs for heavy tasks (PDF parsing/OCR/report generation fallback).
- Add idempotency keys for mutation endpoints.
- Add retry with exponential backoff for external AI calls.
- Add request timeouts + circuit breaker behavior.

### 8.2 Security hardening

- Strict request schema validation on every function (e.g., zod).
- MIME sniffing + file size limits on upload.
- Malware scan hook for uploaded documents.
- Rate limiting per user/IP on expensive endpoints.
- Secret rotation policy (monthly/quarterly) with rollback runbook.

### 8.3 Observability

- Structured logs with `requestId`, `userId`, `functionName`, latency, provider, status.
- Metrics: p50/p95 latency, success rate, provider error rate, token usage.
- Alerts: sustained 5xx rate, provider failures, abnormal cost spikes.

### 8.4 Quality and testing

- Unit tests for parsing/validation/helpers.
- Contract tests per endpoint schema.
- Integration tests for DB writes and RLS behavior.
- E2E tests for complete user journey.

### 8.5 Cost control

- Provider fallback order for STT/LLM/TTS.
- Cache deterministic responses where valid.
- Daily usage budgets + alert thresholds.
- Per-user quota policy for free tier.

### 8.6 Data governance

- Define retention windows for audio/transcripts/reports.
- Add user data export and deletion workflows.
- Add PII minimization and redaction in logs.

---

## 9) Recommended standard contracts (stability blueprint)

### Unified response shape

All endpoints should prefer:

```json
{
  "success": true,
  "data": {},
  "error": null,
  "meta": {
    "requestId": "uuid",
    "timestamp": "ISO-8601"
  }
}
```

On failure:

```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable error"
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "ISO-8601"
  }
}
```

### Versioning policy

- Add semantic endpoint versioning where contracts are likely to change.
- Preserve backward compatibility for active clients.

---

## 10) CI/CD and release blueprint

### Pull request gates

- Lint + type check + unit tests must pass.
- API schema checks must pass.
- Security scan must pass.

### Release gates

- Stage environment smoke tests pass.
- Secrets and migrations verified.
- Rollback plan documented before release.

### Post-release checks

- Monitor 30–60 min after deployment.
- Validate key funnel metrics and error rates.

---

## 11) Operational playbooks (runbooks)

### Incident triage

1. Identify failing endpoint/provider.
2. Check secrets, provider status, and last deploy.
3. Toggle fallback provider when available.
4. Roll back if regression introduced.
5. Record RCA within 24h.

### Common failure modes

- 401 spikes -> auth/JWT flow issue.
- 500 on LLM endpoints -> provider outage/key issue/timeout.
- Empty transcript -> invalid audio payload/provider parsing issue.
- Missing report updates -> DB update or JSON parse failure.

---

## 12) Complete acceptance checklist (platform level)

- [ ] User can complete full journey without manual intervention.
- [ ] All endpoints return predictable schema.
- [ ] Security controls validated (RLS, auth, file checks, rate limits).
- [ ] Monitoring dashboards and alerts are active.
- [ ] Backup and restore path is tested.
- [ ] Data retention and deletion flows are documented and tested.
- [ ] CI/CD gates enforce quality before production deploy.

---

## 13) Next implementation backlog (priority order)

### P0 (must-have)

1. Replace placeholder PDF/image extraction with real OCR/PDF parsing.
2. Add schema validation + standardized error responses to all functions.
3. Add request IDs and structured logging.

### P1 (high impact)

1. Add provider fallback + retry policy.
2. Add full integration/E2E automation.
3. Add quota and cost controls.

### P2 (platform maturity)

1. Add analytics dashboard for user progress and interview quality trends.
2. Add admin operations dashboard (errors, queues, costs, usage).
3. Add multi-tenant/org mode if needed.

---

## 14) Ownership and maintenance

- Treat this file as living documentation.
- Update whenever functions, schemas, secrets, or policies change.
- Review at least once per release cycle.

If anything in code diverges from this blueprint, update either:

1. the implementation, or
2. this document,

so architecture and behavior remain aligned.
