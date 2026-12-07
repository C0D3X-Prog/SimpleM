import {
  FileText,
  LayoutDashboard,
  Mail,
  Send,
  Server,
  Users,
  X,
} from 'lucide-react';
import type { QuotaSummary } from '../types/mailer';

export type NavTab = 'overview' | 'compose' | 'recipients' | 'relays' | 'logs';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  summary: QuotaSummary;
  recipientCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'compose', label: 'Compose & Send', icon: Send },
  { id: 'recipients', label: 'Recipients', icon: Users },
  { id: 'relays', label: 'SMTP Relays', icon: Server },
  { id: 'logs', label: 'Delivery Logs', icon: FileText },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  summary,
  recipientCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const usagePct =
    summary.totalDailyCapacity > 0
      ? Math.min(100, Math.round((summary.sentToday / summary.totalDailyCapacity) * 100))
      : 0;

  const content = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200">
      <div>
        <div className="flex items-center justify-between px-6 h-16 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
              <Mail className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              SimpleMailer
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Main navigation" className="p-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-blue-700' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'recipients' && (
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {recipientCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200">
        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-2">
            <span>Daily Free Quota</span>
            <span className="font-mono tabular-nums text-slate-900">
              {summary.sentToday.toLocaleString()} / {summary.totalDailyCapacity.toLocaleString()}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                usagePct >= 90 ? 'bg-amber-600' : 'bg-blue-700'
              }`}
              style={{ width: `${usagePct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {summary.remainingToday.toLocaleString()} remaining today ·{' '}
            {summary.activeRelayCount} active {summary.activeRelayCount === 1 ? 'relay' : 'relays'}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 w-64 max-w-[80vw] h-full">{content}</div>
        </div>
      )}
    </>
  );
}
