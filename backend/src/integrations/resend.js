import { createHash } from 'node:crypto';
import { AppError } from '../shared/errors.js';

export function createResendTransport(config, fetchImpl) {
  return {
    async send(sender, message, intent) {
      const admin = sender === 'admin';
      const name = admin
        ? config.EMAIL_ADMIN_FROM_NAME
        : config.EMAIL_FROM_NAME;
      const address = admin ? config.EMAIL_ADMIN_FROM : config.EMAIL_FROM;
      const key = admin ? config.RESEND_ADMIN_API_KEY : config.RESEND_API_KEY;
      const payload = JSON.stringify({
        from: '"' + name.replace(/["\\]/g, '\\$&') + '" <' + address + '>',
        to: [message.to],
        reply_to: config.EMAIL_REPLY_TO,
        subject: message.subject,
        // Auth links remain plain text. Domain tracking must also be off.
        text: message.text,
      });
      const idempotencyKey = createHash('sha256')
        .update(sender + '/' + intent)
        .digest('hex');
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetchImpl('https://api.resend.com/emails', {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(config.RESEND_TIMEOUT_MS),
            headers: {
              Authorization: 'Bearer ' + key,
              'Content-Type': 'application/json',
              'Idempotency-Key': idempotencyKey,
            },
            body: payload,
          });
          if (response.ok && (await response.json())?.id)
            return { accepted: true };
          await response.body?.cancel().catch(() => {});
          if (response.status >= 500 && attempt === 0) continue;
          throw new AppError(503, 'EMAIL_REJECTED', 'Email was not accepted');
        } catch (error) {
          if (error instanceof AppError) throw error;
          if (attempt === 1)
            throw new AppError(
              503,
              error.name === 'TimeoutError'
                ? 'EMAIL_TIMEOUT'
                : 'EMAIL_DELIVERY_FAILED',
              'Email delivery unavailable',
            );
        }
      }
    },
  };
}
