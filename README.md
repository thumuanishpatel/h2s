# TraceBack AI — The Lost & Found Detective (PromptWars PS 01)

**TraceBack AI** is a full-stack, multi-agent Lost & Found platform that connects lost-item reports with found-item submissions by analyzing **images, descriptions, timestamps, and campus locations**, verifies true ownership via non-leaking hidden-clue challenges plus a **human-in-the-loop approval gate**, dispatches **deduplicated notifications**, and issues signed single-use QR handover passes with scheduled pickup slots.

---

## Multi-Agent Collaboration Architecture

Every report submission, match evaluation, ownership verification, human approval, and item recovery is coordinated by `DetectiveOrchestrator` (`server/orchestrator.ts`) across 5 specialized agents, with every execution step recorded to the live **Agent Trace** panel:

1. **Intake Analyst (`server/agents/intakeAnalyst.ts`)**: Extracts structured attributes (`category`, `colors`, `material`, `brandOrModel`, `visibleFeatures`), explicit **`uncertaintyNotes`**, hidden `privateVerificationFacts`, and accessible image `altText` using Gemini (`@google/genai`) with a deterministic fallback when `GEMINI_API_KEY` is omitted or rate-limited.
2. **Privacy Guard (`shared/matching.ts` + `server/app.ts`)**: Redacts sensitive campus PII (emails, phone numbers, student IDs, card numbers), **masks unapproved found-item photos and reporter contacts** from public API responses, and isolates `privateVerificationFacts` server-side.
3. **Spatio-Temporal Matcher (`server/agents/matcherAgent.ts` + `shared/matching.ts`)**: Executes **two-stage matching** — Stage 1 prunes incompatible categories and inverted timelines (`passesStageOneCandidateFilter`), and Stage 2 ranks visual traits (`38%`), semantic text (`26%`), campus BFS graph distance (`20%`), temporal plausibility (`10%`), and category match (`6%`).
4. **Ownership Challenger (`server/agents/verifierAgent.ts`)**: Generates 3 targeted verification questions (2 hidden-fact checks + 1 consistency/decoy check) without leaking answers, grades claimant responses, enforces a **3-attempt brute-force lockout**, and queues passing claims for **human-in-the-loop Finder/Staff approval**.
5. **Recovery Courier (`server/agents/recoveryAgent.ts`)**: Enforces **notification deduplication** (`dedupKey`), lets Finder/Staff approve or decline release and schedule a **handover pickup slot**, assigns the nearest campus security desk, and generates an HMAC-SHA256 signed handover token + SVG QR code (`server/security.ts`).

---

## Problem Statement Alignment Matrix

| PS 01 Requirement | Implementation Files | Tests |
| :--- | :--- | :--- |
| Image, material & uncertainty intelligence | `server/agents/intakeAnalyst.ts`, `server/gemini.ts`, `src/components/ReportForm.tsx` | `tests/api.test.ts` |
| Two-stage timestamp & campus location matching | `shared/campus.ts`, `shared/matching.ts`, `server/agents/matcherAgent.ts`, `src/components/CampusMap.tsx` | `tests/matching.test.ts`, `tests/api.test.ts` |
| PII redaction, masked photos & hidden clues | `shared/matching.ts`, `server/app.ts`, `SECURITY.md` | `tests/matching.test.ts`, `tests/api.test.ts` |
| Ownership verification, 3-try lockout & human approval gate | `server/agents/verifierAgent.ts`, `server/orchestrator.ts`, `src/components/MatchWorkspace.tsx` | `tests/api.test.ts` |
| Deduplicated notifications, slot scheduling & QR recovery | `server/agents/recoveryAgent.ts`, `server/store.ts`, `server/security.ts` | `tests/security.test.ts`, `tests/api.test.ts` |
| Multi-agent orchestration & live trace | `server/orchestrator.ts`, `src/components/AgentTracePanel.tsx` | `tests/api.test.ts` |

---

## Local Development & Testing

```bash
npm ci
cp .env.example .env   # Optional: add GEMINI_API_KEY for live Gemini multimodal mode
npm run dev            # Runs Express API (8080) + Vite React UI (5173)
```

Verify quality, types, tests, and production bundle:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## Google Cloud Run Deployment

```bash
gcloud run deploy traceback-ai \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,GEMINI_MODEL=gemini-3.5-flash-lite"
```

*(Optionally set `GEMINI_API_KEY` and `HANDOVER_TOKEN_SECRET` via Cloud Run environment variables or Secret Manager.)*
