export type RelayMode = 'smtp' | 'sandbox';

export interface SmtpRelay {
  id: string;
  name: string;
  provider: string;
  mode: RelayMode;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  fromEmail: string;
  fromName: string;
  dailyLimit: number;
  sentToday: number;
  enabled: boolean;
  hasPassword: boolean;
  lastVerifiedAt?: string;
  lastError?: string;
}

export interface Recipient {
  id: string;
  email: string;
  name: string;
  company: string;
  listName: string;
  status: 'subscribed' | 'unsubscribed';
  createdAt: string;
}

export type DeliveryStatus = 'sent' | 'failed' | 'queued';

export interface DeliveryLog {
  id: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  relayId: string;
  relayName: string;
  messageId: string;
  status: DeliveryStatus;
  mode: RelayMode;
  errorMessage?: string;
  sentAt: string;
}

export interface EmailTemplate {
  id: string;
  name: string;
  category: string;
  subject: string;
  htmlBody: string;
  textBody: string;
}

export interface DailySeriesPoint {
  date: string;
  label: string;
  sent: number;
  failed: number;
}

export interface QuotaSummary {
  totalDailyCapacity: number;
  smtpDailyCapacity: number;
  sentToday: number;
  remainingToday: number;
  meetsThousandTarget: boolean;
  deliveryRate: number;
  activeRelayCount: number;
  totalSentAllTime: number;
  totalFailedAllTime: number;
  dailySeries: DailySeriesPoint[];
}

export interface RelayPreset {
  id: string;
  provider: string;
  host: string;
  port: number;
  secure: boolean;
  dailyLimit: number;
  freeTierSummary: string;
}
