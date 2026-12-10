import { z } from 'zod';

export const REPORT_TYPES = ['lost', 'found'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const ITEM_CATEGORIES = [
  'electronics',
  'id-card',
  'wallet',
  'accessories',
  'books-stationery',
  'bottle-gear',
  'keys',
  'bag'
] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const REPORT_STATUSES = [
  'open',
  'matched',
  'verifying',
  'awaiting_approval',
  'verified',
  'recovered'
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const AGENT_NAMES = [
  'intake_analyst',
  'privacy_guard',
  'spatiotemporal_matcher',
  'ownership_challenger',
  'recovery_courier'
] as const;
export type AgentName = (typeof AGENT_NAMES)[number];

export const createReportSchema = z.object({
  type: z.enum(REPORT_TYPES),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
  description: z.string().trim().min(10, 'Please describe the item in at least 10 characters').max(1500),
  category: z.enum(ITEM_CATEGORIES).optional(),
  zoneId: z.string().trim().min(2).max(64),
  locationNote: z.string().trim().max(160).optional().default(''),
  eventTime: z.string().datetime({ message: 'Valid ISO timestamp required' }),
  reporterName: z.string().trim().min(2).max(80),
  reporterContact: z.string().trim().min(3).max(120),
  imageDataUrl: z
    .string()
    .max(2_200_000, 'Image payload too large (max ~1.5 MB)')
    .refine(
      (val) =>
        val === '' ||
        /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(val),
      'Only PNG, JPEG, WEBP, or SVG data URLs are allowed'
    )
    .optional()
    .default(''),
  finderPrivateNotes: z.string().trim().max(500).optional().default('')
});

export type CreateReportInput = z.infer<typeof createReportSchema>;

export interface ExtractedTraits {
  category: ItemCategory;
  colors: string[];
  material: string | null;
  brandOrModel: string | null;
  visibleFeatures: string[];
  uncertaintyNotes: string[];
  privateVerificationFacts: string[];
  altText: string;
  keywords: string[];
}

export interface PrivacySummary {
  redactedDescription: string;
  piiDetected: string[];
  publicSafetyNote: string;
}

export interface ItemReport {
  id: string;
  type: ReportType;
  status: ReportStatus;
  title: string;
  description: string;
  redactedDescription: string;
  piiDetected: string[];
  category: ItemCategory;
  zoneId: string;
  locationNote: string;
  eventTime: string;
  createdAt: string;
  reporterName: string;
  reporterContact: string;
  imageDataUrl: string;
  imageMasked?: boolean;
  traits: ExtractedTraits;
}

export interface SignalBreakdown {
  visualAndTraits: number;
  semanticText: number;
  locationProximity: number;
  temporalPlausibility: number;
  categoryBonus: number;
}

export interface MatchRecord {
  id: string;
  lostReportId: string;
  foundReportId: string;
  confidence: number;
  breakdown: SignalBreakdown;
  rationale: string;
  status: 'suggested' | 'verifying' | 'awaiting_approval' | 'verified' | 'locked' | 'rejected' | 'recovered';
  createdAt: string;
}

export interface ChallengeQuestion {
  id: string;
  prompt: string;
  kind: 'hidden-fact' | 'decoy-check';
}

export interface VerificationChallenge {
  matchId: string;
  attemptsUsed: number;
  maxAttempts: number;
  locked: boolean;
  awaitingApproval: boolean;
  verified: boolean;
  questions: ChallengeQuestion[];
  submittedAnswers?: Array<{ questionId: string; prompt: string; answer: string }>;
  lastEvaluationSummary?: string;
}

export const approvalDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  reviewerName: z.string().trim().min(2).max(80).default('Campus Security Desk'),
  pickupSlot: z.string().trim().min(3).max(120).optional().default('Today 4:00 PM – 6:00 PM')
});

export type ApprovalDecisionInput = z.infer<typeof approvalDecisionSchema>;

export const submitVerificationSchema = z.object({
  claimantName: z.string().trim().min(2).max(80),
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1).max(64),
        answer: z.string().trim().min(1, 'Answer cannot be empty').max(400)
      })
    )
    .min(1)
    .max(5)
});

export type SubmitVerificationInput = z.infer<typeof submitVerificationSchema>;

export interface RecoveryPass {
  matchId: string;
  handoverCode: string;
  signedToken: string;
  qrSvg: string;
  pickupDesk: string;
  pickupSlot: string;
  approvedBy: string;
  expiresAt: string;
  recoveredAt: string | null;
}

export interface NotificationItem {
  id: string;
  dedupKey: string;
  reportId: string;
  matchId: string;
  recipientName: string;
  channel: 'in-app' | 'email-simulated';
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface AgentTraceStep {
  id: string;
  traceRunId: string;
  agent: AgentName;
  action: string;
  mode: 'gemini' | 'deterministic-fallback';
  latencyMs: number;
  summary: string;
  relatedReportId?: string;
  relatedMatchId?: string;
  createdAt: string;
}
