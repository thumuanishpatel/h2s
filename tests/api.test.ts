import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import type { AppConfig } from '../server/config.js';
import type { MemoryStore } from '../server/store.js';

const TEST_CONFIG: AppConfig = {
  port: 8080,
  nodeEnv: 'test',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  handoverSecret: 'test-handover-secret',
  isTest: true
};

describe('TraceBack AI API & Multi-Agent Workflow', () => {
  let app: ReturnType<typeof createApp>['app'];
  let store: MemoryStore;

  beforeEach(async () => {
    const created = createApp(TEST_CONFIG);
    app = created.app;
    store = created.orchestrator.store;
    await created.orchestrator.seedDemoData();
  });

  it('reports health status and seeded demo counts', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.counts.reports).toBeGreaterThanOrEqual(5);
    expect(res.body.counts.matches).toBeGreaterThanOrEqual(1);
  });

  it('rejects malformed payloads cleanly', async () => {
    const res = await request(app).post('/api/reports').send({
      type: 'lost',
      title: 'A',
      description: 'short'
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
  });

  it('masks hidden facts, found photos, and reporter contacts before approval', async () => {
    const reportsRes = await request(app).get('/api/reports?type=found');
    expect(reportsRes.status).toBe(200);
    for (const report of reportsRes.body.reports) {
      expect(report.traits.privateVerificationFacts).toEqual([]);
      expect(report.reporterContact).toBe('[Protected until approved]');
      if (report.imageDataUrl) {
        expect(report.imageMasked).toBe(true);
      }
    }
  });

  it('runs intake -> match -> verify -> human approval -> scheduled QR handover -> recovery', async () => {
    const foundRes = await request(app).post('/api/reports').send({
      type: 'found',
      title: 'Silver Casio Scientific Calculator',
      description: 'Found a silver plastic Casio fx-991EX calculator in Engineering Block Room 204.',
      zoneId: 'engineering-block',
      locationNote: 'Room 204 front desk',
      eventTime: new Date().toISOString(),
      reporterName: 'Priya Sharma',
      reporterContact: 'priya@campus.edu',
      finderPrivateNotes: 'Red star sticker on the back cover; initials P.K. scratched on top'
    });
    expect(foundRes.status).toBe(201);
    expect(foundRes.body.report.traits.uncertaintyNotes.length).toBeGreaterThan(0);
    expect(foundRes.body.report.traits.material).toBe('plastic');

    const lostRes = await request(app).post('/api/reports').send({
      type: 'lost',
      title: 'Casio Scientific Calculator (Silver)',
      description: 'Lost my silver plastic Casio fx-991EX calculator near Engineering Block after exam.',
      zoneId: 'engineering-block',
      locationNote: 'Room 204',
      eventTime: new Date(Date.now() - 30 * 60_000).toISOString(),
      reporterName: 'Kiran Patel',
      reporterContact: 'kiran@campus.edu'
    });
    expect(lostRes.status).toBe(201);
    expect(lostRes.body.matches.length).toBeGreaterThanOrEqual(1);

    const matchId = lostRes.body.matches[0].id as string;

    const challengeRes = await request(app).post(`/api/matches/${matchId}/challenge`);
    expect(challengeRes.status).toBe(200);
    const questions = challengeRes.body.challenge.questions as Array<{ id: string }>;
    expect(questions.length).toBe(3);

    const verifyRes = await request(app)
      .post(`/api/matches/${matchId}/verify`)
      .send({
        claimantName: 'Kiran Patel',
        answers: [
          { questionId: questions[0].id, answer: 'Red star sticker on back cover' },
          { questionId: questions[1].id, answer: 'Initials P.K. scratched on top' },
          { questionId: questions[2].id, answer: 'Engineering Block Room 204' }
        ]
      });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.challenge.awaitingApproval).toBe(true);
    expect(verifyRes.body.challenge.verified).toBe(false);
    expect(verifyRes.body.recoveryPass).toBeUndefined();

    // Human-in-the-loop approval releases contact & issues scheduled QR handover pass
    const approveRes = await request(app)
      .post(`/api/matches/${matchId}/approve`)
      .send({
        decision: 'approve',
        reviewerName: 'Priya Sharma',
        pickupSlot: 'Tomorrow 10:00 AM – 12:00 PM'
      });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.challenge.verified).toBe(true);
    expect(approveRes.body.recoveryPass.handoverCode).toHaveLength(6);
    expect(approveRes.body.recoveryPass.pickupSlot).toBe('Tomorrow 10:00 AM – 12:00 PM');
    expect(approveRes.body.recoveryPass.qrSvg).toContain('<svg');

    const recoverRes = await request(app)
      .post(`/api/matches/${matchId}/recover`)
      .send({ handoverCode: approveRes.body.recoveryPass.handoverCode });
    expect(recoverRes.status).toBe(200);
    expect(recoverRes.body.recoveryPass.recoveredAt).toBeTruthy();
  });

  it('supports human rejection during approval gate and deduplicates notifications', async () => {
    const addedFirst = store.addNotifications([
      {
        id: 'n1',
        dedupKey: 'dup-key-1',
        reportId: 'r1',
        matchId: 'm1',
        recipientName: 'Test User',
        channel: 'in-app',
        title: 'Alert',
        message: 'Body',
        createdAt: new Date().toISOString(),
        read: false
      },
      {
        id: 'n2',
        dedupKey: 'dup-key-1',
        reportId: 'r1',
        matchId: 'm1',
        recipientName: 'Test User',
        channel: 'in-app',
        title: 'Alert',
        message: 'Body',
        createdAt: new Date().toISOString(),
        read: false
      }
    ]);
    expect(addedFirst).toBe(1);

    const matchesRes = await request(app).get('/api/matches');
    const matchId = matchesRes.body.matches[0].id as string;
    const challengeRes = await request(app).post(`/api/matches/${matchId}/challenge`);
    const questions = challengeRes.body.challenge.questions as Array<{ id: string }>;

    await request(app)
      .post(`/api/matches/${matchId}/verify`)
      .send({
        claimantName: 'Aarav Mehta',
        answers: [
          { questionId: questions[0].id, answer: 'yellow triangle sticker bottom right' },
          { questionId: questions[1].id, answer: 'engraved initials A.M. inside lid' },
          { questionId: questions[2].id, answer: 'innovation lab charging bench' }
        ]
      });

    const rejectRes = await request(app)
      .post(`/api/matches/${matchId}/approve`)
      .send({
        decision: 'reject',
        reviewerName: 'Campus Security Desk'
      });

    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.challenge.locked).toBe(true);
    expect(rejectRes.body.recoveryPass).toBeUndefined();
  });

  it('locks verification after 3 failed brute-force attempts', async () => {
    const matchesRes = await request(app).get('/api/matches');
    const matchId = matchesRes.body.matches[0].id as string;

    const challengeRes = await request(app).post(`/api/matches/${matchId}/challenge`);
    const questions = challengeRes.body.challenge.questions as Array<{ id: string }>;
    const wrongPayload = {
      claimantName: 'Impostor',
      answers: questions.map((q) => ({ questionId: q.id, answer: 'totally unrelated guess xyz' }))
    };

    for (let i = 0; i < 3; i += 1) {
      const attempt = await request(app).post(`/api/matches/${matchId}/verify`).send(wrongPayload);
      expect(attempt.status).toBe(200);
      expect(attempt.body.challenge.verified).toBe(false);
    }

    const fourth = await request(app).post(`/api/matches/${matchId}/verify`).send(wrongPayload);
    expect(fourth.status).toBe(423);
  });
});
