import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileText, Search, Trash2 } from 'lucide-react';
import type { DeliveryLog } from '../types/mailer';

interface LogsViewProps {
  logs: DeliveryLog[];
  onRefresh: () => Promise<void> | void;
}

export function LogsView({ logs, onRefresh }: LogsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'sent' | 'failed'>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (statusFilter !== 'all' && log.status !== statusFilter) return false;
      if (!q) return true;
      return (
        log.recipientEmail.toLowerCase().includes(q) ||
        log.subject.toLowerCase().includes(q) ||
        log.relayName.toLowerCase().includes(q) ||
        log.messageId.toLowerCase().includes(q)
      );
    });
  }, [logs, search, statusFilter]);

  const handleExportCsv = () => {
    const header = ['Status', 'Recipient', 'Subject', 'Relay', 'Message ID', 'Sent At', 'Error'];
    const rows = filtered.map((l) => [
      l.status,
      l.recipientEmail,
      l.subject,
      l.relayName,
      l.messageId,
      l.sentAt,
      l.errorMessage || '',
    ]);
    const csvContent = [header, ...rows]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `simplemailer-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleClearLogs = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    await fetch('/api/logs', { method: 'DELETE' });
    setConfirmClear(false);
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search recipient, subject, or message ID..."
              aria-label="Search delivery logs"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Status filter">
            {(['all', 'sent', 'failed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleClearLogs}
            disabled={logs.length === 0}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium disabled:opacity-50 whitespace-nowrap ${
              confirmClear
                ? 'border-red-300 bg-red-50 text-red-800'
                : 'border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{confirmClear ? 'Confirm Clear All' : 'Clear Logs'}</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="h-8 w-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">No delivery logs found</p>
            <p className="mt-1 text-sm text-slate-500">
              Sent and failed email dispatches will appear here with SMTP message IDs.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-3">Recipient</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3">Relay</th>
                  <th className="py-2.5 px-3">Message ID</th>
                  <th className="py-2.5 px-4 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap align-top">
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
                    <td className="py-3 px-3 align-top max-w-[190px]">
                      <p className="font-medium text-slate-900 truncate">{log.recipientEmail}</p>
                      {log.recipientName && (
                        <p className="text-xs text-slate-500 truncate">{log.recipientName}</p>
                      )}
                    </td>
                    <td className="py-3 px-3 max-w-[200px] align-top">
                      <p className="text-slate-800 truncate">{log.subject}</p>
                      {log.errorMessage && (
                        <p className="text-xs text-red-700 mt-0.5 truncate" title={log.errorMessage}>
                          {log.errorMessage}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap align-top">
                      {log.relayName}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-500 max-w-[165px] truncate align-top" title={log.messageId}>
                      {log.messageId}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap align-top">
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
      </div>
    </div>
  );
}
