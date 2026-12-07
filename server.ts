import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import nodemailer, { type Transporter } from 'nodemailer';
import { createServer as createViteServer } from 'vite';
import { mailerStore } from './src/server/mailerStore';
import {
  isValidEmail,
  parseRecipientInput,
  renderTemplate,
  sanitizeHeaderValue,
  selectRelayForSend,
  validateSmtpHost,
} from './src/utils/mailerLogic';
import type { DeliveryLog, SmtpRelay } from './src/types/mailer';

const PORT = Number(process.env.PORT || 3000);
const MAX_BATCH_SIZE = 250;

function createTransporter(relay: SmtpRelay, password: string) {
  return nodemailer.createTransport({
    host: relay.host,
    port: relay.port,
    secure: relay.secure,
    auth: relay.username
      ? {
          user: relay.username,
          pass: password,
        }
      : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Full dashboard snapshot
  app.get('/api/dashboard', (_req, res) => {
    res.json(mailerStore.getDashboardData());
  });

  // Add SMTP Relay
  app.post('/api/relays', (req, res) => {
    const body = req.body ?? {};
    const mode = body.mode === 'sandbox' ? 'sandbox' : 'smtp';
    const name = sanitizeHeaderValue(String(body.name || '')).slice(0, 80);
    const provider = sanitizeHeaderValue(String(body.provider || 'Custom SMTP')).slice(0, 60);
    const host = String(body.host || '').trim();
    const port = Number(body.port ?? 587);
    const secure = Boolean(body.secure);
    const username = sanitizeHeaderValue(String(body.username || '')).slice(0, 160);
    const password = typeof body.password === 'string' ? body.password : '';
    const fromEmail = String(body.fromEmail || '').trim().toLowerCase();
    const fromName = sanitizeHeaderValue(String(body.fromName || 'SimpleMailer')).slice(0, 80);
    const dailyLimit = Math.floor(Number(body.dailyLimit ?? 300));
    const enabled = body.enabled !== false;

    if (!name) {
      return res.status(400).json({ error: 'Relay name is required.' });
    }
    if (mode === 'smtp') {
      const hostCheck = validateSmtpHost(host);
      if (!hostCheck.valid) {
        return res.status(400).json({ error: hostCheck.reason });
      }
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return res.status(400).json({ error: 'SMTP port must be between 1 and 65535.' });
    }
    if (!isValidEmail(fromEmail)) {
      return res.status(400).json({ error: 'A valid From email address is required.' });
    }
    if (!Number.isFinite(dailyLimit) || dailyLimit < 1 || dailyLimit > 50000) {
      return res.status(400).json({ error: 'Daily limit must be between 1 and 50,000.' });
    }

    const created = mailerStore.addRelay(
      {
        name,
        provider,
        mode,
        host: mode === 'sandbox' ? 'sandbox.simplemailer.internal' : host,
        port,
        secure,
        username,
        fromEmail,
        fromName: fromName || 'SimpleMailer',
        dailyLimit,
        enabled,
      },
      password
    );

    return res.status(201).json({ relay: created, dashboard: mailerStore.getDashboardData() });
  });

  // Update SMTP Relay
  app.patch('/api/relays/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body ?? {};
    const patch: Record<string, unknown> = {};

    if (typeof body.enabled === 'boolean') {
      patch.enabled = body.enabled;
    }
    if (typeof body.name === 'string' && body.name.trim()) {
      patch.name = sanitizeHeaderValue(body.name).slice(0, 80);
    }
    if (typeof body.host === 'string' && body.host.trim()) {
      const hostCheck = validateSmtpHost(body.host);
      if (!hostCheck.valid) {
        return res.status(400).json({ error: hostCheck.reason });
      }
      patch.host = body.host.trim();
    }
    if (body.port !== undefined) {
      const port = Number(body.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        return res.status(400).json({ error: 'SMTP port must be between 1 and 65535.' });
      }
      patch.port = port;
    }
    if (typeof body.secure === 'boolean') {
      patch.secure = body.secure;
    }
    if (typeof body.username === 'string') {
      patch.username = sanitizeHeaderValue(body.username).slice(0, 160);
    }
    if (typeof body.fromEmail === 'string' && body.fromEmail.trim()) {
      const email = body.fromEmail.trim().toLowerCase();
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Invalid From email address.' });
      }
      patch.fromEmail = email;
    }
    if (typeof body.fromName === 'string') {
      patch.fromName = sanitizeHeaderValue(body.fromName).slice(0, 80);
    }
    if (body.dailyLimit !== undefined) {
      const dailyLimit = Math.floor(Number(body.dailyLimit));
      if (!Number.isFinite(dailyLimit) || dailyLimit < 1 || dailyLimit > 50000) {
        return res.status(400).json({ error: 'Daily limit must be between 1 and 50,000.' });
      }
      patch.dailyLimit = dailyLimit;
    }

    const password = typeof body.password === 'string' ? body.password : undefined;
    const updated = mailerStore.updateRelay(id, patch, password);
    if (!updated) {
      return res.status(404).json({ error: 'Relay not found.' });
    }
    return res.json({ relay: updated, dashboard: mailerStore.getDashboardData() });
  });

  // Delete SMTP Relay
  app.delete('/api/relays/:id', (req, res) => {
    const relays = mailerStore.getRelays();
    if (relays.length <= 1) {
      return res.status(400).json({ error: 'At least one relay must remain configured.' });
    }
    const deleted = mailerStore.deleteRelay(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Relay not found.' });
    }
    return res.json({ ok: true, dashboard: mailerStore.getDashboardData() });
  });

  // Test SMTP Relay connection via nodemailer.verify()
  app.post('/api/relays/:id/test', async (req, res) => {
    const relay = mailerStore.getRelays().find((r) => r.id === req.params.id);
    if (!relay) {
      return res.status(404).json({ error: 'Relay not found.' });
    }

    if (relay.mode === 'sandbox') {
      const verifiedAt = new Date().toISOString();
      mailerStore.updateRelay(relay.id, { lastVerifiedAt: verifiedAt, lastError: undefined });
      return res.json({
        ok: true,
        message: 'Local Sandbox relay verified and ready for dry-run delivery.',
        dashboard: mailerStore.getDashboardData(),
      });
    }

    const hostCheck = validateSmtpHost(relay.host);
    if (!hostCheck.valid) {
      return res.status(400).json({ error: hostCheck.reason });
    }

    const secret = mailerStore.getRelaySecret(relay.id);
    if (relay.username && !secret) {
      return res.status(400).json({
        error: 'No SMTP password or API key is stored in server memory for this relay. Edit the relay to add credentials.',
      });
    }

    try {
      const transporter = createTransporter(relay, secret ?? '');
      await transporter.verify();
      const verifiedAt = new Date().toISOString();
      mailerStore.updateRelay(relay.id, { lastVerifiedAt: verifiedAt, lastError: undefined });
      return res.json({
        ok: true,
        message: `Connected cleanly to ${relay.host}:${relay.port}`,
        dashboard: mailerStore.getDashboardData(),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'SMTP handshake failed';
      mailerStore.updateRelay(relay.id, { lastError: reason });
      return res.status(502).json({
        ok: false,
        error: `SMTP verification failed: ${reason}`,
        dashboard: mailerStore.getDashboardData(),
      });
    }
  });

  // Import or add recipients
  app.post('/api/recipients/import', (req, res) => {
    const body = req.body ?? {};
    const raw = typeof body.raw === 'string' ? body.raw : '';
    const listName = sanitizeHeaderValue(String(body.listName || 'General')).slice(0, 60) || 'General';

    if (!raw.trim()) {
      return res.status(400).json({ error: 'Enter at least one email address or CSV row.' });
    }

    const parsed = parseRecipientInput(raw, listName);
    if (parsed.valid.length === 0) {
      return res.status(400).json({
        error: 'No valid email addresses found.',
        invalid: parsed.invalid,
      });
    }

    const { added, skippedDuplicates } = mailerStore.addRecipients(parsed.valid);
    return res.status(201).json({
      addedCount: added.length,
      skippedDuplicates,
      invalidCount: parsed.invalid.length,
      invalid: parsed.invalid,
      dashboard: mailerStore.getDashboardData(),
    });
  });

  // Update recipient subscription status
  app.patch('/api/recipients/:id', (req, res) => {
    const status = req.body?.status === 'unsubscribed' ? 'unsubscribed' : 'subscribed';
    const updated = mailerStore.updateRecipientStatus(req.params.id, status);
    if (!updated) {
      return res.status(404).json({ error: 'Recipient not found.' });
    }
    return res.json({ recipient: updated, dashboard: mailerStore.getDashboardData() });
  });

  // Delete recipient
  app.delete('/api/recipients/:id', (req, res) => {
    const deleted = mailerStore.deleteRecipient(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Recipient not found.' });
    }
    return res.json({ ok: true, dashboard: mailerStore.getDashboardData() });
  });

  // Send single email or batch campaign
  app.post('/api/send', async (req, res) => {
    const body = req.body ?? {};
    const subjectTemplate = sanitizeHeaderValue(String(body.subject || '')).slice(0, 200);
    const htmlTemplate = String(body.htmlBody || '');
    const textTemplate = String(body.textBody || '');
    const preferredRelayId = typeof body.relayId === 'string' ? body.relayId : 'auto';
    const customFromName = sanitizeHeaderValue(String(body.fromName || '')).slice(0, 80);
    const customFromEmail = String(body.fromEmail || '').trim().toLowerCase();
    const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];

    if (!subjectTemplate) {
      return res.status(400).json({ error: 'Email subject is required.' });
    }
    if (!htmlTemplate.trim() && !textTemplate.trim()) {
      return res.status(400).json({ error: 'Email body content is required.' });
    }
    if (customFromEmail && !isValidEmail(customFromEmail)) {
      return res.status(400).json({ error: 'From email address is invalid.' });
    }
    if (rawRecipients.length === 0) {
      return res.status(400).json({ error: 'Provide at least one recipient.' });
    }
    if (rawRecipients.length > MAX_BATCH_SIZE) {
      return res.status(400).json({
        error: `Batch request exceeds ${MAX_BATCH_SIZE} recipients per dispatch. Split larger lists into multiple batches.`,
      });
    }

    const targets: Array<{ email: string; name: string; company: string }> = [];
    const invalidRecipients: string[] = [];
    const seen = new Set<string>();

    for (const entry of rawRecipients) {
      const email = String(entry?.email || '').trim().toLowerCase();
      if (!isValidEmail(email)) {
        if (email) invalidRecipients.push(email);
        continue;
      }
      if (seen.has(email)) continue;
      seen.add(email);
      targets.push({
        email,
        name: sanitizeHeaderValue(String(entry?.name || email.split('@')[0])).slice(0, 80),
        company: sanitizeHeaderValue(String(entry?.company || '')).slice(0, 80),
      });
    }

    if (targets.length === 0) {
      return res.status(400).json({
        error: 'No valid recipient email addresses provided.',
        invalidRecipients,
      });
    }

    const transporters = new Map<string, Transporter>();
    const newLogs: DeliveryLog[] = [];
    let sentCount = 0;
    let failedCount = 0;

    for (const target of targets) {
      const relays = mailerStore.getRelays();
      const relay = selectRelayForSend(relays, preferredRelayId);

      const variables = {
        name: target.name,
        email: target.email,
        company: target.company || 'your team',
      };
      const renderedSubject = sanitizeHeaderValue(renderTemplate(subjectTemplate, variables, false));
      const renderedHtml = htmlTemplate.trim()
        ? renderTemplate(htmlTemplate, variables, true)
        : undefined;
      const renderedText = textTemplate.trim()
        ? renderTemplate(textTemplate, variables, false)
        : undefined;

      if (!relay) {
        failedCount++;
        newLogs.push({
          id: `log-${crypto.randomUUID().slice(0, 8)}`,
          recipientEmail: target.email,
          recipientName: target.name,
          subject: renderedSubject,
          relayId: preferredRelayId,
          relayName: 'Quota Exhausted',
          messageId: '-',
          status: 'failed',
          mode: 'smtp',
          errorMessage: 'No active relay with remaining daily quota available.',
          sentAt: new Date().toISOString(),
        });
        continue;
      }

      if (relay.mode === 'sandbox') {
        mailerStore.incrementRelaySent(relay.id);
        sentCount++;
        newLogs.push({
          id: `log-${crypto.randomUUID().slice(0, 8)}`,
          recipientEmail: target.email,
          recipientName: target.name,
          subject: renderedSubject,
          relayId: relay.id,
          relayName: relay.name,
          messageId: `<${crypto.randomUUID().slice(0, 12)}@simplemailer.internal>`,
          status: 'sent',
          mode: 'sandbox',
          sentAt: new Date().toISOString(),
        });
        continue;
      }

      // Real SMTP delivery via nodemailer
      const hostCheck = validateSmtpHost(relay.host);
      const secret = mailerStore.getRelaySecret(relay.id);
      if (!hostCheck.valid || (relay.username && !secret)) {
        failedCount++;
        newLogs.push({
          id: `log-${crypto.randomUUID().slice(0, 8)}`,
          recipientEmail: target.email,
          recipientName: target.name,
          subject: renderedSubject,
          relayId: relay.id,
          relayName: relay.name,
          messageId: '-',
          status: 'failed',
          mode: 'smtp',
          errorMessage: !hostCheck.valid
            ? hostCheck.reason
            : 'SMTP relay password is not configured in server memory.',
          sentAt: new Date().toISOString(),
        });
        continue;
      }

      let transporter = transporters.get(relay.id);
      if (!transporter) {
        transporter = createTransporter(relay, secret ?? '');
        transporters.set(relay.id, transporter);
      }

      const senderEmail = customFromEmail || relay.fromEmail;
      const senderName = customFromName || relay.fromName;

      try {
        const info = await transporter.sendMail({
          from: `"${senderName}" <${senderEmail}>`,
          to: target.name ? `"${target.name}" <${target.email}>` : target.email,
          subject: renderedSubject,
          text: renderedText,
          html: renderedHtml,
        });
        mailerStore.incrementRelaySent(relay.id);
        sentCount++;
        newLogs.push({
          id: `log-${crypto.randomUUID().slice(0, 8)}`,
          recipientEmail: target.email,
          recipientName: target.name,
          subject: renderedSubject,
          relayId: relay.id,
          relayName: relay.name,
          messageId: info.messageId || `<${crypto.randomUUID().slice(0, 12)}@${relay.host}>`,
          status: 'sent',
          mode: 'smtp',
          sentAt: new Date().toISOString(),
        });
      } catch (err) {
        failedCount++;
        const reason = err instanceof Error ? err.message : 'SMTP delivery failed';
        mailerStore.updateRelay(relay.id, { lastError: reason });
        newLogs.push({
          id: `log-${crypto.randomUUID().slice(0, 8)}`,
          recipientEmail: target.email,
          recipientName: target.name,
          subject: renderedSubject,
          relayId: relay.id,
          relayName: relay.name,
          messageId: '-',
          status: 'failed',
          mode: 'smtp',
          errorMessage: reason,
          sentAt: new Date().toISOString(),
        });
      }
    }

    for (const transporter of transporters.values()) {
      transporter.close();
    }

    mailerStore.appendLogs(newLogs);

    return res.json({
      ok: sentCount > 0,
      sentCount,
      failedCount,
      invalidRecipients,
      logs: newLogs,
      dashboard: mailerStore.getDashboardData(),
    });
  });

  // Clear delivery logs
  app.delete('/api/logs', (_req, res) => {
    mailerStore.clearLogs();
    res.json({ ok: true, dashboard: mailerStore.getDashboardData() });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SimpleMailer server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
