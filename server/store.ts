import type {
  AgentTraceStep,
  ChallengeQuestion,
  ItemReport,
  MatchRecord,
  NotificationItem,
  RecoveryPass
} from '../shared/schemas.js';

export interface ServerVerificationSession {
  matchId: string;
  attemptsUsed: number;
  maxAttempts: number;
  locked: boolean;
  awaitingApproval: boolean;
  verified: boolean;
  questions: Array<ChallengeQuestion & { expectedKeywords: string[]; expectedFact: string }>;
  submittedAnswers?: Array<{ questionId: string; prompt: string; answer: string }>;
  lastEvaluationSummary?: string;
}

export class MemoryStore {
  reports = new Map<string, ItemReport>();
  matches = new Map<string, MatchRecord>();
  verifications = new Map<string, ServerVerificationSession>();
  recoveries = new Map<string, RecoveryPass>();
  notifications: NotificationItem[] = [];
  traces: AgentTraceStep[] = [];

  clear(): void {
    this.reports.clear();
    this.matches.clear();
    this.verifications.clear();
    this.recoveries.clear();
    this.notifications = [];
    this.traces = [];
  }

  listReports(): ItemReport[] {
    return Array.from(this.reports.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  listMatches(): MatchRecord[] {
    return Array.from(this.matches.values()).sort((a, b) => b.confidence - a.confidence);
  }

  listTraces(limit = 60): AgentTraceStep[] {
    return [...this.traces].slice(-limit).reverse();
  }

  listNotifications(): NotificationItem[] {
    return [...this.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /**
   * Appends notifications while enforcing deduplication on `dedupKey`.
   */
  addNotifications(items: NotificationItem[]): number {
    const existingKeys = new Set(this.notifications.map((n) => n.dedupKey));
    let added = 0;
    for (const item of items) {
      if (existingKeys.has(item.dedupKey)) continue;
      existingKeys.add(item.dedupKey);
      this.notifications.push(item);
      added += 1;
    }
    return added;
  }
}
