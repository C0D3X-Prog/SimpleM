import { AlertCircle, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import type { DeliveryLog, QuotaSummary, Recipient, SmtpRelay } from '../types/mailer';
import type { NavTab } from './Sidebar';

interface OverviewViewProps {
  summary: QuotaSummary;
  relays: SmtpRelay[];
  recipients: Recipient[];
  logs: DeliveryLog[];
  onNavigate: (tab: NavTab) => void;
  onConfigureRelay: (relayId: string) => void;
}

export function OverviewView({
  summary,
  relays,
  recipients,
  logs,
  onNavigate,
  onConfigureRelay,
}: OverviewViewProps) {
  const maxDailyCount = Math.max(
    4,
    ...summary.dailySeries.map((point) => point.sent + point.failed)
  );
  const subscribedCount = recipients.filter((r) => r.status === 'subscribed').length;
  const recentLogs = logs.slice(0, 6);

  return (
    <div className="space-y-6">
      <section aria-label="Key delivery metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-sm text-slate-500">Daily Free Capacity</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {summary.totalDailyCapacity.toLocaleString()} / day
          </p>
          <p className="mt-2 text-xs text-slate-600 flex items-center gap-1.5">
            {summary.meetsThousandTarget ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>Meets 1,000+/day free target</span>
              </>
            ) : (
              <>
                <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                <span>Add relays to reach 1,000/day</span>
              </>
            )}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-sm text-slate-500">Sent Today</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {summary.sentToday.toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {summary.remainingToday.toLocaleString()} remaining in today&apos;s pool
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-sm text-slate-500">Delivery Rate</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {summary.totalSentAllTime + summary.totalFailedAllTime > 0
              ? `${summary.deliveryRate}%`
              : '—'}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {summary.totalSentAllTime + summary.totalFailedAllTime > 0
              ? `${summary.totalSentAllTime.toLocaleString()} sent · ${summary.totalFailedAllTime.toLocaleString()} failed`
              : 'No dispatches recorded yet'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-sm text-slate-500">Subscribed Contacts</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {subscribedCount.toLocaleString()}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {recipients.length.toLocaleString()} total in audience directory
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900">7-Day Dispatch Volume</h2>
              <p className="text-sm text-slate-500">
                Daily emails processed across your SMTP relay pool
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-blue-700 inline-block" aria-hidden="true" />
                Sent
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-red-600 inline-block" aria-hidden="true" />
                Failed
              </span>
            </div>
          </div>

          <div className="h-56 flex items-end justify-between gap-3 pt-4 border-b border-slate-200 pb-3">
            {summary.dailySeries.map((point) => {
              const total = point.sent + point.failed;
              const sentHeight = Math.max(total > 0 ? 8 : 2, Math.round((point.sent / maxDailyCount) * 112));
              const failedHeight = point.failed > 0 ? Math.max(6, Math.round((point.failed / maxDailyCount) * 112)) : 0;
              return (
                <div key={point.date} className="flex-1 flex flex-col items-center justify-end gap-1.5 min-w-0 h-full">
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {total}
                  </span>
                  <div className="w-full max-w-[44px] flex flex-col justify-end gap-0.5">
                    {failedHeight > 0 && (
                      <div
                        className="w-full bg-red-600 rounded-t-sm"
                        style={{ height: `${failedHeight}px` }}
                        title={`${point.label}: ${point.failed} failed`}
                      />
                    )}
                    <div
                      className="w-full bg-blue-700 rounded-t-sm transition-all duration-200"
                      style={{ height: `${sentHeight}px` }}
                      title={`${point.label}: ${point.sent} sent`}
                    />
                  </div>
                  <span className="text-xs text-slate-500 truncate w-full text-center pt-1">
                    {point.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">SMTP Relay Pool</h2>
                <p className="text-sm text-slate-500">
                  Combine free-tier providers for 1,000+ emails/day
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('relays')}
                className="text-sm font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 flex items-center gap-1"
              >
                <span>Manage</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {relays.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-medium text-slate-900">No SMTP relays configured</p>
                <p className="mt-1 text-xs text-slate-500">
                  Add your SMTP host, username, and password to start sending emails.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('relays')}
                  className="mt-4 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-medium hover:bg-blue-800"
                >
                  Add SMTP Relay
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {relays.slice(0, 4).map((relay) => {
                  const pct =
                    relay.dailyLimit > 0
                      ? Math.min(100, Math.round((relay.sentToday / relay.dailyLimit) * 100))
                      : 0;
                  return (
                    <div key={relay.id} className="py-3 first:pt-1 last:pb-1">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {relay.name}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="truncate">
                              {relay.provider} · {relay.enabled ? 'Active' : 'Paused'}
                            </span>
                            {relay.mode === 'smtp' && !relay.hasPassword && (
                              <button
                                type="button"
                                onClick={() => onConfigureRelay(relay.id)}
                                className="text-blue-700 font-medium hover:underline whitespace-nowrap shrink-0"
                              >
                                Set password
                              </button>
                            )}
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-slate-700 shrink-0">
                          {relay.sentToday} / {relay.dailyLimit.toLocaleString()}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            relay.enabled ? 'bg-blue-700' : 'bg-slate-300'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Live SMTP capacity: {summary.smtpDailyCapacity.toLocaleString()}/day
            </span>
            <button
              type="button"
              onClick={() => onNavigate('compose')}
              className="px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-medium hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Send Campaign
            </button>
          </div>
        </section>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent Deliveries</h2>
            <p className="text-sm text-slate-500">Latest messages dispatched through SimpleMailer</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            className="text-sm font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            View all logs
          </button>
        </div>

        {recentLogs.length === 0 ? (
          <div className="p-10 text-center">
            <Mail className="h-8 w-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">No deliveries logged yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Compose your first single or batch email to see delivery events here.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('compose')}
              className="mt-4 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800"
            >
              Compose Email
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">Status</th>
                  <th className="py-2.5 px-4">Recipient</th>
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Relay</th>
                  <th className="py-2.5 px-6 text-right">Dispatched</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-6 whitespace-nowrap">
                      {log.status === 'sent' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Sent
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Failed
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-900 font-medium whitespace-nowrap">
                      {log.recipientEmail}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{log.subject}</td>
                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">{log.relayName}</td>
                    <td className="py-3 px-6 text-right text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(log.sentAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
