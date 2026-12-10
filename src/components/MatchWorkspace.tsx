import { useState, type FormEvent } from 'react';
import { ShieldCheck, Lock, CheckCircle2, QrCode, UserCheck, XCircle } from 'lucide-react';
import { CAMPUS_ZONE_MAP } from '@shared/campus';
import type { ItemReport, VerificationChallenge } from '@shared/schemas';
import type { EnrichedMatch } from '../api';

interface MatchWorkspaceProps {
  matches: EnrichedMatch[];
  reportsById: Map<string, ItemReport>;
  challenges: Record<string, VerificationChallenge>;
  onStartChallenge: (matchId: string) => Promise<void>;
  onSubmitAnswers: (
    matchId: string,
    claimantName: string,
    answers: Array<{ questionId: string; answer: string }>
  ) => Promise<void>;
  onApproveDecision: (
    matchId: string,
    decision: 'approve' | 'reject',
    reviewerName: string,
    pickupSlot: string
  ) => Promise<void>;
  onConfirmRecovery: (matchId: string, handoverCode: string) => Promise<void>;
}

const PICKUP_SLOTS = [
  'Today 4:00 PM – 6:00 PM',
  'Tomorrow 10:00 AM – 12:00 PM',
  'Tomorrow 2:00 PM – 4:00 PM',
  'Weekend Desk (11:00 AM – 3:00 PM)'
];

