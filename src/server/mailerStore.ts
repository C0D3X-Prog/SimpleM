import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  DeliveryLog,
  EmailTemplate,
  QuotaSummary,
  Recipient,
  SmtpRelay,
} from '../types/mailer';
import {
  calculateQuotaSummary,
  formatUtcDayKey,
} from '../utils/mailerLogic';

interface PersistedState {
  quotaDate: string;
  relays: SmtpRelay[];
  recipients: Recipient[];
  logs: DeliveryLog[];
  templates: EmailTemplate[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'mailer-store.json');

// SMTP passwords stay strictly in server memory (never written to disk or sent to client)
const relaySecrets = new Map<string, string>();

function buildInitialTemplates(): EmailTemplate[] {
  return [
    {
      id: 'tpl-welcome',
      name: 'Welcome Onboarding',
      category: 'Onboarding',
      subject: 'Welcome to {{company}}, {{name}}',
      htmlBody: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">
  <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">Welcome aboard, {{name}}</h2>
  <p style="margin: 0 0 16px; line-height: 1.6; color: #334155;">Thanks for joining {{company}}. Your workspace is provisioned and ready for your first project.</p>
  <p style="margin: 0 0 20px; line-height: 1.6; color: #334155;">If you need help getting started, reply directly to this message and our team will assist.</p>
  <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
  <p style="margin: 0; font-size: 12px; color: #64748b;">Sent to {{email}} via SimpleMailer SMTP Relay</p>
</div>`,
      textBody: `Welcome aboard, {{name}}.\n\nThanks for joining {{company}}. Your workspace is provisioned and ready for your first project.\n\nSent to {{email}}.`,
    },
    {
      id: 'tpl-release',
      name: 'Product Release Notes',
      category: 'Product',
      subject: 'December Release: Faster SMTP Pooling for {{company}}',
      htmlBody: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">
  <h2 style="margin: 0 0 12px; font-size: 20px;">What is new this month</h2>
  <p style="margin: 0 0 16px; line-height: 1.6; color: #334155;">Hi {{name}}, we rolled out automatic daily quota balancing across connected SMTP relays so teams can reliably deliver 1,000+ free transactional and newsletter messages every day.</p>
  <ul style="margin: 0 0 16px; padding-left: 20px; color: #334155; line-height: 1.7;">
    <li>Automatic failover when a free-tier relay hits its daily cap</li>
    <li>CSV and angle-bracket recipient import with deduplication</li>
    <li>Sandboxed live template preview before sending</li>
  </ul>
  <p style="margin: 0; font-size: 12px; color: #64748b;">Recipient: {{email}}</p>
</div>`,
      textBody: `Hi {{name}},\n\nWe rolled out automatic daily quota balancing across connected SMTP relays so teams can deliver 1,000+ free messages every day.\n\nRecipient: {{email}}`,
    },
    {
      id: 'tpl-digest',
      name: 'Weekly Customer Digest',
      category: 'Newsletter',
      subject: 'Your Weekly Digest — {{name}}',
      htmlBody: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">
  <h2 style="margin: 0 0 12px; font-size: 20px;">Weekly Highlights</h2>
  <p style="margin: 0 0 16px; line-height: 1.6; color: #334155;">Hello {{name}}, here is a quick summary of key updates curated for {{company}}.</p>
  <p style="margin: 0 0 16px; line-height: 1.6; color: #334155;">Deliverability remained above 99% across all active relay pools this week with zero bounce spikes.</p>
  <p style="margin: 0; font-size: 12px; color: #64748b;">You are receiving this because {{email}} is subscribed to Weekly Digest.</p>
</div>`,
      textBody: `Hello {{name}},\n\nHere is your weekly summary for {{company}}. Deliverability remained above 99% across all active relay pools.\n\nRecipient: {{email}}`,
    },
    {
      id: 'tpl-receipt',
      name: 'Account Notification',
      category: 'Transactional',
      subject: 'Action Confirmed for {{email}}',
      htmlBody: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">
  <h2 style="margin: 0 0 12px; font-size: 20px;">Account Confirmation</h2>
  <p style="margin: 0 0 16px; line-height: 1.6; color: #334155;">Hi {{name}}, your recent configuration change for {{company}} has been recorded.</p>
  <p style="margin: 0; font-size: 12px; color: #64748b;">Account email: {{email}}</p>
</div>`,
      textBody: `Hi {{name}},\n\nYour recent configuration change for {{company}} has been recorded.\nAccount email: {{email}}`,
    },
  ];
}

function buildSeedState(now = new Date()): PersistedState {
  const todayKey = formatUtcDayKey(now);

  const relays: SmtpRelay[] = [
    {
      id: 'relay-sandbox',
      name: 'Local Test Sandbox',
      provider: 'Built-in Sandbox',
      mode: 'sandbox',
      host: 'sandbox.simplemailer.internal',
      port: 587,
      secure: false,
      username: 'sandbox-relay',
      fromEmail: 'hello@simplemailer.app',
      fromName: 'SimpleMailer',
      dailyLimit: 1000,
      sentToday: 14,
      enabled: true,
      hasPassword: false,
      lastVerifiedAt: now.toISOString(),
    },
    {
      id: 'relay-brevo-template',
      name: 'Brevo Free Tier (Add Credentials)',
      provider: 'Brevo SMTP Relay',
      mode: 'smtp',
      host: 'smtp-relay.brevo.com',
      port: 587,
      secure: false,
      username: '',
      fromEmail: 'hello@yourdomain.com',
      fromName: 'SimpleMailer',
      dailyLimit: 300,
      sentToday: 0,
      enabled: false,
      hasPassword: false,
    },
    {
      id: 'relay-sendpulse-template',
      name: 'SendPulse Free Tier (Add Credentials)',
      provider: 'SendPulse SMTP',
      mode: 'smtp',
      host: 'smtp-pulse.com',
      port: 465,
      secure: true,
      username: '',
      fromEmail: 'hello@yourdomain.com',
      fromName: 'SimpleMailer',
      dailyLimit: 400,
      sentToday: 0,
      enabled: false,
      hasPassword: false,
    },
  ];

  const recipients: Recipient[] = [
    {
      id: 'rec-1',
      email: 'claire.bennett@northwind.co',
      name: 'Claire Bennett',
      company: 'Northwind Labs',
      listName: 'Product Launch',
      status: 'subscribed',
      createdAt: new Date(now.getTime() - 86400000 * 5).toISOString(),
    },
    {
      id: 'rec-2',
      email: 'marcus.hale@veridian.io',
      name: 'Marcus Hale',
      company: 'Veridian Systems',
      listName: 'Product Launch',
      status: 'subscribed',
      createdAt: new Date(now.getTime() - 86400000 * 4).toISOString(),
    },
    {
      id: 'rec-3',
      email: 'priya.nair@kestrel.dev',
      name: 'Priya Nair',
      company: 'Kestrel Cloud',
      listName: 'Beta Testers',
      status: 'subscribed',
      createdAt: new Date(now.getTime() - 86400000 * 3).toISOString(),
    },
    {
      id: 'rec-4',
      email: 'daniel.ortiz@meridian.org',
      name: 'Daniel Ortiz',
      company: 'Meridian Analytics',
      listName: 'Weekly Digest',
      status: 'subscribed',
      createdAt: new Date(now.getTime() - 86400000 * 2).toISOString(),
    },
    {
      id: 'rec-5',
      email: 'hanna.lindqvist@alder.se',
      name: 'Hanna Lindqvist',
      company: 'Alder Robotics',
      listName: 'Beta Testers',
      status: 'subscribed',
      createdAt: new Date(now.getTime() - 86400000).toISOString(),
    },
    {
      id: 'rec-6',
      email: 'tomas.novak@oakridge.com',
      name: 'Tomas Novak',
      company: 'Oakridge Financial',
      listName: 'Weekly Digest',
      status: 'subscribed',
      createdAt: now.toISOString(),
    },
  ];

  // Deterministic 7-day sample logs so charts and history are meaningful on first paint
  const sampleDays = [
    { offset: 6, count: 3, failed: 0 },
    { offset: 5, count: 4, failed: 0 },
    { offset: 4, count: 3, failed: 0 },
    { offset: 3, count: 4, failed: 1 },
    { offset: 2, count: 5, failed: 0 },
    { offset: 1, count: 4, failed: 0 },
    { offset: 0, count: 3, failed: 0 },
  ];

  const logs: DeliveryLog[] = [];
  let seq = 1;
  for (const day of sampleDays) {
    const dayDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - day.offset, 14, 15, 0)
    );
    const totalToGenerate = Math.min(day.count, 3); // keep recent table crisp while daily series shows logs
    for (let i = 0; i < totalToGenerate; i++) {
      const rec = recipients[(seq + i) % recipients.length];
      logs.push({
        id: `log-seed-${seq++}`,
        recipientEmail: rec.email,
        recipientName: rec.name,
        subject: day.offset === 0 ? 'December Release: Faster SMTP Pooling' : 'Weekly Highlights',
        relayId: 'relay-sandbox',
        relayName: 'Local Test Sandbox',
        messageId: `<msg-${day.offset}-${i + 1}@simplemailer.internal>`,
        status: 'sent',
        mode: 'sandbox',
        sentAt: new Date(dayDate.getTime() + i * 60000).toISOString(),
      });
    }
    if (day.failed > 0 && day.offset > 0) {
      logs.push({
        id: `log-seed-${seq++}`,
        recipientEmail: 'bounced-inbox@example.org',
        recipientName: 'Bounced Recipient',
        subject: 'Weekly Highlights',
        relayId: 'relay-sandbox',
        relayName: 'Local Test Sandbox',
        messageId: `<msg-${day.offset}-err@simplemailer.internal>`,
        status: 'failed',
        mode: 'sandbox',
        errorMessage: '550 5.1.1 User unknown in virtual mailbox table',
        sentAt: new Date(dayDate.getTime() + 600000).toISOString(),
      });
    }
  }

  logs.sort((a, b) => b.sentAt.localeCompare(a.sentAt));

  return {
    quotaDate: todayKey,
    relays,
    recipients,
    logs,
    templates: buildInitialTemplates(),
  };
}

