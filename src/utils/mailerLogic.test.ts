import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateQuotaSummary,
  isValidEmail,
  parseRecipientInput,
  renderTemplate,
  selectRelayForSend,
  validateSmtpHost,
} from './mailerLogic';
import type { DeliveryLog, SmtpRelay } from '../types/mailer';

test('isValidEmail accepts standard addresses and rejects header injection or malformed strings', () => {
  assert.equal(isValidEmail('alex@example.com'), true);
  assert.equal(isValidEmail('team+alerts@acme-corp.co.uk'), true);
  assert.equal(isValidEmail('bad-email'), false);
  assert.equal(isValidEmail('a@b.com\r\nBcc:evil@x.com'), false);
  assert.equal(isValidEmail(''), false);
});

test('renderTemplate substitutes variables and escapes HTML when requested', () => {
  const html = renderTemplate(
    '<p>Hello {{name}} from {{company}}</p>',
    { name: 'Maya <script>', company: 'Acme & Co' },
    true
  );
  assert.equal(html, '<p>Hello Maya &lt;script&gt; from Acme &amp; Co</p>');

  const subject = renderTemplate('Update for {{name}}', { name: 'Leo' }, false);
  assert.equal(subject, 'Update for Leo');
});

test('parseRecipientInput parses CSV, angle-bracket format, comma lists, and deduplicates', () => {
  const input = [
    'email,name,company',
    'maya@acme.co, Maya Lin, Acme Corp',
    'Leo Vance <leo@northstar.io>',
    'maya@acme.co, Duplicate, Acme',
    'invalid-address',
  ].join('\n');

  const result = parseRecipientInput(input, 'Launch List');
  assert.equal(result.valid.length, 2);
  assert.equal(result.valid[0].email, 'maya@acme.co');
  assert.equal(result.valid[0].name, 'Maya Lin');
  assert.equal(result.valid[0].company, 'Acme Corp');
  assert.equal(result.valid[0].listName, 'Launch List');
  assert.equal(result.valid[1].email, 'leo@northstar.io');
  assert.equal(result.valid[1].name, 'Leo Vance');
  assert.deepEqual(result.invalid, ['invalid-address']);
});

test('validateSmtpHost blocks private/loopback hosts and accepts valid external SMTP hosts', () => {
  assert.equal(validateSmtpHost('smtp-relay.brevo.com').valid, true);
  assert.equal(validateSmtpHost('in-v3.mailjet.com').valid, true);
  assert.equal(validateSmtpHost('localhost').valid, false);
  assert.equal(validateSmtpHost('127.0.0.1').valid, false);
  assert.equal(validateSmtpHost('169.254.169.254').valid, false);
  assert.equal(validateSmtpHost('192.168.1.10').valid, false);
  assert.equal(validateSmtpHost('https://smtp.brevo.com').valid, false);
});

test('selectRelayForSend balances load across live SMTP relays before using sandbox', () => {
  const relays: SmtpRelay[] = [
    {
      id: 'sandbox',
      name: 'Sandbox',
      provider: 'Built-in Sandbox',
      mode: 'sandbox',
      host: 'sandbox.local',
      port: 587,
      secure: false,
      username: 'sandbox',
      fromEmail: 'hello@example.com',
      fromName: 'SimpleMailer',
      dailyLimit: 1000,
      sentToday: 0,
      enabled: true,
      hasPassword: false,
    },
    {
      id: 'brevo',
      name: 'Brevo',
      provider: 'Brevo',
      mode: 'smtp',
      host: 'smtp-relay.brevo.com',
      port: 587,
      secure: false,
      username: 'u1',
      fromEmail: 'hello@example.com',
      fromName: 'SimpleMailer',
      dailyLimit: 300,
      sentToday: 150, // 50% used
      enabled: true,
      hasPassword: true,
    },
    {
      id: 'sendpulse',
      name: 'SendPulse',
      provider: 'SendPulse',
      mode: 'smtp',
      host: 'smtp-pulse.com',
      port: 465,
      secure: true,
      username: 'u2',
      fromEmail: 'hello@example.com',
      fromName: 'SimpleMailer',
      dailyLimit: 400,
      sentToday: 40, // 10% used
      enabled: true,
      hasPassword: true,
    },
  ];

  const picked = selectRelayForSend(relays, 'auto');
  assert.equal(picked?.id, 'sendpulse');

  const specific = selectRelayForSend(relays, 'brevo');
  assert.equal(specific?.id, 'brevo');

  // If an SMTP relay has a username but no password yet, auto-pool falls back to sandbox
  const unconfiguredOnly = relays.map((r) =>
    r.mode === 'smtp' ? { ...r, hasPassword: false } : r
  );
  assert.equal(selectRelayForSend(unconfiguredOnly, 'auto')?.id, 'sandbox');
});

test('calculateQuotaSummary verifies 1,000+ daily target and computes delivery rate', () => {
  const relays: SmtpRelay[] = [
    {
      id: 'r1',
      name: 'Brevo',
      provider: 'Brevo',
      mode: 'smtp',
      host: 'smtp-relay.brevo.com',
      port: 587,
      secure: false,
      username: 'u1',
      fromEmail: 'a@b.com',
      fromName: 'App',
      dailyLimit: 300,
      sentToday: 100,
      enabled: true,
      hasPassword: true,
    },
    {
      id: 'r2',
      name: 'Relay 2',
      provider: 'Custom',
      mode: 'smtp',
      host: 'smtp.example.org',
      port: 587,
      secure: false,
      username: 'u2',
      fromEmail: 'a@b.com',
      fromName: 'App',
      dailyLimit: 800,
      sentToday: 50,
      enabled: true,
      hasPassword: true,
    },
  ];

  const now = new Date('2026-12-06T12:00:00.000Z');
  const logs: DeliveryLog[] = [
    {
      id: 'l1',
      recipientEmail: 'x@example.com',
      recipientName: 'X',
      subject: 'Hi',
      relayId: 'r1',
      relayName: 'Brevo',
      messageId: 'm1',
      status: 'sent',
      mode: 'smtp',
      sentAt: '2026-12-06T10:00:00.000Z',
    },
    {
      id: 'l2',
      recipientEmail: 'y@example.com',
      recipientName: 'Y',
      subject: 'Hi',
      relayId: 'r1',
      relayName: 'Brevo',
      messageId: 'm2',
      status: 'sent',
      mode: 'smtp',
      sentAt: '2026-12-06T11:00:00.000Z',
    },
    {
      id: 'l3',
      recipientEmail: 'z@example.com',
      recipientName: 'Z',
      subject: 'Hi',
      relayId: 'r1',
      relayName: 'Brevo',
      messageId: 'm3',
      status: 'failed',
      mode: 'smtp',
      errorMessage: 'Mailbox unavailable',
      sentAt: '2026-12-05T11:00:00.000Z',
    },
  ];

  const summary = calculateQuotaSummary(relays, logs, now);
  assert.equal(summary.totalDailyCapacity, 1100);
  assert.equal(summary.meetsThousandTarget, true);
  assert.equal(summary.sentToday, 150);
  assert.equal(summary.remainingToday, 950);
  assert.equal(summary.deliveryRate, 66.7);
  assert.equal(summary.dailySeries.length, 7);
  assert.equal(summary.dailySeries[6].sent, 2);
  assert.equal(summary.dailySeries[5].failed, 1);
});
