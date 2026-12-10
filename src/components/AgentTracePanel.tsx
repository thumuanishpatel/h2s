import { Bot, Bell, Check } from 'lucide-react';
import type { AgentTraceStep, NotificationItem } from '@shared/schemas';

interface AgentTracePanelProps {
  traces: AgentTraceStep[];
  notifications: NotificationItem[];
  onMarkRead: (id: string) => Promise<void>;
}

const AGENT_LABELS: Record<AgentTraceStep['agent'], string> = {
  intake_analyst: 'Intake Analyst',
  privacy_guard: 'Privacy Guard',
  spatiotemporal_matcher: 'Spatio-Temporal Matcher',
  ownership_challenger: 'Ownership Challenger',
  recovery_courier: 'Recovery Courier'
};

export function AgentTracePanel({
  traces,
  notifications,
  onMarkRead
}: AgentTracePanelProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <section className="panel" aria-labelledby="notifications-heading">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <Bell size={18} aria-hidden="true" />
          <h2 id="notifications-heading" style={{ margin: 0, fontSize: '1.08rem' }}>
            Agent Alerts ({notifications.filter((n) => !n.read).length} unread)
          </h2>
        </div>

        {notifications.length === 0 ? (
          <p className="muted">No notifications dispatched yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '260px', overflowY: 'auto' }}>
            {notifications.map((n) => (
              <div
                key={n.id}
                className="item-card"
                style={{ opacity: n.read ? 0.72 : 1, padding: '0.7rem' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.88rem' }}>{n.title}</strong>
                  {!n.read && (
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
                      onClick={() => onMarkRead(n.id)}
                      aria-label={`Mark notification ${n.title} as read`}
                    >
                      <Check size={13} aria-hidden="true" />
                      Read
                    </button>
                  )}
                </div>
                <div className="muted">
                  To: {n.recipientName} ({n.channel})
                </div>
                <p style={{ margin: 0, fontSize: '0.83rem' }}>{n.message}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="trace-heading">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.65rem' }}>
          <Bot size={18} aria-hidden="true" />
          <h2 id="trace-heading" style={{ margin: 0, fontSize: '1.08rem' }}>
            Live Multi-Agent Trace
          </h2>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Inspectable collaboration log across all 5 specialized agents.
        </p>

        <div className="trace-list" aria-live="polite">
          {traces.map((step) => (
            <div className="trace-row" key={step.id}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.35rem',
                  marginBottom: '0.25rem'
                }}
              >
                <strong>{AGENT_LABELS[step.agent]}</strong>
                <span className="pill" style={{ fontSize: '0.72rem', padding: '0.15rem 0.5rem' }}>
                  {step.mode} • {step.latencyMs}ms
                </span>
              </div>
              <div className="muted" style={{ fontSize: '0.76rem', marginBottom: '0.2rem' }}>
                Action: <code>{step.action}</code>
              </div>
              <div>{step.summary}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
