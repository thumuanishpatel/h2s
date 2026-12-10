# Security Architecture — TraceBack AI

TraceBack AI is built with defense-in-depth for Lost & Found privacy and anti-fraud protection:

1. **Server-Side Private Evidence Isolation:**
   - Hidden `privateVerificationFacts` for `found` items are never returned by public API endpoints (`GET /api/reports`, `POST /api/matches/:id/challenge`).
   - Unapproved `found` item photos are masked (`imageMasked: true`) and reporter contact information is withheld (`[Protected until approved]`) until human-in-the-loop approval completes.
2. **Automated PII Redaction:**
   - `Privacy Guard` (`shared/matching.ts`) redacts emails, phone numbers, student IDs, and card-length numeric sequences before storing public descriptions.
3. **Human-in-the-Loop Gate & Anti-Fraud Lockout:**
   - Passing AI-graded verification moves a claim to `awaiting_approval`—explicit Finder or Campus Staff approval is required before releasing contact info or issuing a handover code.
   - Verification sessions enforce a hard 3-attempt lockout (`HTTP 423 Locked`).
4. **Cryptographic Handover Passes:**
   - Recovery tokens are signed with HMAC-SHA256 (`server/security.ts`) and verified using `crypto.timingSafeEqual`, bound to match ID, 6-character code, and 48-hour expiration.
5. **Input Validation & HTTP Hardening:**
   - All payloads are strictly validated with Zod (`shared/schemas.ts`), image uploads are capped (`<= 2.2M` base64 chars, strict PNG/JPEG/WEBP/SVG data URL regex), and Express enforces `helmet` CSP headers + `/api` rate limiting.
6. **Secret Management:**
   - `.env` is ignored via `.gitignore`. `GEMINI_API_KEY` and `HANDOVER_TOKEN_SECRET` are loaded strictly from environment variables.
