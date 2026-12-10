import path from 'node:path';
import fs from 'node:fs';
import express, { type Request, type Response } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AppConfig } from './config.js';
import { DetectiveOrchestrator } from './orchestrator.js';
import { MemoryStore } from './store.js';
import { CAMPUS_ZONES } from '../shared/campus.js';
import {
  approvalDecisionSchema,
  createReportSchema,
  submitVerificationSchema,
  type ItemReport
} from '../shared/schemas.js';

const MASKED_FOUND_PHOTO_SVG =
  'data:image/svg+xml;base64,' +
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180"><rect width="240" height="180" rx="14" fill="#0f172a"/><rect x="24" y="24" width="192" height="132" rx="10" fill="#172033" stroke="#38bdf8" stroke-dasharray="6 4" stroke-width="2"/><circle cx="120" cy="74" r="18" fill="#0284c7" opacity="0.3"/><text x="120" y="79" text-anchor="middle" fill="#7dd3fc" font-family="sans-serif" font-size="14" font-weight="bold">LOCKED</text><text x="120" y="112" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="11" font-weight="600">Found Photo Protected</text><text x="120" y="129" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="9.5">Unlocks after ownership approval</text></svg>`,
    'utf8'
  ).toString('base64');

function paramString(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

function sanitizeReportForPublic(report: ItemReport): ItemReport {
  const isApproved = report.status === 'verified' || report.status === 'recovered';
  const maskedContact = isApproved ? report.reporterContact : '[Protected until approved]';

  if (report.type === 'lost') {
    return {
      ...report,
      reporterContact: maskedContact,
      imageMasked: false
    };
  }

  const shouldMaskPhoto = Boolean(report.imageDataUrl) && !isApproved;
  return {
    ...report,
    reporterContact: maskedContact,
    imageDataUrl: shouldMaskPhoto ? MASKED_FOUND_PHOTO_SVG : report.imageDataUrl,
    imageMasked: shouldMaskPhoto,
    traits: {
      ...report.traits,
      // Never expose hidden verification facts of found items to the browser
      privateVerificationFacts: []
    }
  };
}

const completeRecoverySchema = z.object({
  handoverCode: z.string().trim().min(4).max(16)
});

export function createApp(config: AppConfig): {
  app: express.Express;
  orchestrator: DetectiveOrchestrator;
} {
  const app = express();
  const store = new MemoryStore();
  const orchestrator = new DetectiveOrchestrator(store, config);

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"]
        }
      }
    })
  );

  app.use(express.json({ limit: '3mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.isTest ? 1000 : 120,
    standardHeaders: true,
    legacyHeaders: false
  });
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'traceback-ai',
      aiMode: config.geminiApiKey ? 'gemini-live' : 'deterministic-fallback',
      model: config.geminiModel,
      counts: {
        reports: store.reports.size,
        matches: store.matches.size,
        traces: store.traces.length
      }
    });
  });

  app.get('/api/campus-zones', (_req: Request, res: Response) => {
    res.json({ zones: CAMPUS_ZONES });
  });

  app.get('/api/reports', (req: Request, res: Response) => {
    const typeFilter = req.query.type;
    const zoneFilter = req.query.zoneId;
    const reports = store
      .listReports()
      .filter((r) => (typeFilter === 'lost' || typeFilter === 'found' ? r.type === typeFilter : true))
      .filter((r) => (typeof zoneFilter === 'string' && zoneFilter ? r.zoneId === zoneFilter : true))
      .map(sanitizeReportForPublic);

    res.json({ reports });
  });

  app.post('/api/reports', async (req: Request, res: Response) => {
    const parsed = createReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      });
      return;
    }

    const result = await orchestrator.submitReport(parsed.data);
    res.status(201).json({
      report: sanitizeReportForPublic(result.report),
      matches: result.matches,
      traces: result.traces
    });
  });

  app.get('/api/matches', (_req: Request, res: Response) => {
    const matches = store.listMatches().map((match) => ({
      ...match,
      recoveryPass: store.recoveries.get(match.id) ?? null,
      challengeState: store.verifications.has(match.id)
        ? {
            attemptsUsed: store.verifications.get(match.id)!.attemptsUsed,
            maxAttempts: store.verifications.get(match.id)!.maxAttempts,
            locked: store.verifications.get(match.id)!.locked,
            awaitingApproval: store.verifications.get(match.id)!.awaitingApproval,
            verified: store.verifications.get(match.id)!.verified,
            submittedAnswers: store.verifications.get(match.id)!.submittedAnswers
          }
        : null
    }));
    res.json({ matches });
  });

  app.post('/api/matches/:matchId/challenge', async (req: Request, res: Response) => {
    try {
      const challenge = await orchestrator.getOrCreateChallenge(paramString(req.params.matchId));
      res.json({ challenge });
    } catch (error) {
      const code = error instanceof Error ? error.message : 'UNKNOWN';
      if (code === 'MATCH_NOT_FOUND' || code === 'REPORT_NOT_FOUND') {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      res.status(500).json({ error: 'Unable to generate verification challenge' });
    }
  });

  app.post('/api/matches/:matchId/verify', async (req: Request, res: Response) => {
    const parsed = submitVerificationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid verification answers',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      });
      return;
    }

    try {
      const outcome = await orchestrator.submitVerification(paramString(req.params.matchId), parsed.data);
      res.json(outcome);
    } catch (error) {
      const code = error instanceof Error ? error.message : 'UNKNOWN';
      if (code === 'MATCH_NOT_FOUND' || code === 'REPORT_NOT_FOUND') {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      if (code === 'CHALLENGE_NOT_INITIALIZED') {
        res.status(400).json({ error: 'Initialize verification challenge first' });
        return;
      }
      if (code === 'VERIFICATION_LOCKED') {
        res.status(423).json({ error: 'Verification locked after maximum failed attempts' });
        return;
      }
      res.status(500).json({ error: 'Verification grading error' });
    }
  });

  app.post('/api/matches/:matchId/approve', async (req: Request, res: Response) => {
    const parsed = approvalDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid approval decision payload',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
      });
      return;
    }

    try {
      const outcome = await orchestrator.decideApproval(paramString(req.params.matchId), parsed.data);
      res.json(outcome);
    } catch (error) {
      const code = error instanceof Error ? error.message : 'UNKNOWN';
      if (code === 'MATCH_NOT_FOUND' || code === 'REPORT_NOT_FOUND') {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      if (code === 'NOT_AWAITING_APPROVAL') {
        res.status(400).json({ error: 'Match is not awaiting human approval' });
        return;
      }
      res.status(500).json({ error: 'Unable to process approval decision' });
    }
  });

  app.post('/api/matches/:matchId/recover', (req: Request, res: Response) => {
    const parsed = completeRecoverySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid handover code is required' });
      return;
    }

    try {
      const pass = orchestrator.completeRecovery(paramString(req.params.matchId), parsed.data.handoverCode);
      res.json({ recoveryPass: pass });
    } catch (error) {
      const code = error instanceof Error ? error.message : 'UNKNOWN';
      if (code === 'RECOVERY_NOT_FOUND') {
        res.status(404).json({ error: 'Recovery pass not found for match' });
        return;
      }
      if (code === 'INVALID_HANDOVER_CODE') {
        res.status(403).json({ error: 'Handover code does not match' });
        return;
      }
      res.status(500).json({ error: 'Unable to complete recovery' });
    }
  });

  app.get('/api/notifications', (_req: Request, res: Response) => {
    res.json({ notifications: store.listNotifications() });
  });

  app.post('/api/notifications/:id/read', (req: Request, res: Response) => {
    const notif = store.notifications.find((n) => n.id === req.params.id);
    if (!notif) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    notif.read = true;
    res.json({ notification: notif });
  });

  app.get('/api/traces', (_req: Request, res: Response) => {
    res.json({ traces: store.listTraces(80) });
  });

  app.post('/api/demo/reset', async (_req: Request, res: Response) => {
    await orchestrator.seedDemoData();
    res.json({ status: 'reset', reports: store.reports.size, matches: store.matches.size });
  });

  // Serve built client assets in production (Cloud Run / npm start)
  const clientDist = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return { app, orchestrator };
}
