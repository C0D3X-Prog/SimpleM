import type {
  DailySeriesPoint,
  DeliveryLog,
  QuotaSummary,
  RelayPreset,
  SmtpRelay,
} from '../types/mailer';

export const FREE_RELAY_PRESETS: RelayPreset[] = [
  {
    id: 'brevo',
    provider: 'Brevo SMTP Relay',
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    dailyLimit: 300,
    freeTierSummary: '300 free emails/day (9,000/mo)',
  },
  {
    id: 'mailjet',
    provider: 'Mailjet SMTP',
    host: 'in-v3.mailjet.com',
    port: 587,
    secure: false,
    dailyLimit: 200,
    freeTierSummary: '200 free emails/day (6,000/mo)',
  },
  {
    id: 'sendpulse',
    provider: 'SendPulse SMTP',
    host: 'smtp-pulse.com',
    port: 465,
    secure: true,
    dailyLimit: 400,
    freeTierSummary: 'Up to 12,000 free emails/mo',
  },
  {
    id: 'gmail-smtp',
    provider: 'Gmail SMTP (App Password)',
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    dailyLimit: 500,
    freeTierSummary: '500 free emails/day with a Google App Password',
  },
  {
    id: 'gmail-relay',
    provider: 'Google Workspace SMTP Relay',
    host: 'smtp-relay.gmail.com',
    port: 587,
    secure: false,
    dailyLimit: 2000,
    freeTierSummary: 'Up to 2,000 emails/day via Workspace relay',
  },
  {
    id: 'ses',
    provider: 'Amazon SES SMTP',
    host: 'email-smtp.us-east-1.amazonaws.com',
    port: 587,
    secure: false,
    dailyLimit: 1000,
    freeTierSummary: '3,000/mo free tier + ultra-low scale cost',
  },
  {
    id: 'elastic',
    provider: 'Elastic Email SMTP',
    host: 'smtp.elasticemail.com',
    port: 2525,
    secure: false,
    dailyLimit: 100,
    freeTierSummary: '100 free emails/day',
  },
];

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254) return false;
  if (/[\r\n\s]/.test(trimmed)) return false;
  return EMAIL_REGEX.test(trimmed);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderTemplate(
  template: string,
  variables: Record<string, string>,
  escapeValues = false
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    const entry = Object.entries(variables).find(([k]) => k.toLowerCase() === key);
    if (!entry) return match;
    const value = entry[1] ?? '';
    return escapeValues ? escapeHtml(value) : value;
  });
}

export interface ParsedRecipient {
  email: string;
  name: string;
  company: string;
  listName: string;
}

export interface ParseRecipientsResult {
  valid: ParsedRecipient[];
  invalid: string[];
}

export function parseRecipientInput(
  raw: string,
  defaultListName = 'General'
): ParseRecipientsResult {
  const valid: ParsedRecipient[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Skip standard CSV header rows
    if (i === 0 && /^email\s*(,|;|\t|$)/i.test(line)) {
      continue;
    }

    // Handle "Name <email@domain.com>" format (possibly comma-separated on one line)
    if (line.includes('<') && line.includes('>')) {
      const segments = line.split(',').map((s) => s.trim()).filter(Boolean);
      for (const seg of segments) {
        const angleMatch = seg.match(/^(.*?)<([^>]+)>$/);
        if (angleMatch) {
          const name = sanitizeHeaderValue(angleMatch[1].replace(/^["']|["']$/g, ''));
          const email = angleMatch[2].trim().toLowerCase();
          if (isValidEmail(email)) {
            if (!seen.has(email)) {
              seen.add(email);
              valid.push({
                email,
                name: name || email.split('@')[0],
                company: '',
                listName: defaultListName,
              });
            }
          } else {
            invalid.push(seg);
          }
        } else if (isValidEmail(seg.toLowerCase())) {
          const email = seg.toLowerCase();
          if (!seen.has(email)) {
            seen.add(email);
            valid.push({
              email,
              name: email.split('@')[0],
              company: '',
              listName: defaultListName,
            });
          }
        } else {
          invalid.push(seg);
        }
      }
      continue;
    }

    const parts = line.split(/[,;\t]/).map((p) => p.trim());
    // Check if the line is a comma-separated list of plain emails (e.g., "a@b.com, c@d.com")
    if (parts.length > 1 && parts.every((p) => p === '' || isValidEmail(p.toLowerCase()))) {
      for (const part of parts) {
        if (!part) continue;
        const email = part.toLowerCase();
        if (!seen.has(email)) {
          seen.add(email);
          valid.push({
            email,
            name: email.split('@')[0],
            company: '',
            listName: defaultListName,
          });
        }
      }
      continue;
    }

    // Otherwise treat as CSV row: email, name, company, listName
    const candidateEmail = (parts[0] ?? '').toLowerCase();
    if (isValidEmail(candidateEmail)) {
      if (!seen.has(candidateEmail)) {
        seen.add(candidateEmail);
        valid.push({
          email: candidateEmail,
          name: sanitizeHeaderValue(parts[1] || candidateEmail.split('@')[0]),
          company: sanitizeHeaderValue(parts[2] || ''),
          listName: sanitizeHeaderValue(parts[3] || defaultListName) || defaultListName,
        });
      }
    } else {
      invalid.push(line);
    }
  }

  return { valid, invalid };
}

export function validateSmtpHost(host: string): { valid: boolean; reason?: string } {
  const normalized = host.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, reason: 'SMTP host is required.' };
  }
  if (/[\s/\\:@]/.test(normalized) || normalized.includes('://')) {
    return { valid: false, reason: 'Enter a clean hostname without protocol or ports (e.g. smtp-relay.brevo.com).' };
  }

  // Block loopback and metadata hostnames
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized === '0.0.0.0' ||
    normalized === '::1' ||
    normalized === '[::1]'
  ) {
    return { valid: false, reason: 'Local or loopback SMTP hosts are not permitted.' };
  }

  // Block private/link-local IPv4 ranges
  const ipv4Match = normalized.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.some((o) => o < 0 || o > 255)) {
      return { valid: false, reason: 'Invalid IPv4 address.' };
    }
    const [a, b] = octets;
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return { valid: false, reason: 'Private or link-local IP addresses are not permitted.' };
    }
  }

  if (!/^[a-z0-9.-]+\.[a-z]{2,}$|^\d{1,3}(\.\d{1,3}){3}$/.test(normalized)) {
    return { valid: false, reason: 'Enter a valid external SMTP domain name.' };
  }

  return { valid: true };
}

