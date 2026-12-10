import type { AppConfig } from './config.js';
import { createId } from './security.js';
import { MemoryStore } from './store.js';
import { createSeedInputs } from './seed.js';
import { runIntakeAnalyst } from './agents/intakeAnalyst.js';
import { runSpatioTemporalMatcher } from './agents/matcherAgent.js';
import {
  evaluateChallengeAnswers,
  generateChallengeSession,
  toPublicChallenge
} from './agents/verifierAgent.js';
import {
  buildApprovalPendingNotifications,
  buildMatchNotifications,
  buildRejectedNotifications,
  issueRecoveryPass
} from './agents/recoveryAgent.js';
import { resolveCampusZoneId } from '../shared/campus.js';
import type {
  AgentName,
  AgentTraceStep,
  ApprovalDecisionInput,
  CreateReportInput,
  ItemReport,
  MatchRecord,
  RecoveryPass,
  SubmitVerificationInput,
  VerificationChallenge
} from '../shared/schemas.js';

export class DetectiveOrchestrator {
  constructor(
    public readonly store: MemoryStore,
    private readonly config: AppConfig
  ) {}

  private recordTrace(params: {
    traceRunId: string;
    agent: AgentName;
    action: string;
    mode: 'gemini' | 'deterministic-fallback';
    latencyMs: number;
    summary: string;
    relatedReportId?: string;
    relatedMatchId?: string;
  }): AgentTraceStep {
    const step: AgentTraceStep = {
      id: createId('trace'),
      traceRunId: params.traceRunId,
      agent: params.agent,
      action: params.action,
      mode: params.mode,
      latencyMs: params.latencyMs,
      summary: params.summary,
      relatedReportId: params.relatedReportId,
      relatedMatchId: params.relatedMatchId,
      createdAt: new Date().toISOString()
    };
    this.store.traces.push(step);
    if (this.store.traces.length > 300) {
      this.store.traces = this.store.traces.slice(-250);
    }
    return step;
  }

  async seedDemoData(): Promise<void> {
    this.store.clear();
    const seeds = createSeedInputs();
    for (const input of seeds) {
      await this.submitReport(input, { skipGemini: true });
    }
  }

  async submitReport(
    input: CreateReportInput,
    options?: { skipGemini?: boolean }
  ): Promise<{
    report: ItemReport;
    matches: MatchRecord[];
    traces: AgentTraceStep[];
  }> {
    const traceRunId = createId('run');
    const effectiveConfig: AppConfig = options?.skipGemini
      ? { ...this.config, geminiApiKey: '' }
      : this.config;

    const intake = await runIntakeAnalyst(input, effectiveConfig);
    const zoneId = resolveCampusZoneId(input.zoneId);

    const report: ItemReport = {
      id: createId('rep'),
      type: input.type,
      status: 'open',
      title: input.title,
      description: input.description,
      redactedDescription: intake.privacy.redactedDescription,
      piiDetected: intake.privacy.piiDetected,
      category: intake.traits.category,
      zoneId,
      locationNote: input.locationNote,
      eventTime: input.eventTime,
      createdAt: new Date().toISOString(),
      reporterName: input.reporterName,
      reporterContact: input.reporterContact,
      imageDataUrl: input.imageDataUrl,
      traits: intake.traits
    };

    const existingReports = this.store.listReports();
    this.store.reports.set(report.id, report);

    const runTraces: AgentTraceStep[] = [];
    runTraces.push(
      this.recordTrace({
        traceRunId,
        agent: 'intake_analyst',
        action: 'extract_multimodal_traits',
        mode: intake.mode,
        latencyMs: intake.latencyMs,
        summary: `Extracted category=${intake.traits.category}, colors=[${intake.traits.colors.join(', ')}], hiddenFacts=${intake.traits.privateVerificationFacts.length}.`,
        relatedReportId: report.id
      })
    );

    runTraces.push(
      this.recordTrace({
        traceRunId,
        agent: 'privacy_guard',
        action: 'redact_sensitive_pii',
        mode: 'deterministic-fallback',
        latencyMs: 2,
        summary: intake.privacy.publicSafetyNote,
        relatedReportId: report.id
      })
    );

    const matchResult = await runSpatioTemporalMatcher(
      report,
      existingReports,
      this.store.listMatches(),
      effectiveConfig
    );

    for (const match of matchResult.createdMatches) {
      this.store.matches.set(match.id, match);
      const lost = this.store.reports.get(match.lostReportId);
      const found = this.store.reports.get(match.foundReportId);
      if (lost && found) {
        if (lost.status === 'open') lost.status = 'matched';
        if (found.status === 'open') found.status = 'matched';
        const alerts = buildMatchNotifications(match, lost, found);
        this.store.addNotifications(alerts);
      }
    }

    runTraces.push(
      this.recordTrace({
        traceRunId,
        agent: 'spatiotemporal_matcher',
        action: 'score_opposite_reports',
        mode: matchResult.mode,
        latencyMs: matchResult.latencyMs,
        summary:
          matchResult.createdMatches.length > 0
            ? `Stage 1 gated ${matchResult.stageOneCandidates} candidate(s); Stage 2 linked ${matchResult.createdMatches.length} match(es) (top ${Math.round(matchResult.createdMatches[0].confidence * 100)}%).`
            : `Stage 1 gated ${matchResult.stageOneCandidates} of ${existingReports.length} report(s); no opposite-type match crossed threshold.`,
        relatedReportId: report.id,
        relatedMatchId: matchResult.createdMatches[0]?.id
      })
    );

    if (matchResult.createdMatches.length > 0) {
      runTraces.push(
        this.recordTrace({
          traceRunId,
          agent: 'recovery_courier',
          action: 'dispatch_match_alerts',
          mode: 'deterministic-fallback',
          latencyMs: 3,
          summary: `Notified lost & found reporters for ${matchResult.createdMatches.length} suggested match(es).`,
          relatedReportId: report.id,
          relatedMatchId: matchResult.createdMatches[0].id
        })
      );
    }

    return { report, matches: matchResult.createdMatches, traces: runTraces };
  }

