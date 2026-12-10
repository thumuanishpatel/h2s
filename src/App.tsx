import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, PlusCircle, Map as MapIcon, RotateCcw, Shield } from 'lucide-react';
import { CAMPUS_ZONE_MAP } from '@shared/campus';
import type {
  AgentTraceStep,
  CreateReportInput,
  ItemReport,
  NotificationItem,
  VerificationChallenge
} from '@shared/schemas';
import { api, type EnrichedMatch, type HealthInfo } from './api';
import { CampusMap } from './components/CampusMap';
import { ReportForm } from './components/ReportForm';
import { MatchWorkspace } from './components/MatchWorkspace';
import { AgentTracePanel } from './components/AgentTracePanel';

type ActiveTab = 'board' | 'report' | 'map';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('board');
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [reports, setReports] = useState<ItemReport[]>([]);
  const [matches, setMatches] = useState<EnrichedMatch[]>([]);
  const [traces, setTraces] = useState<AgentTraceStep[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [challenges, setChallenges] = useState<Record<string, VerificationChallenge>>({});
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const refreshAll = useCallback(async () => {
    const [h, r, m, n, t] = await Promise.all([
      api.getHealth(),
      api.getReports(),
      api.getMatches(),
      api.getNotifications(),
      api.getTraces()
    ]);
    setHealth(h);
    setReports(r.reports);
    setMatches(m.matches);
    setNotifications(n.notifications);
    setTraces(t.traces);
  }, []);

  useEffect(() => {
    refreshAll().catch((err) =>
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to load workspace' })
    );
  }, [refreshAll]);

  const reportsById = useMemo(
    () => new Map<string, ItemReport>(reports.map((r) => [r.id, r])),
    [reports]
  );

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (typeFilter !== 'all' && r.type !== typeFilter) return false;
      if (selectedZoneId && r.zoneId !== selectedZoneId) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.redactedDescription.toLowerCase().includes(q) ||
        r.traits.colors.some((c) => c.toLowerCase().includes(q)) ||
        (r.traits.brandOrModel ?? '').toLowerCase().includes(q)
      );
    });
  }, [reports, typeFilter, selectedZoneId, searchQuery]);

  const handleCreateReport = async (payload: CreateReportInput) => {
    setSubmitting(true);
    setBanner(null);
    try {
      const res = await api.createReport(payload);
      await refreshAll();
      setActiveTab('board');
      setBanner({
        kind: 'success',
        text:
          res.matches.length > 0
            ? `Report "${res.report.title}" logged! Spatio-Temporal Matcher found ${res.matches.length} candidate match(es).`
            : `Report "${res.report.title}" analyzed by Intake & Privacy agents and added to the board.`
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to submit report'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartChallenge = async (matchId: string) => {
    setBanner(null);
    try {
      const res = await api.initChallenge(matchId);
      setChallenges((prev) => ({ ...prev, [matchId]: res.challenge }));
      await refreshAll();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to start challenge'
      });
    }
  };

  const handleSubmitAnswers = async (
    matchId: string,
    claimantName: string,
    answers: Array<{ questionId: string; answer: string }>
  ) => {
    setBanner(null);
    try {
      const res = await api.submitVerification(matchId, { claimantName, answers });
      setChallenges((prev) => ({ ...prev, [matchId]: res.challenge }));
      await refreshAll();
      if (res.challenge.awaitingApproval) {
        setBanner({
          kind: 'success',
          text: 'Ownership quiz passed! Now awaiting Finder/Staff human-in-the-loop approval to schedule pickup and unlock QR pass.'
        });
      }
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Verification failed'
      });
    }
  };

  const handleApproveDecision = async (
    matchId: string,
    decision: 'approve' | 'reject',
    reviewerName: string,
    pickupSlot: string
  ) => {
    setBanner(null);
    try {
      const res = await api.approveMatch(matchId, { decision, reviewerName, pickupSlot });
      setChallenges((prev) => ({ ...prev, [matchId]: res.challenge }));
      await refreshAll();
      if (res.recoveryPass) {
        setBanner({
          kind: 'success',
          text: `Approved by ${reviewerName}! Handover code ${res.recoveryPass.handoverCode} scheduled for ${res.recoveryPass.pickupSlot}.`
        });
      } else {
        setBanner({
          kind: 'error',
          text: `Claim release declined by ${reviewerName}.`
        });
      }
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to process approval decision'
      });
    }
  };

  const handleConfirmRecovery = async (matchId: string, handoverCode: string) => {
    setBanner(null);
    try {
      const res = await api.completeRecovery(matchId, handoverCode);
      await refreshAll();
      setBanner({
        kind: 'success',
        text: `Recovery confirmed with code ${res.recoveryPass.handoverCode}. Case closed!`
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to complete recovery'
      });
    }
  };

  const handleResetDemo = async () => {
    setBanner(null);
    try {
      await api.resetDemo();
      setChallenges({});
      setSelectedZoneId(null);
      await refreshAll();
      setBanner({ kind: 'success', text: 'Demo campus dataset and agent traces reset cleanly.' });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to reset demo'
      });
    }
  };

  const recoveredCount = matches.filter((m) => m.status === 'recovered').length;

  return (
    <>
      <a href="#main-workspace" className="skip-link">
        Skip to main workspace
      </a>

      <div className="app-shell">
        <header className="topbar">
          <div className="brand">
            <div className="brand-icon" aria-hidden="true">
              <Shield size={22} />
            </div>
            <div>
              <h1>TraceBack AI</h1>
              <p>Multi-Agent Campus Lost &amp; Found Detective</p>
            </div>
          </div>

          <div className="header-actions">
            <span className="pill accent">
              AI Mode: {health?.aiMode === 'gemini-live' ? 'Gemini Live' : 'Deterministic Fallback'}
            </span>
            <button type="button" className="btn" onClick={handleResetDemo}>
              <RotateCcw size={15} aria-hidden="true" />
              Reset Demo
            </button>
          </div>
        </header>

        <section className="stats-row" aria-label="Platform metrics">
          <div className="stat-card">
            <div className="stat-label">Active Reports</div>
            <div className="stat-value">{reports.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Matched Pairs</div>
            <div className="stat-value">{matches.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Items Recovered</div>
            <div className="stat-value">{recoveredCount}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Agent Steps Logged</div>
            <div className="stat-value">{traces.length}</div>
          </div>
        </section>

        <nav className="tablist" role="tablist" aria-label="Workspace views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'board'}
            className="tab-btn"
            onClick={() => setActiveTab('board')}
          >
            <Search size={16} aria-hidden="true" />
            Detective Board &amp; Matches
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'report'}
            className="tab-btn"
            onClick={() => setActiveTab('report')}
          >
            <PlusCircle size={16} aria-hidden="true" />
            Report Lost / Found Item
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'map'}
            className="tab-btn"
            onClick={() => setActiveTab('map')}
          >
            <MapIcon size={16} aria-hidden="true" />
            Campus Spatial Map
          </button>
        </nav>

        {banner && (
          <div role="status" aria-live="polite" className={`alert-banner ${banner.kind}`}>
            {banner.text}
          </div>
        )}

        <main id="main-workspace" className="grid-two">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {activeTab === 'report' && (
              <ReportForm onSubmit={handleCreateReport} submitting={submitting} />
            )}

            {activeTab === 'map' && (
              <CampusMap
                reports={reports}
                selectedZoneId={selectedZoneId}
                onSelectZone={(z) => {
                  setSelectedZoneId(z);
                  if (z) setActiveTab('board');
                }}
              />
            )}

            {activeTab === 'board' && (
              <>
                <MatchWorkspace
                  matches={matches}
                  reportsById={reportsById}
                  challenges={challenges}
                  onStartChallenge={handleStartChallenge}
                  onSubmitAnswers={handleSubmitAnswers}
                  onApproveDecision={handleApproveDecision}
                  onConfirmRecovery={handleConfirmRecovery}
                />

                <section className="panel" aria-labelledby="reports-feed-heading">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.75rem',
                      marginBottom: '0.9rem'
                    }}
                  >
                    <h2 id="reports-feed-heading" style={{ margin: 0 }}>
                      Campus Reports Feed ({filteredReports.length})
                    </h2>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                      <label htmlFor="feed-search" className="sr-only">
                        Search reports
                      </label>
                      <input
                        id="feed-search"
                        className="input"
                        style={{ width: '210px' }}
                        placeholder="Search title, color, brand..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                      <label htmlFor="feed-type" className="sr-only">
                        Filter by report type
                      </label>
                      <select
                        id="feed-type"
                        className="select"
                        style={{ width: '130px' }}
                        value={typeFilter}
                        onChange={(e) => setTypeFilter(e.target.value as 'all' | 'lost' | 'found')}
                      >
                        <option value="all">All Types</option>
                        <option value="lost">Lost Only</option>
                        <option value="found">Found Only</option>
                      </select>
                    </div>
                  </div>

                  {selectedZoneId && (
                    <div style={{ marginBottom: '0.75rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <span className="pill accent">
                        Filtered by zone: {CAMPUS_ZONE_MAP.get(selectedZoneId)?.name ?? selectedZoneId}
                      </span>
                      <button type="button" className="btn" onClick={() => setSelectedZoneId(null)}>
                        Clear
                      </button>
                    </div>
                  )}

                  <div className="cards-grid">
                    {filteredReports.map((report) => (
                      <article key={report.id} className="item-card">
                        {report.imageDataUrl && (
                          <img
                            src={report.imageDataUrl}
                            alt={report.traits.altText}
                            className="item-thumb"
                          />
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <span className={`pill ${report.type}`}>
                            {report.type.toUpperCase()} • {report.category}
                          </span>
                          <span className="pill">{report.status}</span>
                        </div>
                        <h3 style={{ margin: '0.15rem 0', fontSize: '1rem' }}>{report.title}</h3>
                        <p className="muted" style={{ margin: 0 }}>
                          {CAMPUS_ZONE_MAP.get(report.zoneId)?.name ?? report.zoneId} •{' '}
                          {new Date(report.eventTime).toLocaleString()}
                        </p>
                        <p style={{ margin: 0, fontSize: '0.86rem' }}>{report.redactedDescription}</p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                          {report.traits.material && (
                            <span className="pill">Material: {report.traits.material}</span>
                          )}
                          {report.imageMasked && (
                            <span className="pill accent">Finder Photo Protected</span>
                          )}
                          {report.piiDetected.length > 0 && (
                            <span className="pill accent">
                              PII Redacted: {report.piiDetected.join(', ')}
                            </span>
                          )}
                        </div>
                        {report.traits.uncertaintyNotes.length > 0 && (
                          <p className="muted" style={{ margin: 0, fontSize: '0.77rem' }}>
                            Vision note: {report.traits.uncertaintyNotes[0]}
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              </>
            )}
          </div>

          <aside aria-label="Agent collaboration trace and alerts">
            <AgentTracePanel
              traces={traces}
              notifications={notifications}
              onMarkRead={async (id) => {
                await api.markNotificationRead(id);
                await refreshAll();
              }}
            />
          </aside>
        </main>

        <footer style={{ marginTop: '2rem', textAlign: 'center' }} className="muted">
          TraceBack AI • 5-Agent Collaborative Workflow (Intake, Privacy, Spatio-Temporal Matcher,
          Ownership Challenger, Recovery Courier)
        </footer>
      </div>
    </>
  );
}
