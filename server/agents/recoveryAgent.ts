import QRCode from 'qrcode';
import { CAMPUS_ZONE_MAP } from '../../shared/campus.js';
import type { AppConfig } from '../config.js';
import { createId, generateHandoverCode, signHandoverToken } from '../security.js';
import type { ItemReport, MatchRecord, NotificationItem, RecoveryPass } from '../../shared/schemas.js';

export function buildMatchNotifications(
  match: MatchRecord,
  lostReport: ItemReport,
  foundReport: ItemReport
): NotificationItem[] {
  const now = new Date().toISOString();
  const pct = Math.round(match.confidence * 100);
  return [
    {
      id: createId('notif'),
      dedupKey: `match-suggested:${match.id}:${lostReport.id}`,
      reportId: lostReport.id,
      matchId: match.id,
      recipientName: lostReport.reporterName,
      channel: 'in-app',
      title: `Potential ${pct}% match found for "${lostReport.title}"`,
      message: `A found report ("${foundReport.title}") was flagged near ${CAMPUS_ZONE_MAP.get(foundReport.zoneId)?.name ?? foundReport.zoneId}. Complete ownership verification to request release.`,
      createdAt: now,
      read: false
    },
    {
      id: createId('notif'),
      dedupKey: `match-suggested:${match.id}:${foundReport.id}`,
      reportId: foundReport.id,
      matchId: match.id,
      recipientName: foundReport.reporterName,
      channel: 'email-simulated',
      title: `Matched claimant flagged for "${foundReport.title}"`,
      message: `TraceBack AI linked a matching lost report (${pct}% confidence). Hold the item safely until verification & approval complete.`,
      createdAt: now,
      read: false
    }
  ];
}

export function buildApprovalPendingNotifications(
  match: MatchRecord,
  lostReport: ItemReport,
  foundReport: ItemReport
): NotificationItem[] {
  const now = new Date().toISOString();
  return [
    {
      id: createId('notif'),
      dedupKey: `approval-pending:${match.id}:${foundReport.id}`,
      reportId: foundReport.id,
      matchId: match.id,
      recipientName: foundReport.reporterName,
      channel: 'in-app',
      title: `Claimant passed AI quiz — Finder/Staff Approval Needed`,
      message: `${lostReport.reporterName} passed hidden-clue verification for "${foundReport.title}". Review answers and approve release to schedule pickup.`,
      createdAt: now,
      read: false
    }
  ];
}

export function buildRejectedNotifications(
  match: MatchRecord,
  lostReport: ItemReport,
  reviewerName: string
): NotificationItem[] {
  return [
    {
      id: createId('notif'),
      dedupKey: `claim-rejected:${match.id}:${lostReport.id}`,
      reportId: lostReport.id,
      matchId: match.id,
      recipientName: lostReport.reporterName,
      channel: 'in-app',
      title: `Claim review declined by ${reviewerName}`,
      message: `Release for "${lostReport.title}" was declined during human-in-the-loop review. Contact Campus Security Desk if you have additional proof.`,
      createdAt: new Date().toISOString(),
      read: false
    }
  ];
}

export async function issueRecoveryPass(
  match: MatchRecord,
  lostReport: ItemReport,
  foundReport: ItemReport,
  options: { pickupSlot: string; approvedBy: string },
  config: AppConfig
): Promise<{
  pass: RecoveryPass;
  notifications: NotificationItem[];
  latencyMs: number;
}> {
  const start = Date.now();
  const handoverCode = generateHandoverCode();
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
  const signedToken = signHandoverToken(
    { matchId: match.id, handoverCode, expiresAt },
    config.handoverSecret
  );

  const pickupDesk =
    CAMPUS_ZONE_MAP.get(foundReport.zoneId)?.recoveryDesk ?? 'Main Campus Security Gatehouse';

  const qrSvg = await QRCode.toString(
    JSON.stringify({
      matchId: match.id,
      code: handoverCode,
      desk: pickupDesk,
      slot: options.pickupSlot
    }),
    { type: 'svg', margin: 1, width: 160 }
  );

  const now = new Date().toISOString();
  const notifications: NotificationItem[] = [
    {
      id: createId('notif'),
      dedupKey: `pass-issued:${match.id}:${lostReport.id}`,
      reportId: lostReport.id,
      matchId: match.id,
      recipientName: lostReport.reporterName,
      channel: 'in-app',
      title: `Approved! Handover Code ${handoverCode}`,
      message: `Approved by ${options.approvedBy}. Present code ${handoverCode} or your QR pass at ${pickupDesk} (${options.pickupSlot}). Finder contact: ${foundReport.reporterContact}.`,
      createdAt: now,
      read: false
    },
    {
      id: createId('notif'),
      dedupKey: `pass-issued:${match.id}:${foundReport.id}`,
      reportId: foundReport.id,
      matchId: match.id,
      recipientName: foundReport.reporterName,
      channel: 'email-simulated',
      title: `Release Approved for "${foundReport.title}"`,
      message: `Handover scheduled (${options.pickupSlot}) at ${pickupDesk} with code ${handoverCode}. Claimant contact: ${lostReport.reporterContact}.`,
      createdAt: now,
      read: false
    }
  ];

  return {
    pass: {
      matchId: match.id,
      handoverCode,
      signedToken,
      qrSvg,
      pickupDesk,
      pickupSlot: options.pickupSlot,
      approvedBy: options.approvedBy,
      expiresAt,
      recoveredAt: null
    },
    notifications,
    latencyMs: Math.max(1, Date.now() - start)
  };
}
