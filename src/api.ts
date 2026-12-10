import type {
  AgentTraceStep,
  ApprovalDecisionInput,
  CreateReportInput,
  ItemReport,
  MatchRecord,
  NotificationItem,
  RecoveryPass,
  SubmitVerificationInput,
  VerificationChallenge
} from '@shared/schemas';
import type { CampusZone } from '@shared/campus';

export interface EnrichedMatch extends MatchRecord {
  recoveryPass: RecoveryPass | null;
  challengeState: {
    attemptsUsed: number;
    maxAttempts: number;
    locked: boolean;
    awaitingApproval: boolean;
    verified: boolean;
    submittedAnswers?: Array<{ questionId: string; prompt: string; answer: string }>;
  } | null;
}

export interface HealthInfo {
  status: string;
  service: string;
  aiMode: 'gemini-live' | 'deterministic-fallback';
  model: string;
  counts: { reports: number; matches: number; traces: number };
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getHealth: () => requestJson<HealthInfo>('/api/health'),
  getCampusZones: () => requestJson<{ zones: CampusZone[] }>('/api/campus-zones'),
  getReports: () => requestJson<{ reports: ItemReport[] }>('/api/reports'),
  createReport: (payload: CreateReportInput) =>
    requestJson<{ report: ItemReport; matches: MatchRecord[]; traces: AgentTraceStep[] }>(
      '/api/reports',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  getMatches: () => requestJson<{ matches: EnrichedMatch[] }>('/api/matches'),
  initChallenge: (matchId: string) =>
    requestJson<{ challenge: VerificationChallenge }>(`/api/matches/${matchId}/challenge`, {
      method: 'POST'
    }),
  submitVerification: (matchId: string, payload: SubmitVerificationInput) =>
    requestJson<{ challenge: VerificationChallenge; recoveryPass?: RecoveryPass }>(
      `/api/matches/${matchId}/verify`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  approveMatch: (matchId: string, payload: ApprovalDecisionInput) =>
    requestJson<{ challenge: VerificationChallenge; recoveryPass?: RecoveryPass }>(
      `/api/matches/${matchId}/approve`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  completeRecovery: (matchId: string, handoverCode: string) =>
    requestJson<{ recoveryPass: RecoveryPass }>(`/api/matches/${matchId}/recover`, {
      method: 'POST',
      body: JSON.stringify({ handoverCode })
    }),
  getNotifications: () => requestJson<{ notifications: NotificationItem[] }>('/api/notifications'),
  markNotificationRead: (id: string) =>
    requestJson<{ notification: NotificationItem }>(`/api/notifications/${id}/read`, {
      method: 'POST'
    }),
  getTraces: () => requestJson<{ traces: AgentTraceStep[] }>('/api/traces'),
  resetDemo: () => requestJson<{ status: string }>('/api/demo/reset', { method: 'POST' })
};