  async getOrCreateChallenge(matchId: string): Promise<VerificationChallenge> {
    const match = this.store.matches.get(matchId);
    if (!match) {
      throw new Error('MATCH_NOT_FOUND');
    }

    const existing = this.store.verifications.get(matchId);
    if (existing) {
      return toPublicChallenge(existing);
    }

    const lost = this.store.reports.get(match.lostReportId);
    const found = this.store.reports.get(match.foundReportId);
    if (!lost || !found) {
      throw new Error('REPORT_NOT_FOUND');
    }

    const traceRunId = createId('run');
    const generated = await generateChallengeSession(matchId, lost, found, this.config);
    this.store.verifications.set(matchId, generated.session);
    match.status = 'verifying';
    lost.status = 'verifying';

    this.recordTrace({
      traceRunId,
      agent: 'ownership_challenger',
      action: 'generate_ownership_questions',
      mode: generated.mode,
      latencyMs: generated.latencyMs,
      summary: `Prepared ${generated.session.questions.length} non-leaking verification prompts for match ${matchId}.`,
      relatedMatchId: matchId
    });

    return toPublicChallenge(generated.session);
  }

  async submitVerification(
    matchId: string,
    submission: SubmitVerificationInput
  ): Promise<{
    challenge: VerificationChallenge;
    recoveryPass?: RecoveryPass;
  }> {
    const match = this.store.matches.get(matchId);
    if (!match) {
      throw new Error('MATCH_NOT_FOUND');
    }

    const session = this.store.verifications.get(matchId);
    if (!session) {
      throw new Error('CHALLENGE_NOT_INITIALIZED');
    }

    if (session.locked) {
      throw new Error('VERIFICATION_LOCKED');
    }

    if (session.verified) {
      return {
        challenge: toPublicChallenge(session),
        recoveryPass: this.store.recoveries.get(matchId)
      };
    }

    const lost = this.store.reports.get(match.lostReportId);
    const found = this.store.reports.get(match.foundReportId);
    if (!lost || !found) {
      throw new Error('REPORT_NOT_FOUND');
    }

    const traceRunId = createId('run');
    const evaluation = await evaluateChallengeAnswers(session, submission, this.config);

    session.attemptsUsed += 1;
    session.lastEvaluationSummary = evaluation.feedback;

    this.recordTrace({
      traceRunId,
      agent: 'ownership_challenger',
      action: 'grade_claimant_answers',
      mode: evaluation.mode,
      latencyMs: evaluation.latencyMs,
      summary: `Attempt ${session.attemptsUsed}/${session.maxAttempts}: ${evaluation.feedback}`,
      relatedMatchId: matchId
    });

    if (evaluation.passed) {
      session.awaitingApproval = true;
      session.submittedAnswers = session.questions.map((q) => ({
        questionId: q.id,
        prompt: q.prompt,
        answer: submission.answers.find((a) => a.questionId === q.id)?.answer ?? ''
      }));
      match.status = 'awaiting_approval';
      lost.status = 'awaiting_approval';

      this.store.addNotifications(buildApprovalPendingNotifications(match, lost, found));

      this.recordTrace({
        traceRunId,
        agent: 'recovery_courier',
        action: 'await_human_approval',
        mode: 'deterministic-fallback',
        latencyMs: 2,
        summary: `AI checks passed; queued match ${matchId} for human Finder/Staff approval before releasing contact or handover pass.`,
        relatedMatchId: matchId
      });

      return { challenge: toPublicChallenge(session) };
    }

    if (session.attemptsUsed >= session.maxAttempts) {
      session.locked = true;
      match.status = 'locked';
      this.recordTrace({
        traceRunId,
        agent: 'ownership_challenger',
        action: 'enforce_bruteforce_lockout',
        mode: 'deterministic-fallback',
        latencyMs: 1,
        summary: `Locked claim for match ${matchId} after ${session.maxAttempts} failed verification attempts.`,
        relatedMatchId: matchId
      });
    }

    return { challenge: toPublicChallenge(session) };
  }