export function MatchWorkspace({
  matches,
  reportsById,
  challenges,
  onStartChallenge,
  onSubmitAnswers,
  onApproveDecision,
  onConfirmRecovery
}: MatchWorkspaceProps) {
  const [claimantNames, setClaimantNames] = useState<Record<string, string>>({});
  const [answersMap, setAnswersMap] = useState<Record<string, Record<string, string>>>({});
  const [reviewerNames, setReviewerNames] = useState<Record<string, string>>({});
  const [pickupSlots, setPickupSlots] = useState<Record<string, string>>({});
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [busyMatchId, setBusyMatchId] = useState<string | null>(null);

  if (matches.length === 0) {
    return (
      <section className="panel" aria-labelledby="matches-heading">
        <h2 id="matches-heading">Candidate Matches &amp; Verification</h2>
        <p className="muted">
          No candidate matches yet. Submit a lost or found report to trigger the Spatio-Temporal Matcher Agent.
        </p>
      </section>
    );
  }

  return (
    <section className="panel" aria-labelledby="matches-heading">
      <h2 id="matches-heading" style={{ marginBottom: '0.3rem' }}>
        Candidate Matches &amp; Verification Pipeline
      </h2>
      <p className="muted" style={{ marginTop: 0, marginBottom: '1rem' }}>
        Two-stage matching + non-leaking hidden-clue quiz + human Finder/Staff approval gate before releasing contact info or QR handover pass.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {matches.map((match) => {
          const lost = reportsById.get(match.lostReportId);
          const found = reportsById.get(match.foundReportId);
          if (!lost || !found) return null;

          const challenge = challenges[match.id];
          const pct = Math.round(match.confidence * 100);
          const busy = busyMatchId === match.id;
          const isAwaitingApproval =
            match.status === 'awaiting_approval' ||
            Boolean(challenge?.awaitingApproval) ||
            Boolean(match.challengeState?.awaitingApproval);
          const submittedAnswers =
            challenge?.submittedAnswers ?? match.challengeState?.submittedAnswers ?? [];

          const handleVerifySubmit = async (e: FormEvent) => {
            e.preventDefault();
            if (!challenge) return;
            setBusyMatchId(match.id);
            try {
              const name = claimantNames[match.id] || lost.reporterName;
              const matchAnswers = answersMap[match.id] ?? {};
              await onSubmitAnswers(
                match.id,
                name,
                challenge.questions.map((q) => ({
                  questionId: q.id,
                  answer: matchAnswers[q.id] ?? ''
                }))
              );
            } finally {
              setBusyMatchId(null);
            }
          };

          const handleApprovalSubmit = async (decision: 'approve' | 'reject') => {
            setBusyMatchId(match.id);
            try {
              await onApproveDecision(
                match.id,
                decision,
                reviewerNames[match.id] || found.reporterName,
                pickupSlots[match.id] || PICKUP_SLOTS[0]
              );
            } finally {
              setBusyMatchId(null);
            }
          };

          const handleRecoverSubmit = async (e: FormEvent) => {
            e.preventDefault();
            setBusyMatchId(match.id);
            try {
              await onConfirmRecovery(
                match.id,
                codeInputs[match.id] ?? match.recoveryPass?.handoverCode ?? ''
              );
            } finally {
              setBusyMatchId(null);
            }
          };

          return (
            <article
              key={match.id}
              className="item-card"
              aria-label={`Match between ${lost.title} and ${found.title}, ${pct}% confidence`}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="pill accent">{pct}% Match Confidence</span>
                  <span
                    className={`pill ${
                      match.status === 'locked' || match.status === 'rejected'
                        ? 'danger'
                        : match.status === 'awaiting_approval'
                          ? 'lost'
                          : 'found'
                    }`}
                  >
                    Status: {match.status.replace('_', ' ').toUpperCase()}
                  </span>
                </div>
                <span className="muted">Match ID: {match.id}</span>
              </div>

              <p style={{ margin: '0.25rem 0' }}>{match.rationale}</p>

              {/* Pair comparison */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '0.75rem'
                }}
              >
                <div style={{ background: '#0b1120', padding: '0.7rem', borderRadius: '8px' }}>
                  <span className="pill lost" style={{ marginBottom: '0.35rem' }}>
                    LOST
                  </span>
                  <div style={{ fontWeight: 700 }}>{lost.title}</div>
                  <div className="muted">
                    {CAMPUS_ZONE_MAP.get(lost.zoneId)?.name ?? lost.zoneId} • {lost.reporterName}
                  </div>
                  <p style={{ fontSize: '0.84rem', marginBottom: 0 }}>{lost.redactedDescription}</p>
                </div>

                <div style={{ background: '#0b1120', padding: '0.7rem', borderRadius: '8px' }}>
                  <span className="pill found" style={{ marginBottom: '0.35rem' }}>
                    FOUND {found.imageMasked ? '• PHOTO PROTECTED' : ''}
                  </span>
                  <div style={{ fontWeight: 700 }}>{found.title}</div>
                  <div className="muted">
                    {CAMPUS_ZONE_MAP.get(found.zoneId)?.name ?? found.zoneId} • {found.reporterName}
                  </div>
                  <p style={{ fontSize: '0.84rem', marginBottom: 0 }}>{found.redactedDescription}</p>
                </div>
              </div>

              {/* Signal breakdown */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                  gap: '0.55rem'
                }}
              >
                {[
                  ['Visual & Traits', match.breakdown.visualAndTraits],
                  ['Semantic Text', match.breakdown.semanticText],
                  ['Campus Zone', match.breakdown.locationProximity],
                  ['Time Window', match.breakdown.temporalPlausibility]
                ].map(([label, val]) => {
                  const num = Math.round(Number(val) * 100);
                  return (
                    <div key={String(label)}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: '0.78rem',
                          marginBottom: '0.2rem'
                        }}
                      >
                        <span>{label}</span>
                        <span>{num}%</span>
                      </div>
                      <div className="bar-track" aria-hidden="true">
                        <div className="bar-fill" style={{ width: `${num}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Stage 4: Recovery pass unlocked */}
              {match.recoveryPass ? (
                <div
                  style={{
                    background: '#0b1120',
                    border: '1px solid var(--found)',
                    borderRadius: '10px',
                    padding: '0.85rem',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '1rem',
                    alignItems: 'center'
                  }}
                >
                  <div className="qr-box">
                    <img
                      src={`data:image/svg+xml;utf8,${encodeURIComponent(match.recoveryPass.qrSvg)}`}
                      alt={`Recovery QR code for handover code ${match.recoveryPass.handoverCode}`}
                      width={120}
                      height={120}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: '220px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
                      <QrCode size={18} aria-hidden="true" />
                      Handover Code:{' '}
                      <span style={{ color: '#6ee7b7' }}>{match.recoveryPass.handoverCode}</span>
                    </div>
                    <p className="muted" style={{ margin: '0.25rem 0' }}>
                      Pickup Desk: <strong>{match.recoveryPass.pickupDesk}</strong>
                    </p>
                    <p className="muted" style={{ margin: '0.2rem 0' }}>
                      Scheduled Slot: <strong>{match.recoveryPass.pickupSlot}</strong> • Approved by{' '}
                      {match.recoveryPass.approvedBy}
                    </p>
                    <p className="muted" style={{ margin: '0.2rem 0' }}>
                      Released Contact: <strong>{found.reporterContact}</strong>
                    </p>
                    {match.recoveryPass.recoveredAt ? (
                      <div className="pill found" style={{ marginTop: '0.4rem' }}>
                        <CheckCircle2 size={14} aria-hidden="true" />
                        Recovered at {new Date(match.recoveryPass.recoveredAt).toLocaleString()}
                      </div>
                    ) : (
                      <form
                        onSubmit={handleRecoverSubmit}
                        style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}
                      >
                        <label htmlFor={`code-${match.id}`} className="sr-only">
                          Enter handover code to confirm recovery
                        </label>
                        <input
                          id={`code-${match.id}`}
                          className="input"
                          style={{ maxWidth: '170px' }}
                          placeholder="Enter handover code"
                          value={codeInputs[match.id] ?? match.recoveryPass.handoverCode}
                          onChange={(e) =>
                            setCodeInputs((prev) => ({ ...prev, [match.id]: e.target.value }))
                          }
                        />
                        <button type="submit" className="btn btn-primary" disabled={busy}>
                          Confirm Physical Handover
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              ) : isAwaitingApproval ? (
                /* Stage 3: Human-in-the-loop Finder/Staff Approval & Slot Scheduler */
                <div
                  style={{
                    background: '#0b1120',
                    border: '1px solid var(--lost)',
                    borderRadius: '10px',
                    padding: '0.9rem'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      marginBottom: '0.6rem'
                    }}
                  >
                    <strong>Human-in-the-Loop Review Gate (Finder / Campus Staff)</strong>
                    <span className="pill lost">AI Passed — Awaiting Human Approval</span>
                  </div>

                  <p className="muted" style={{ marginTop: 0 }}>
                    Review the claimant&apos;s answers below and schedule a pickup window before releasing contact info and the QR handover code.
                  </p>

                  {submittedAnswers.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                        marginBottom: '0.75rem'
                      }}
                    >
                      {submittedAnswers.map((item) => (
                        <div
                          key={item.questionId}
                          style={{
                            background: '#111827',
                            border: '1px solid var(--border)',
                            borderRadius: '8px',
                            padding: '0.55rem 0.7rem',
                            fontSize: '0.84rem'
                          }}
                        >
                          <div className="muted">{item.prompt}</div>
                          <div>
                            Claimant Answer: <strong>{item.answer}</strong>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                      gap: '0.65rem'
                    }}
                  >
                    <div className="field-group" style={{ marginBottom: 0 }}>
                      <label htmlFor={`reviewer-${match.id}`}>Approving Finder / Staff Name</label>
                      <input
                        id={`reviewer-${match.id}`}
                        className="input"
                        value={reviewerNames[match.id] ?? found.reporterName}
                        onChange={(e) =>
                          setReviewerNames((prev) => ({ ...prev, [match.id]: e.target.value }))
                        }
                      />
                    </div>
                    <div className="field-group" style={{ marginBottom: 0 }}>
                      <label htmlFor={`slot-${match.id}`}>Handover Time Slot</label>
                      <select
                        id={`slot-${match.id}`}
                        className="select"
                        value={pickupSlots[match.id] ?? PICKUP_SLOTS[0]}
                        onChange={(e) =>
                          setPickupSlots((prev) => ({ ...prev, [match.id]: e.target.value }))
                        }
                      >
                        {PICKUP_SLOTS.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginTop: '0.8rem' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => handleApprovalSubmit('approve')}
                    >
                      <UserCheck size={16} aria-hidden="true" />
                      Approve Release &amp; Issue QR Pass
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() => handleApprovalSubmit('reject')}
                    >
                      <XCircle size={16} aria-hidden="true" />
                      Decline Release
                    </button>
                  </div>
                </div>
              ) : match.status === 'rejected' || match.status === 'locked' || match.challengeState?.locked ? (
                <div className="pill danger">
                  <Lock size={14} aria-hidden="true" />
                  {match.status === 'rejected'
                    ? 'Claim declined during human review. Escalate to Campus Security Desk.'
                    : 'Claim locked after 3 failed verification attempts. Escalate to Campus Security.'}
                </div>
              ) : challenge ? (
                <form
                  onSubmit={handleVerifySubmit}
                  style={{
                    background: '#0b1120',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '0.85rem'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      marginBottom: '0.6rem'
                    }}
                  >
                    <strong>Ownership Challenger Quiz</strong>
                    <span className={`pill ${challenge.locked ? 'danger' : 'accent'}`}>
                      Attempts: {challenge.attemptsUsed} / {challenge.maxAttempts}
                    </span>
                  </div>

                  {challenge.lastEvaluationSummary && (
                    <p
                      role="status"
                      className={`alert-banner ${challenge.verified ? 'success' : 'error'}`}
                      style={{ marginBottom: '0.75rem' }}
                    >
                      {challenge.lastEvaluationSummary}
                    </p>
                  )}

                  <div className="field-group">
                    <label htmlFor={`claimant-${match.id}`}>Claimant Name</label>
                    <input
                      id={`claimant-${match.id}`}
                      className="input"
                      required
                      value={claimantNames[match.id] ?? lost.reporterName}
                      onChange={(e) =>
                        setClaimantNames((prev) => ({ ...prev, [match.id]: e.target.value }))
                      }
                    />
                  </div>

                  {challenge.questions.map((q, index) => (
                    <div className="field-group" key={q.id}>
                      <label htmlFor={`q-${q.id}`}>
                        Q{index + 1}: {q.prompt}
                      </label>
                      <input
                        id={`q-${q.id}`}
                        className="input"
                        required
                        placeholder="Enter exact detail..."
                        value={answersMap[match.id]?.[q.id] ?? ''}
                        onChange={(e) =>
                          setAnswersMap((prev) => ({
                            ...prev,
                            [match.id]: { ...(prev[match.id] ?? {}), [q.id]: e.target.value }
                          }))
                        }
                      />
                    </div>
                  ))}

                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    <ShieldCheck size={16} aria-hidden="true" />
                    {busy ? 'Evaluating Answers...' : 'Submit Ownership Verification'}
                  </button>
                </form>
              ) : (
                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={async () => {
                      setBusyMatchId(match.id);
                      try {
                        await onStartChallenge(match.id);
                      } finally {
                        setBusyMatchId(null);
                      }
                    }}
                  >
                    <ShieldCheck size={16} aria-hidden="true" />
                    {busy ? 'Generating Challenge...' : 'Verify Ownership to Claim'}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
