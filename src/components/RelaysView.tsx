import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { QuotaSummary, RelayPreset, SmtpRelay } from '../types/mailer';
import { FREE_RELAY_PRESETS } from '../utils/mailerLogic';

interface RelaysViewProps {
  relays: SmtpRelay[];
  summary: QuotaSummary;
  onRefresh: () => Promise<void> | void;
  initialEditRelayId?: string | null;
  onConsumeInitialEdit?: () => void;
}

export function RelaysView({
  relays,
  summary,
  onRefresh,
  initialEditRelayId,
  onConsumeInitialEdit,
}: RelaysViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  // Add/Edit form fields
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('Brevo SMTP Relay');
  const [host, setHost] = useState('smtp-relay.brevo.com');
  const [port, setPort] = useState('587');
  const [secure, setSecure] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fromEmail, setFromEmail] = useState('');
  const [fromName, setFromName] = useState('SimpleMailer');
  const [dailyLimit, setDailyLimit] = useState('300');

  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const applyPreset = (preset: RelayPreset) => {
    setProvider(preset.provider);
    setName(preset.provider);
    setHost(preset.host);
    setPort(String(preset.port));
    setSecure(preset.secure);
    setDailyLimit(String(preset.dailyLimit));
  };

  const openAddForm = () => {
    setEditingId(null);
    applyPreset(FREE_RELAY_PRESETS[0]);
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setFromEmail('hello@yourdomain.com');
    setFromName('SimpleMailer');
    setBanner(null);
    setShowAddForm(true);
  };

  const openEditForm = useCallback((relay: SmtpRelay) => {
    setEditingId(relay.id);
    setName(relay.name);
    setProvider(relay.provider);
    setHost(relay.host);
    setPort(String(relay.port));
    setSecure(relay.secure);
    setUsername(relay.username);
    setPassword('');
    setShowPassword(false);
    setFromEmail(relay.fromEmail);
    setFromName(relay.fromName);
    setDailyLimit(String(relay.dailyLimit));
    setBanner(null);
    setShowAddForm(true);
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      passwordInputRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!initialEditRelayId) return;
    const match = relays.find((r) => r.id === initialEditRelayId);
    if (match) {
      openEditForm(match);
    }
    onConsumeInitialEdit?.();
  }, [initialEditRelayId, relays, openEditForm, onConsumeInitialEdit]);

  const handleSaveRelay = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSaving(true);

    try {
      const payload = {
        name: name.trim(),
        provider: provider.trim(),
        mode: 'smtp',
        host: host.trim(),
        port: Number(port),
        secure,
        username: username.trim(),
        password: password.trim() || undefined,
        fromEmail: fromEmail.trim(),
        fromName: fromName.trim(),
        dailyLimit: Number(dailyLimit),
        enabled: true,
      };

      const url = editingId ? `/api/relays/${editingId}` : '/api/relays';
      const method = editingId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: 'error', text: data.error || 'Could not save SMTP relay.' });
      } else {
        setBanner({
          type: 'success',
          text: editingId
            ? `Updated ${data.relay.name}.`
            : `Added ${data.relay.name} (+${data.relay.dailyLimit.toLocaleString()} emails/day capacity).`,
        });
        setShowAddForm(false);
        setEditingId(null);
        await onRefresh();
      }
    } catch {
      setBanner({ type: 'error', text: 'Network error while saving relay.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestRelay = async (relay: SmtpRelay) => {
    setBanner(null);
    setTestingId(relay.id);
    try {
      const res = await fetch(`/api/relays/${relay.id}/test`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: 'error', text: data.error || 'SMTP verification failed.' });
      } else {
        setBanner({ type: 'success', text: data.message });
      }
      await onRefresh();
    } catch {
      setBanner({ type: 'error', text: 'Network error while testing SMTP connection.' });
    } finally {
      setTestingId(null);
    }
  };

  const handleToggleEnabled = async (relay: SmtpRelay) => {
    setBanner(null);
    await fetch(`/api/relays/${relay.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !relay.enabled }),
    });
    await onRefresh();
  };

  const handleDeleteRelay = async (relay: SmtpRelay) => {
    setBanner(null);
    const res = await fetch(`/api/relays/${relay.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: 'error', text: data.error || 'Unable to delete relay.' });
    } else {
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Combined Daily Capacity: {summary.totalDailyCapacity.toLocaleString()} emails/day
            </h2>
          </div>
          <p className="text-sm text-slate-500 max-w-2xl">
            Pool multiple free-tier SMTP relays (Brevo 300/day, SendPulse 400/day, Mailjet 200/day, Elastic 100/day, or Google Workspace 2,000/day) so SimpleMailer automatically balances traffic past 1,000 free emails/day.
          </p>
        </div>

        <button
          type="button"
          onClick={() => (showAddForm ? setShowAddForm(false) : openAddForm())}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{showAddForm ? 'Close Form' : 'Add SMTP Relay'}</span>
        </button>
      </section>

      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-lg border flex items-center gap-2.5 text-sm ${
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {banner.type === 'error' ? (
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {showAddForm && (
        <form
          ref={formRef}
          onSubmit={handleSaveRelay}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="pb-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">
              {editingId ? 'Update SMTP Relay' : 'Connect Free SMTP Relay'}
            </h3>
            <p className="text-sm text-slate-500">
              SMTP passwords stay in server memory and are never returned to the browser.
            </p>
          </div>

          {!editingId && (
            <div>
              <p className="text-xs font-medium text-slate-700 mb-2">Quick Free-Tier Presets</p>
              <div className="flex flex-wrap gap-2">
                {FREE_RELAY_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      host === preset.host
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset.provider} · {preset.dailyLimit}/day
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="relay-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Relay Label
              </label>
              <input
                id="relay-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Brevo Primary"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="relay-host" className="block text-xs font-medium text-slate-700 mb-1.5">
                SMTP Host
              </label>
              <input
                id="relay-host"
                type="text"
                required
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="smtp-relay.brevo.com"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="relay-port" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Port
                </label>
                <input
                  id="relay-port"
                  type="number"
                  required
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="relay-limit" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Daily Limit
                </label>
                <input
                  id="relay-limit"
                  type="number"
                  required
                  min={1}
                  max={50000}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="relay-username" className="block text-xs font-medium text-slate-700 mb-1.5">
                SMTP Username
              </label>
              <input
                id="relay-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="your-smtp-login@domain.com"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="relay-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                SMTP Key / Password
              </label>
              <div className="relative">
                <input
                  ref={passwordInputRef}
                  id="relay-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editingId ? 'Enter SMTP key or leave blank to keep' : 'Enter SMTP key or password'}
                  className="w-full h-10 pl-3 pr-10 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide SMTP password' : 'Show SMTP password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Use your provider SMTP key (Brevo/Mailjet) or a 16-char Google App Password for Gmail.
              </p>
            </div>

            <div>
              <label htmlFor="relay-from-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Verified Sender Email
              </label>
              <input
                id="relay-from-email"
                type="email"
                required
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                placeholder="hello@yourdomain.com"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={secure}
                onChange={(e) => setSecure(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Use implicit TLS (Port 465)</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Relay'}
              </button>
            </div>
          </div>
        </form>
      )}

      {relays.length === 0 && !showAddForm ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Server className="h-8 w-8 text-slate-300 mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-900">No SMTP relays connected yet</p>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            Add your SMTP relay credentials (Gmail App Password, Brevo, SendPulse, Mailjet, or custom SMTP) to start sending up to 1,000+ emails per day.
          </p>
          <button
            type="button"
            onClick={openAddForm}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add SMTP Relay</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {relays.map((relay) => {
          const pct =
            relay.dailyLimit > 0
              ? Math.min(100, Math.round((relay.sentToday / relay.dailyLimit) * 100))
              : 0;
          return (
            <article
              key={relay.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Server className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-slate-900 truncate">
                        {relay.name}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 truncate">
                      {relay.provider} ·{' '}
                      <span className="font-mono">
                        {relay.host}:{relay.port}
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleEnabled(relay)}
                    aria-label={`Toggle ${relay.name}`}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      relay.enabled
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {relay.enabled ? 'Active' : 'Paused'}
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-500">Daily Quota Usage</span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {relay.sentToday.toLocaleString()} / {relay.dailyLimit.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        relay.enabled ? 'bg-blue-700' : 'bg-slate-300'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="text-xs text-slate-500 space-y-1">
                  <p className="truncate">
                    From: <span className="text-slate-700">{relay.fromEmail}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    {relay.mode === 'sandbox' ? (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                        <span>Dry-run sandbox mode (no external SMTP required)</span>
                      </>
                    ) : relay.hasPassword ? (
                      <>
                        <KeyRound className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                        <span>Credentials loaded in server memory</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                        <span>Credentials required before live SMTP sending</span>
                      </>
                    )}
                  </p>
                  {relay.lastError && (
                    <p className="text-red-700 truncate" title={relay.lastError}>
                      Last error: {relay.lastError}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleTestRelay(relay)}
                    disabled={testingId === relay.id}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {testingId === relay.id ? 'Testing...' : 'Test Connection'}
                  </button>
                  {relay.mode === 'smtp' && (
                    <button
                      type="button"
                      onClick={() => openEditForm(relay)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        relay.hasPassword
                          ? 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                          : 'bg-blue-700 text-white hover:bg-blue-800'
                      }`}
                    >
                      {relay.hasPassword ? 'Edit Credentials' : 'Set Password'}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleDeleteRelay(relay)}
                  aria-label={`Delete ${relay.name}`}
                  className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </article>
          );
        })}
        </div>
      )}
    </div>
  );
}