  async decideApproval(
    matchId: string,
    input: ApprovalDecisionInput
  ): Promise<{
    challenge: VerificationChallenge;
    recoveryPass?: RecoveryPass;
  }> {
    const match = this.store.matches.get(matchId);
    const session = this.store.verifications.get(matchId);
    if (!match) throw new Error('MATCH_NOT_FOUND');
    if (!session || !session.awaitingApproval) {
      throw new Error('NOT_AWAITING_APPROVAL');
    }

    const lost = this.store.reports.get(match.lostReportId);
    const found = this.store.reports.get(match.foundReportId);
    if (!lost || !found) throw new Error('REPORT_NOT_FOUND');

    const traceRunId = createId('run');

    if (input.decision === 'reject') {
      session.awaitingApproval = false;
      session.locked = true;
      session.lastEvaluationSummary = `Release declined by ${input.reviewerName}.`;
      match.status = 'rejected';
      lost.status = 'matched';
      this.store.addNotifications(buildRejectedNotifications(match, lost, input.reviewerName));

      this.recordTrace({
        traceRunId,
        agent: 'recovery_courier',
        action: 'human_review_rejected',
        mode: 'deterministic-fallback',
        latencyMs: 2,
        summary: `Human reviewer (${input.reviewerName}) declined release for match ${matchId}.`,
        relatedMatchId: matchId
      });

      return { challenge: toPublicChallenge(session) };
    }

    session.awaitingApproval = false;
    session.verified = true;
    match.status = 'verified';
    lost.status = 'verified';
    found.status = 'verified';

    const recovery = await issueRecoveryPass(
      match,
      lost,
      found,
      { pickupSlot: input.pickupSlot, approvedBy: input.reviewerName },
      this.config
    );
    this.store.recoveries.set(matchId, recovery.pass);
    this.store.addNotifications(recovery.notifications);

    this.recordTrace({
      traceRunId,
      agent: 'recovery_courier',
      action: 'issue_signed_handover_pass',
      mode: 'deterministic-fallback',
      latencyMs: recovery.latencyMs,
      summary: `Approved by ${input.reviewerName}; scheduled ${recovery.pass.pickupSlot} at ${recovery.pass.pickupDesk} (code ${recovery.pass.handoverCode}).`,
      relatedMatchId: matchId
    });

    return {
      challenge: toPublicChallenge(session),
      recoveryPass: recovery.pass
    };
  }

  completeRecovery(matchId: string, handoverCode: string): RecoveryPass {
    const match = this.store.matches.get(matchId);
    const pass = this.store.recoveries.get(matchId);
    if (!match || !pass) {
      throw new Error('RECOVERY_NOT_FOUND');
    }

    if (pass.handoverCode !== handoverCode.trim().toUpperCase()) {
      throw new Error('INVALID_HANDOVER_CODE');
    }

    if (!pass.recoveredAt) {
      pass.recoveredAt = new Date().toISOString();
      match.status = 'recovered';
      const lost = this.store.reports.get(match.lostReportId);
      const found = this.store.reports.get(match.foundReportId);
      if (lost) lost.status = 'recovered';
      if (found) found.status = 'recovered';

      this.recordTrace({
        traceRunId: createId('run'),
        agent: 'recovery_courier',
        action: 'confirm_item_handover',
        mode: 'deterministic-fallback',
        latencyMs: 1,
        summary: `Confirmed physical handover with code ${pass.handoverCode}; case closed.`,
        relatedMatchId: matchId
      });
    }

    return pass;
  }
}
