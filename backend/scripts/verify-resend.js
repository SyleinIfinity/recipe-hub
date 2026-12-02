// Operator-only, fixed destination and content. Same run UUID safely retries both sends.
import { parseEnv } from '../src/config/env.js';
import { createEmailProvider } from '../src/integrations/email-provider.js';
const [flag, runId] = process.argv.slice(2);
try {
  if (
    flag !== '--send' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(runId || '')
  )
    throw new Error();
  // Parse just the required mail settings using an isolated offline configuration.
  const mail = Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(?:EMAIL_|RESEND_)/.test(key),
    ),
  );
  const config = parseEnv({
    ...mail,
    NODE_ENV: 'test',
    DB_NAME: 'recipe-hub-test',
    MONGODB_URI: 'mongodb://127.0.0.1/recipe-hub-test',
  });
  const provider = createEmailProvider(config);
  for (const sender of ['notification', 'admin']) {
    await provider.verifySender(sender, runId);
    console.log(sender + ': accepted by Resend');
  }
} catch {
  console.error(
    'Delivery check incomplete. Use --send <run UUID> with protected Resend settings. Retry with the same UUID within 24 hours.',
  );
  process.exitCode = 1;
}
