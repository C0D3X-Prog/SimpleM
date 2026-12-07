import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, Send } from 'lucide-react';
import type { EmailTemplate, Recipient, SmtpRelay } from '../types/mailer';
import { isValidEmail, parseRecipientInput, renderTemplate } from '../utils/mailerLogic';

interface ComposeViewProps {
  relays: SmtpRelay[];
  recipients: Recipient[];
  templates: EmailTemplate[];
  onSentSuccess: () => Promise<void> | void;
  onGoToLogs: () => void;
}

export function ComposeView({
  relays,
  recipients,
  templates,
  onSentSuccess,
  onGoToLogs,
}: ComposeViewProps) {
  const activeRelays = relays.filter((r) => r.enabled);
  const defaultRelay = activeRelays[0] ?? relays[0];

  const [sendMode, setSendMode] = useState<'single' | 'batch'>('single');
  const [relayId, setRelayId] = useState<string>('auto');
  const [templateId, setTemplateId] = useState<string>('custom');

  // Single recipient fields
  const [singleEmail, setSingleEmail] = useState('');
  const [singleName, setSingleName] = useState('');
  const [singleCompany, setSingleCompany] = useState('');

  // Batch recipient fields
  const [batchSource, setBatchSource] = useState<'list' | 'paste'>('list');
  const [selectedList, setSelectedList] = useState<string>('ALL_SUBSCRIBED');
  const [batchRaw, setBatchRaw] = useState('');

  // Sender & message fields
  const [fromName, setFromName] = useState(defaultRelay?.fromName || '');
  const [fromEmail, setFromEmail] = useState(defaultRelay?.fromEmail || '');
  const [subject, setSubject] = useState('');
  const [bodyMode, setBodyMode] = useState<'html' | 'text'>('html');
  const [htmlBody, setHtmlBody] = useState(
    `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">\n  <h2 style="margin: 0 0 12px; font-size: 20px;">Hello {{name}},</h2>\n  <p style="margin: 0 0 16px; line-height: 1.6; color: #334155;">Your email relay pool is active and ready to send up to 1,000+ free emails per day.</p>\n  <p style="margin: 0; font-size: 13px; color: #64748b;">Sent to {{email}} · {{company}}</p>\n</div>`
  );
  const [textBody, setTextBody] = useState(
    'Hello {{name}},\n\nYour email relay pool is active and ready to send up to 1,000+ free emails per day.\n\nSent to {{email}}'
  );

  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<{ sentCount: number; failedCount: number } | null>(
    null
  );

  const listNames = useMemo(() => {
    const names = new Set<string>();
    for (const r of recipients) {
      if (r.listName) names.add(r.listName);
    }
    return Array.from(names).sort();
  }, [recipients]);

  const resolvedBatchTargets = useMemo(() => {
    if (batchSource === 'list') {
      return recipients
        .filter((r) => r.status === 'subscribed')
        .filter((r) => selectedList === 'ALL_SUBSCRIBED' || r.listName === selectedList)
        .map((r) => ({ email: r.email, name: r.name, company: r.company }));
    }
    return parseRecipientInput(batchRaw).valid.map((r) => ({
      email: r.email,
      name: r.name,
      company: r.company,
    }));
  }, [batchSource, recipients, selectedList, batchRaw]);

  const previewTarget = useMemo(() => {
    if (sendMode === 'single') {
      const email = singleEmail.trim();
      return {
        email: email || 'recipient@yourdomain.com',
        name: singleName.trim() || (email ? email.split('@')[0] : 'Recipient'),
        company: singleCompany.trim() || 'Company',
      };
    }
    const first = resolvedBatchTargets[0];
    return first
      ? {
          email: first.email,
          name: first.name || first.email.split('@')[0],
          company: first.company || 'Company',
        }
      : {
          email: 'recipient@yourdomain.com',
          name: 'Recipient',
          company: 'Company',
        };
  }, [sendMode, singleEmail, singleName, singleCompany, resolvedBatchTargets]);

  const previewSubject = renderTemplate(subject, previewTarget, false);
  const previewSrcDoc = useMemo(() => {
    if (bodyMode === 'html') {
      const rendered = renderTemplate(htmlBody, previewTarget, true);
      return `<!doctype html><html><head><meta charset="utf-8" /></head><body style="margin:0;padding:12px;background:#ffffff;">${rendered}</body></html>`;
    }
    const renderedText = renderTemplate(textBody, previewTarget, true);
    return `<!doctype html><html><head><meta charset="utf-8" /></head><body style="margin:0;padding:16px;background:#ffffff;font-family:ui-monospace,monospace;font-size:13px;white-space:pre-wrap;color:#0f172a;">${renderedText}</body></html>`;
  }, [bodyMode, htmlBody, textBody, previewTarget]);

  const handleApplyTemplate = (id: string) => {
    setTemplateId(id);
    if (id === 'custom') return;
    const found = templates.find((t) => t.id === id);
    if (!found) return;
    setSubject(found.subject);
    setHtmlBody(found.htmlBody);
    setTextBody(found.textBody);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResultMsg(null);

    if (!subject.trim()) {
      setErrorMsg('Please enter an email subject.');
      return;
    }

    if (fromEmail.trim() && !isValidEmail(fromEmail.trim())) {
      setErrorMsg('Please enter a valid From email address.');
      return;
    }

    const targets =
      sendMode === 'single'
        ? [
            {
              email: singleEmail.trim(),
              name: singleName.trim(),
              company: singleCompany.trim(),
            },
          ]
        : resolvedBatchTargets;

    if (sendMode === 'single') {
      if (!isValidEmail(singleEmail.trim())) {
        setErrorMsg('Please enter a valid recipient email address.');
        return;
      }
    } else if (targets.length === 0) {
      setErrorMsg('Select a recipient list or paste at least one valid email address.');
      return;
    }

    setSending(true);
    try {
      const response = await fetch('/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          relayId,
          fromName: fromName.trim(),
          fromEmail: fromEmail.trim(),
          subject: subject.trim(),
          htmlBody: bodyMode === 'html' ? htmlBody : '',
          textBody: bodyMode === 'text' ? textBody : '',
          recipients: targets,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMsg(data.error || 'Failed to dispatch email.');
      } else {
        setResultMsg({
          sentCount: data.sentCount ?? 0,
          failedCount: data.failedCount ?? 0,
        });
        await onSentSuccess();
      }
    } catch {
      setErrorMsg('Network error while contacting the mail relay server.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Compose Dispatch</h2>
            <p className="text-sm text-slate-500">
              Send a single message or a personalized batch campaign
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Send mode">
            <button
              type="button"
              onClick={() => setSendMode('single')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                sendMode === 'single'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Single Email
            </button>
            <button
              type="button"
              onClick={() => setSendMode('batch')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                sendMode === 'batch'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Batch Campaign
            </button>
          </div>
        </div>

        {activeRelays.length === 0 && (
          <div role="alert" className="p-3.5 rounded-lg border border-amber-200 bg-amber-50 flex items-center gap-2.5 text-sm text-amber-900">
            <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
            <span>No active SMTP relay is configured yet. Add an SMTP relay in the SMTP Relays tab before sending.</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="compose-relay" className="block text-xs font-medium text-slate-700 mb-1.5">
              SMTP Relay Route
            </label>
            <select
              id="compose-relay"
              value={relayId}
              onChange={(e) => setRelayId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="auto">Auto-Rotate Active Pool</option>
              {relays.map((r) => (
                <option key={r.id} value={r.id} disabled={!r.enabled}>
                  {r.name} ({r.dailyLimit - r.sentToday} left today){!r.enabled ? ' — Paused' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="compose-template" className="block text-xs font-medium text-slate-700 mb-1.5">
              Template Preset
            </label>
            <select
              id="compose-template"
              value={templateId}
              onChange={(e) => handleApplyTemplate(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="custom">Custom Message</option>
              {templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} ({tpl.category})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="compose-from-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              From Name
            </label>
            <input
              id="compose-from-name"
              type="text"
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              placeholder="SimpleMailer"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="compose-from-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              From Email
            </label>
            <input
              id="compose-from-email"
              type="email"
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              placeholder="hello@yourdomain.com"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {sendMode === 'single' ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label htmlFor="compose-to-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Recipient Email
              </label>
              <input
                id="compose-to-email"
                type="email"
                required
                value={singleEmail}
                onChange={(e) => setSingleEmail(e.target.value)}
                placeholder="alex@example.com"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="compose-to-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Recipient Name
              </label>
              <input
                id="compose-to-name"
                type="text"
                value={singleName}
                onChange={(e) => setSingleName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="compose-to-company" className="block text-xs font-medium text-slate-700 mb-1.5">
                Company (Optional)
              </label>
              <input
                id="compose-to-company"
                type="text"
                value={singleCompany}
                onChange={(e) => setSingleCompany(e.target.value)}
                placeholder="Northwind"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-700">Audience Selection</span>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setBatchSource('list')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    batchSource === 'list' ? 'bg-white text-slate-900' : 'text-slate-600'
                  }`}
                >
                  Saved Lists
                </button>
                <button
                  type="button"
                  onClick={() => setBatchSource('paste')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    batchSource === 'paste' ? 'bg-white text-slate-900' : 'text-slate-600'
                  }`}
                >
                  Paste CSV / Emails
                </button>
              </div>
            </div>

            {batchSource === 'list' ? (
              <div>
                <label htmlFor="compose-batch-list" className="sr-only">
                  Select recipient list
                </label>
                <select
                  id="compose-batch-list"
                  value={selectedList}
                  onChange={(e) => setSelectedList(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="ALL_SUBSCRIBED">
                    All Subscribed Recipients ({recipients.filter((r) => r.status === 'subscribed').length})
                  </option>
                  {listNames.map((name) => {
                    const count = recipients.filter(
                      (r) => r.status === 'subscribed' && r.listName === name
                    ).length;
                    return (
                      <option key={name} value={name}>
                        {name} ({count} subscribed)
                      </option>
                    );
                  })}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="compose-batch-raw" className="sr-only">
                  Paste recipient emails or CSV rows
                </label>
                <textarea
                  id="compose-batch-raw"
                  rows={3}
                  value={batchRaw}
                  onChange={(e) => setBatchRaw(e.target.value)}
                  placeholder="maya@acme.co, Maya Lin, Acme Corp&#10;Leo Vance <leo@northstar.io>"
                  className="w-full p-3 rounded-lg border border-slate-300 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            <p className="text-xs text-slate-500 tabular-nums">
              {resolvedBatchTargets.length} valid recipient{resolvedBatchTargets.length === 1 ? '' : 's'} queued for this batch (max 250 per request).
            </p>
          </div>
        )}

        <div>
          <label htmlFor="compose-subject" className="block text-xs font-medium text-slate-700 mb-1.5">
            Subject Line
          </label>
          <input
            id="compose-subject"
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Your subject line (supports {{name}}, {{company}})"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-3 mb-1.5">
            <label htmlFor="compose-body" className="text-xs font-medium text-slate-700">
              Message Body
            </label>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setBodyMode('html')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                  bodyMode === 'html' ? 'bg-white text-slate-900' : 'text-slate-600'
                }`}
              >
                HTML
              </button>
              <button
                type="button"
                onClick={() => setBodyMode('text')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                  bodyMode === 'text' ? 'bg-white text-slate-900' : 'text-slate-600'
                }`}
              >
                Plain Text
              </button>
            </div>
          </div>

          {bodyMode === 'html' ? (
            <textarea
              id="compose-body"
              rows={9}
              value={htmlBody}
              onChange={(e) => setHtmlBody(e.target.value)}
              className="w-full p-3 rounded-lg border border-slate-300 font-mono text-xs leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          ) : (
            <textarea
              id="compose-body"
              rows={9}
              value={textBody}
              onChange={(e) => setTextBody(e.target.value)}
              className="w-full p-3 rounded-lg border border-slate-300 font-mono text-xs leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          )}
          <p className="mt-1.5 text-xs text-slate-500">
            Personalization variables: <code className="font-mono text-slate-700">{'{{name}}'}</code>,{' '}
            <code className="font-mono text-slate-700">{'{{company}}'}</code>,{' '}
            <code className="font-mono text-slate-700">{'{{email}}'}</code>
          </p>
        </div>

        {errorMsg && (
          <div role="alert" className="p-3.5 rounded-lg border border-red-200 bg-red-50 flex items-start gap-2.5 text-sm text-red-800">
            <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {resultMsg && (
          <div role="status" className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 flex items-center justify-between gap-3 text-sm text-emerald-900">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Dispatch complete: {resultMsg.sentCount} sent
                {resultMsg.failedCount > 0 ? `, ${resultMsg.failedCount} failed` : ''}.
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToLogs}
              className="text-xs font-semibold text-emerald-800 underline hover:text-emerald-950 whitespace-nowrap shrink-0"
            >
              View Delivery Logs
            </button>
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>
              {sending
                ? 'Sending...'
                : sendMode === 'single'
                ? 'Send Email'
                : `Send Batch (${resolvedBatchTargets.length})`}
            </span>
          </button>
        </div>
      </form>

      <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">Sandboxed Preview</h3>
          </div>
          <span className="text-xs text-slate-500 truncate max-w-[180px]">
            {previewTarget.email}
          </span>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-1 text-xs">
          <p className="text-slate-600 truncate">
            <span className="font-medium text-slate-700">From:</span> {fromName || 'Sender'} &lt;{fromEmail || 'sender@yourdomain.com'}&gt;
          </p>
          <p className="text-slate-600 truncate">
            <span className="font-medium text-slate-700">Subject:</span> {previewSubject || '(No subject)'}
          </p>
        </div>

        <div className="p-3 bg-slate-50/50">
          <iframe
            title="Live rendered email preview"
            sandbox=""
            srcDoc={previewSrcDoc}
            className="w-full h-[380px] rounded-lg border border-slate-200 bg-white"
          />
        </div>
      </aside>
    </div>
  );
}
