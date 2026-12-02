import { createResendTransport } from './resend.js';
import nodemailer from 'nodemailer';
import { AppError } from '../shared/errors.js';

const unavailable = () =>
  new AppError(503, 'EMAIL_UNAVAILABLE', 'Email delivery unavailable');
const escapeHtml = (value) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ],
  );

function authMessage(config, { email, purpose, token }) {
  if (
    !['password_reset', 'email_verify'].includes(purpose) ||
    !/^[A-Za-z0-9_-]{43}$/.test(token)
  )
    throw new AppError(503, 'EMAIL_CONTENT_INVALID', 'Invalid email content');
  const reset = purpose === 'password_reset';
  const label = reset ? 'Đặt lại mật khẩu' : 'Xác minh email';
  const url = new URL(
    reset ? '/auth/reset-password' : '/auth/verify-email',
    config.APP_PUBLIC_URL,
  );
  url.hash = new URLSearchParams({ token }).toString();
  const expiry = `Liên kết có hiệu lực trong ${config.AUTH_TOKEN_MINUTES} phút và chỉ được sử dụng một lần.`;
  const ignore = 'Nếu bạn không yêu cầu thao tác này, hãy bỏ qua email này.';
  return {
    to: email,
    subject: `Recipe Hub — ${label}`,
    text: `Xin chào,\n\n${label} cho tài khoản Recipe Hub của bạn:\n${url.href}\n\n${expiry}\n${ignore}`,
    html: `<p>Xin chào,</p><p><a href="${escapeHtml(url.href)}">${label} cho tài khoản Recipe Hub</a></p><p>${expiry}</p><p>${ignore}</p>`,
  };
}
export function createEmailProvider(
  config,
  createTransport = nodemailer.createTransport,
  fetchImpl = globalThis.fetch,
) {
  if (!(
    config.EMAIL_ENABLED ??
    config.SMTP_ENABLED ??
    Boolean(config.SMTP_HOST)
  ))
    return {
      available: false,
      async verify() {
        throw unavailable();
      },
      async send() {
        throw unavailable();
      },
    };
  const resend =
    config.EMAIL_PROVIDER === 'resend'
      ? createResendTransport(config, fetchImpl)
      : null;
  const timeout = config.SMTP_TIMEOUT_MS;
  async function execute(operation) {
    let transport, timer;
    try {
      transport = createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_PORT === 465,
        requireTLS: config.SMTP_PORT !== 465,
        opportunisticTLS: false,
        ignoreTLS: false,
        tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
        auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD },
        connectionTimeout: timeout,
        greetingTimeout: timeout,
        socketTimeout: timeout,
        dnsTimeout: timeout,
        logger: false,
        debug: false,
        transactionLog: false,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
      return await Promise.race([
        operation(transport),
        new Promise((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new AppError(503, 'EMAIL_TIMEOUT', 'Email operation timed out'),
              ),
            timeout,
          );
        }),
      ]);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        503,
        'EMAIL_DELIVERY_FAILED',
        'Email operation failed',
      );
    } finally {
      clearTimeout(timer);
      try {
        transport?.close?.();
      } catch {
        /* Do not expose provider errors during cleanup. */
      }
    }
  }
  return {
    available: true,
    ...(resend && {
      // Only the operator preflight exposes this action, using aggregate checks.
      async sendDeploymentReport(result, runId) {
        if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(runId))
          throw unavailable();
        const text = [
          'Kết quả kiểm tra trước phát hành Recipe Hub.',
          'Quyền database đúng phạm vi: ' +
            (result.scoped ? 'có' : 'cần kiểm tra'),
          'Có quản trị viên hoạt động: ' +
            (result.activeAdminCount > 0 ? 'có' : 'chưa có'),
          'Mật khẩu demo còn hoạt động: ' +
            (result.sharedDemoPassword > 0 ? 'có' : 'không'),
          'Đủ index yêu cầu: ' +
            (Object.keys(result.missingIndexes).length ? 'chưa đủ' : 'đủ'),
        ].join('\n');
        return resend.send(
          'admin',
          {
            to: config.EMAIL_SUPPORT_ADDRESS,
            subject: 'Recipe Hub — Kiểm tra trước phát hành',
            text,
          },
          'release/' + runId,
        );
      },
      // Operator-only delivery probes. Recipient, subject and body are fixed.
      async verifySender(sender, runId) {
        if (
          !['notification', 'admin'].includes(sender) ||
          !/^[a-f0-9-]{36}$/i.test(runId)
        )
          throw unavailable();
        return resend.send(
          sender,
          {
            to: config.EMAIL_SUPPORT_ADDRESS,
            subject: 'Recipe Hub — Kiểm tra kênh ' + sender,
            text:
              'Thông báo kiểm tra cấu hình gửi thư Recipe Hub. Mã lượt kiểm tra: ' +
              runId,
          },
          runId,
        );
      },
    }),
    async verify() {
      if (resend) throw unavailable();
      return execute(async (transport) => {
        if ((await transport.verify()) !== true) throw unavailable();
        return { verified: true };
      });
    },
    async send({ email, purpose, token }) {
      const message = authMessage(config, { email, purpose, token });
      if (resend) return resend.send('notification', message, token);
      return execute(async (transport) => {
        const result = await transport.sendMail({
          ...message,
          from: { name: config.EMAIL_FROM_NAME, address: config.EMAIL_FROM },
        });
        if (
          !result?.accepted?.some(
            (address) => address.toLowerCase() === email.toLowerCase(),
          ) ||
          result.rejected?.length
        )
          throw new AppError(503, 'EMAIL_REJECTED', 'Email was not accepted');
        return { accepted: true };
      });
    },
  };
}