export function selectRelayForSend(
  relays: SmtpRelay[],
  preferredRelayId?: string
): SmtpRelay | null {
  const eligible = relays.filter(
    (relay) => relay.enabled && relay.sentToday < relay.dailyLimit
  );

  if (eligible.length === 0) return null;

  if (preferredRelayId && preferredRelayId !== 'auto') {
    const specific = eligible.find((relay) => relay.id === preferredRelayId);
    return specific ?? null;
  }

  // In auto-pool mode, prioritize configured & credential-ready external SMTP relays before sandbox
  const liveSmtp = eligible.filter(
    (relay) => relay.mode === 'smtp' && (!relay.username || relay.hasPassword)
  );
  const pool = liveSmtp.length > 0 ? liveSmtp : eligible.filter((relay) => relay.mode === 'sandbox');
  const candidates = pool.length > 0 ? pool : eligible;

  // Pick the relay with the lowest daily quota utilization ratio
  const sorted = [...candidates].sort((a, b) => {
    const ratioA = a.dailyLimit > 0 ? a.sentToday / a.dailyLimit : 1;
    const ratioB = b.dailyLimit > 0 ? b.sentToday / b.dailyLimit : 1;
    if (ratioA !== ratioB) return ratioA - ratioB;
    return b.dailyLimit - a.dailyLimit;
  });

  return sorted[0] ?? null;
}

export function formatUtcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function calculateQuotaSummary(
  relays: SmtpRelay[],
  logs: DeliveryLog[],
  now = new Date()
): QuotaSummary {
  const enabledRelays = relays.filter((r) => r.enabled);
  const totalDailyCapacity = enabledRelays.reduce((sum, r) => sum + Math.max(0, r.dailyLimit), 0);
  const smtpDailyCapacity = enabledRelays
    .filter((r) => r.mode === 'smtp')
    .reduce((sum, r) => sum + Math.max(0, r.dailyLimit), 0);

  const sentToday = relays.reduce((sum, r) => sum + Math.max(0, r.sentToday), 0);
  const remainingToday = enabledRelays.reduce(
    (sum, r) => sum + Math.max(0, r.dailyLimit - r.sentToday),
    0
  );

  let totalSentAllTime = 0;
  let totalFailedAllTime = 0;
  for (const log of logs) {
    if (log.status === 'sent') totalSentAllTime++;
    else if (log.status === 'failed') totalFailedAllTime++;
  }

  const completed = totalSentAllTime + totalFailedAllTime;
  const deliveryRate = completed > 0 ? Math.round((totalSentAllTime / completed) * 1000) / 10 : 100;

  // Build 7-day rolling series ending today (UTC)
  const dayBuckets = new Map<string, { sent: number; failed: number }>();
  const dailySeries: DailySeriesPoint[] = [];

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const key = formatUtcDayKey(d);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    dayBuckets.set(key, { sent: 0, failed: 0 });
    dailySeries.push({ date: key, label, sent: 0, failed: 0 });
  }

  for (const log of logs) {
    const dayKey = log.sentAt.slice(0, 10);
    const bucket = dayBuckets.get(dayKey);
    if (!bucket) continue;
    if (log.status === 'sent') bucket.sent++;
    else if (log.status === 'failed') bucket.failed++;
  }

  for (const point of dailySeries) {
    const bucket = dayBuckets.get(point.date);
    if (bucket) {
      point.sent = bucket.sent;
      point.failed = bucket.failed;
    }
  }

  return {
    totalDailyCapacity,
    smtpDailyCapacity,
    sentToday,
    remainingToday,
    meetsThousandTarget: totalDailyCapacity >= 1000,
    deliveryRate,
    activeRelayCount: enabledRelays.length,
    totalSentAllTime,
    totalFailedAllTime,
    dailySeries,
  };
}
