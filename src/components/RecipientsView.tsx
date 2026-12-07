import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Search, Trash2, Users } from 'lucide-react';
import type { Recipient } from '../types/mailer';
import { parseRecipientInput } from '../utils/mailerLogic';

interface RecipientsViewProps {
  recipients: Recipient[];
  onRefresh: () => Promise<void> | void;
}

export function RecipientsView({ recipients, onRefresh }: RecipientsViewProps) {
  const [search, setSearch] = useState('');
  const [listFilter, setListFilter] = useState('ALL');
  const [showImport, setShowImport] = useState(false);

  const [listName, setListName] = useState('Product Launch');
  const [importRaw, setImportRaw] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const lists = useMemo(() => {
    const unique = new Set<string>();
    for (const r of recipients) {
      if (r.listName) unique.add(r.listName);
    }
    return Array.from(unique).sort();
  }, [recipients]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipients.filter((r) => {
      if (listFilter !== 'ALL' && r.listName !== listFilter) return false;
      if (!q) return true;
      return (
        r.email.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.company.toLowerCase().includes(q) ||
        r.listName.toLowerCase().includes(q)
      );
    });
  }, [recipients, search, listFilter]);

  const parsedPreview = useMemo(() => {
    if (!importRaw.trim()) return { valid: [], invalid: [] };
    return parseRecipientInput(importRaw, listName);
  }, [importRaw, listName]);

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!importRaw.trim()) {
      setFeedback({ type: 'error', text: 'Paste at least one email address or CSV row.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/recipients/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: importRaw, listName: listName.trim() || 'General' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Import failed.' });
      } else {
        setFeedback({
          type: 'success',
          text: `Imported ${data.addedCount} contact${data.addedCount === 1 ? '' : 's'}${
            data.skippedDuplicates > 0 ? ` (${data.skippedDuplicates} duplicate skipped)` : ''
          }.`,
        });
        setImportRaw('');
        setShowImport(false);
        await onRefresh();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while importing contacts.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (rec: Recipient) => {
    const nextStatus = rec.status === 'subscribed' ? 'unsubscribed' : 'subscribed';
    await fetch(`/api/recipients/${rec.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    await onRefresh();
  };

  const handleDelete = async (rec: Recipient) => {
    await fetch(`/api/recipients/${rec.id}`, { method: 'DELETE' });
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
              placeholder="Search name, email, or company..."
              aria-label="Search recipients"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <label htmlFor="recipient-list-filter" className="sr-only">
            Filter by list
          </label>
          <select
            id="recipient-list-filter"
            value={listFilter}
            onChange={(e) => setListFilter(e.target.value)}
            className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="ALL">All Lists ({recipients.length})</option>
            {lists.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowImport((v) => !v);
            setFeedback(null);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{showImport ? 'Close Import' : 'Import Contacts'}</span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-lg border flex items-center gap-2.5 text-sm ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {showImport && (
        <form
          onSubmit={handleImportSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Import Contacts</h2>
              <p className="text-sm text-slate-500">
                Paste plain emails, <span className="font-mono text-xs">Name &lt;email&gt;</span>, or CSV rows (<span className="font-mono text-xs">email, name, company</span>)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="import-list-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Target List Name
              </label>
              <input
                id="import-list-name"
                type="text"
                value={listName}
                onChange={(e) => setListName(e.target.value)}
                placeholder="Product Launch"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="import-raw-contacts" className="block text-xs font-medium text-slate-700 mb-1.5">
                Contacts Input
              </label>
              <textarea
                id="import-raw-contacts"
                rows={4}
                value={importRaw}
                onChange={(e) => setImportRaw(e.target.value)}
                placeholder="maya@acme.co, Maya Lin, Acme Corp&#10;Leo Vance <leo@northstar.io>"
                className="w-full p-3 rounded-lg border border-slate-300 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500 tabular-nums">
              Detected: {parsedPreview.valid.length} valid
              {parsedPreview.invalid.length > 0 ? `, ${parsedPreview.invalid.length} invalid` : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting ? 'Importing...' : 'Save Contacts'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="h-8 w-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">No contacts match your view</p>
            <p className="mt-1 text-sm text-slate-500">
              Adjust your search filter or import contacts to build a mailing list.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">Contact</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">List</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-6">
                      <p className="font-medium text-slate-900">{rec.name}</p>
                      {rec.company && (
                        <p className="text-xs text-slate-500">{rec.company}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{rec.email}</td>
                    <td className="py-3 px-4 text-slate-600">{rec.listName}</td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(rec)}
                        className={`text-xs font-medium hover:underline ${
                          rec.status === 'subscribed' ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {rec.status === 'subscribed' ? 'Subscribed' : 'Unsubscribed'}
                      </button>
                    </td>
                    <td className="py-3 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(rec)}
                        aria-label={`Delete ${rec.email}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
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