class MailerStore {
  private state: PersistedState;

  constructor() {
    this.state = this.loadState();
    this.syncEnvSmtpRelay();
    this.rolloverDailyQuotaIfNeeded();
  }

  private loadState(): PersistedState {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed && Array.isArray(parsed.relays) && Array.isArray(parsed.recipients)) {
          return {
            quotaDate: parsed.quotaDate || formatUtcDayKey(new Date()),
            relays: parsed.relays.map((r) => ({
              ...r,
              hasPassword: r.mode === 'smtp' ? relaySecrets.has(r.id) : false,
            })),
            recipients: parsed.recipients,
            logs: Array.isArray(parsed.logs) ? parsed.logs : [],
            templates:
              Array.isArray(parsed.templates) && parsed.templates.length > 0
                ? parsed.templates
                : buildInitialTemplates(),
          };
        }
      }
    } catch {
      // Fall back to fresh seed state if file is unreadable
    }

    const seeded = buildSeedState();
    this.saveState(seeded);
    return seeded;
  }

  private saveState(nextState = this.state): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(nextState, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to persist mailer state:', err);
    }
  }

  private syncEnvSmtpRelay(): void {
    const host = process.env.SMTP_HOST?.trim();
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS?.trim();
    const port = Number(process.env.SMTP_PORT || '587');
    const fromEmail = process.env.SMTP_FROM?.trim() || user || '';
    const dailyLimit = Math.max(1, Number(process.env.SMTP_DAILY_LIMIT || '1000'));

    if (!host || !user || !pass) return;

    const envId = 'relay-env-primary';
    relaySecrets.set(envId, pass);

    const existingIndex = this.state.relays.findIndex((r) => r.id === envId);
    const envRelay: SmtpRelay = {
      id: envId,
      name: `Environment SMTP (${host})`,
      provider: 'Server Env SMTP',
      mode: 'smtp',
      host,
      port: Number.isFinite(port) && port > 0 ? port : 587,
      secure: port === 465,
      username: user,
      fromEmail,
      fromName: 'SimpleMailer',
      dailyLimit,
      sentToday: existingIndex >= 0 ? this.state.relays[existingIndex].sentToday : 0,
      enabled: true,
      hasPassword: true,
    };

    if (existingIndex >= 0) {
      this.state.relays[existingIndex] = envRelay;
    } else {
      this.state.relays.unshift(envRelay);
    }
    this.saveState();
  }

  private rolloverDailyQuotaIfNeeded(): void {
    const todayKey = formatUtcDayKey(new Date());
    if (this.state.quotaDate !== todayKey) {
      this.state.quotaDate = todayKey;
      this.state.relays = this.state.relays.map((r) => ({ ...r, sentToday: 0 }));
      this.saveState();
    }
  }

  getDashboardData(): {
    relays: SmtpRelay[];
    recipients: Recipient[];
    logs: DeliveryLog[];
    templates: EmailTemplate[];
    summary: QuotaSummary;
  } {
    this.rolloverDailyQuotaIfNeeded();
    const relays = this.state.relays.map((r) => ({
      ...r,
      hasPassword: r.mode === 'sandbox' ? false : relaySecrets.has(r.id) || r.id === 'relay-env-primary',
    }));
    const summary = calculateQuotaSummary(relays, this.state.logs, new Date());
    return {
      relays,
      recipients: this.state.recipients,
      logs: this.state.logs.slice(0, 500),
      templates: this.state.templates,
      summary,
    };
  }

  getRelays(): SmtpRelay[] {
    this.rolloverDailyQuotaIfNeeded();
    return this.state.relays.map((r) => ({
      ...r,
      hasPassword: r.mode === 'sandbox' ? false : relaySecrets.has(r.id) || r.id === 'relay-env-primary',
    }));
  }

  getRelaySecret(relayId: string): string | undefined {
    return relaySecrets.get(relayId);
  }

  addRelay(input: Omit<SmtpRelay, 'id' | 'sentToday' | 'hasPassword'>, password?: string): SmtpRelay {
    const id = `relay-${crypto.randomUUID().slice(0, 8)}`;
    const hasPassword = input.mode === 'smtp' && Boolean(password?.trim());
    if (hasPassword && password) {
      relaySecrets.set(id, password.trim());
    }
    const relay: SmtpRelay = {
      ...input,
      id,
      sentToday: 0,
      hasPassword,
    };
    this.state.relays = [relay, ...this.state.relays];
    this.saveState();
    return relay;
  }

  updateRelay(
    id: string,
    patch: Partial<Pick<SmtpRelay, 'name' | 'provider' | 'host' | 'port' | 'secure' | 'username' | 'fromEmail' | 'fromName' | 'dailyLimit' | 'enabled' | 'lastVerifiedAt' | 'lastError'>>,
    newPassword?: string
  ): SmtpRelay | null {
    const idx = this.state.relays.findIndex((r) => r.id === id);
    if (idx === -1) return null;

    if (newPassword !== undefined && newPassword.trim() !== '') {
      relaySecrets.set(id, newPassword.trim());
    }

    const current = this.state.relays[idx];
    const updated: SmtpRelay = {
      ...current,
      ...patch,
      hasPassword: current.mode === 'sandbox' ? false : relaySecrets.has(id),
    };
    this.state.relays[idx] = updated;
    this.saveState();
    return updated;
  }

  deleteRelay(id: string): boolean {
    if (this.state.relays.length <= 1) return false;
    const before = this.state.relays.length;
    this.state.relays = this.state.relays.filter((r) => r.id !== id);
    relaySecrets.delete(id);
    if (this.state.relays.length !== before) {
      this.saveState();
      return true;
    }
    return false;
  }

  incrementRelaySent(id: string): void {
    this.rolloverDailyQuotaIfNeeded();
    const relay = this.state.relays.find((r) => r.id === id);
    if (relay) {
      relay.sentToday += 1;
      this.saveState();
    }
  }

  addRecipients(items: Array<{ email: string; name: string; company: string; listName: string }>): {
    added: Recipient[];
    skippedDuplicates: number;
  } {
    const existingEmails = new Set(this.state.recipients.map((r) => r.email.toLowerCase()));
    const added: Recipient[] = [];
    let skippedDuplicates = 0;

    for (const item of items) {
      const normalized = item.email.toLowerCase().trim();
      if (existingEmails.has(normalized)) {
        skippedDuplicates++;
        continue;
      }
      existingEmails.add(normalized);
      const rec: Recipient = {
        id: `rec-${crypto.randomUUID().slice(0, 8)}`,
        email: normalized,
        name: item.name || normalized.split('@')[0],
        company: item.company || '',
        listName: item.listName || 'General',
        status: 'subscribed',
        createdAt: new Date().toISOString(),
      };
      added.push(rec);
    }

    if (added.length > 0) {
      this.state.recipients = [...added, ...this.state.recipients];
      this.saveState();
    }

    return { added, skippedDuplicates };
  }

  updateRecipientStatus(id: string, status: 'subscribed' | 'unsubscribed'): Recipient | null {
    const rec = this.state.recipients.find((r) => r.id === id);
    if (!rec) return null;
    rec.status = status;
    this.saveState();
    return rec;
  }

  deleteRecipient(id: string): boolean {
    const before = this.state.recipients.length;
    this.state.recipients = this.state.recipients.filter((r) => r.id !== id);
    if (this.state.recipients.length !== before) {
      this.saveState();
      return true;
    }
    return false;
  }

  appendLogs(entries: DeliveryLog[]): void {
    this.state.logs = [...entries, ...this.state.logs].slice(0, 2000);
    this.saveState();
  }

  findLogById(id: string): DeliveryLog | undefined {
    return this.state.logs.find((l) => l.id === id);
  }

  clearLogs(): void {
    this.state.logs = [];
    this.saveState();
  }
}

export const mailerStore = new MailerStore();
