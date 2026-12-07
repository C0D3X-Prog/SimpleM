import { useCallback, useEffect, useState } from 'react';
import { Menu, Send, Server } from 'lucide-react';
import { Sidebar, type NavTab } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { ComposeView } from './components/ComposeView';
import { RecipientsView } from './components/RecipientsView';
import { RelaysView } from './components/RelaysView';
import { LogsView } from './components/LogsView';
import type {
  DeliveryLog,
  EmailTemplate,
  QuotaSummary,
  Recipient,
  SmtpRelay,
} from './types/mailer';

interface DashboardPayload {
  relays: SmtpRelay[];
  recipients: Recipient[];
  logs: DeliveryLog[];
  templates: EmailTemplate[];
  summary: QuotaSummary;
}

const VIEW_TITLES: Record<NavTab, string> = {
  overview: 'Overview',
  compose: 'Compose & Send',
  recipients: 'Recipients',
  relays: 'SMTP Relays',
  logs: 'Delivery Logs',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [pendingEditRelayId, setPendingEditRelayId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard');
      if (!res.ok) {
        throw new Error('Failed to load dashboard data');
      }
      const json = (await res.json()) as DashboardPayload;
      setData(json);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach mail server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleConfigureRelay = (relayId: string) => {
    setPendingEditRelayId(relayId);
    setActiveTab('relays');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="h-5 w-36 bg-slate-200 rounded animate-pulse" />
          <div className="h-4 w-64 bg-slate-100 rounded animate-pulse" />
          <div className="h-24 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3">
          <h1 className="text-lg font-semibold text-slate-900">SimpleMailer Unavailable</h1>
          <p className="text-sm text-slate-600">{loadError || 'Unable to load dashboard.'}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchDashboard();
            }}
            className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        summary={data.summary}
        recipientCount={data.recipients.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">SimpleMailer</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-display text-base font-semibold text-slate-900 truncate">
                {VIEW_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="shrink-0">
            {activeTab !== 'compose' ? (
              <button
                type="button"
                onClick={() => setActiveTab('compose')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Compose Email</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('relays')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Server className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Manage Relays</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1240px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              summary={data.summary}
              relays={data.relays}
              recipients={data.recipients}
              logs={data.logs}
              onNavigate={setActiveTab}
              onConfigureRelay={handleConfigureRelay}
            />
          )}

          {activeTab === 'compose' && (
            <ComposeView
              relays={data.relays}
              recipients={data.recipients}
              templates={data.templates}
              onSentSuccess={fetchDashboard}
              onGoToLogs={() => setActiveTab('logs')}
            />
          )}

          {activeTab === 'recipients' && (
            <RecipientsView recipients={data.recipients} onRefresh={fetchDashboard} />
          )}

          {activeTab === 'relays' && (
            <RelaysView
              relays={data.relays}
              summary={data.summary}
              onRefresh={fetchDashboard}
              initialEditRelayId={pendingEditRelayId}
              onConsumeInitialEdit={() => setPendingEditRelayId(null)}
            />
          )}

          {activeTab === 'logs' && (
            <LogsView logs={data.logs} onRefresh={fetchDashboard} />
          )}
        </main>
      </div>
    </div>
  );
}
