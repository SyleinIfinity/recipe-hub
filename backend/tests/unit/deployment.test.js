import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import request from 'supertest';
import express from 'express';
import gateway from '../../../middleware.js';
import { requireDeploymentIdentity } from '../../src/config/atlas.js';
import { parseEnv } from '../../src/config/env.js';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/config/logger.js';
import { createSecurity } from '../../src/config/security.js';
import { requireOriginProxy } from '../../src/middleware/origin-proxy.js';
import { createEmailProvider } from '../../src/integrations/email-provider.js';
import { createMediaCleanup } from '../../src/modules/media/media-cleanup.js';
import { uploadRoot, cleanupFolders } from '../../src/config/cloudinary.js';
import { prepareUpload } from '../../src/integrations/image-storage/storage.contract.js';
import { createStorage } from '../../src/integrations/image-storage/storage.js';

const spec = parse(
  readFileSync(new URL('../../../render.yaml', import.meta.url), 'utf8'),
).services[0];
const base = {
  ...Object.fromEntries(
    spec.envVars.map(({ key, value }) => [
      key,
      value ?? 'fixture-private-' + key.repeat(3),
    ]),
  ),
  RENDER: 'true',
  APP_PUBLIC_URL: 'https://kitchen.example.test',
  APP_ORIGINS: 'https://kitchen.example.test',
  MONGODB_URI:
    'mongodb+srv://recipehub_backend:fixture@recipe-hub.7anvb69.mongodb.net/recipe-hub?retryWrites=true&w=majority&authSource=admin',
  PORT: '12999',
};
const config = parseEnv(base);
afterEach(() => vi.unstubAllEnvs());
it('starts with the Render Blueprint, native packages and injected port; rejects incomplete or insecure profiles', () => {
  expect(spec).toMatchObject({
    plan: 'free',
    region: 'singapore',
    branch: 'main',
    healthCheckPath: '/health/ready',
    autoDeployTrigger: 'checksPass',
  });
  expect(config.PORT).toBe(12999);
  for (const changes of [
    { EMAIL_ENABLED: 'false' },
    { MEDIA_PROVIDER: 'fake' },
    { ORIGIN_PROXY_SECRET: '' },
    { EMAIL_PROVIDER: 'smtp' },
    { APP_PUBLIC_URL: 'https://different.test' },
    { IMAGE_DELIVERY_POLICY: 'public' },
    { RESEND_ADMIN_API_KEY: base.RESEND_API_KEY },
    { MONGODB_URI: base.MONGODB_URI + '&tls=false' },
    { MONGODB_URI: base.MONGODB_URI.replace('recipehub_backend', 'other') },
  ])
    expect(() => parseEnv({ ...base, ...changes })).toThrow();
});
it('allows Render startup only with the database-specific Atlas role and identity', async () => {
  const users = [{ user: 'recipehub_backend', db: 'admin' }];
  const scoped = [{ role: 'readWrite', db: 'recipe-hub' }];
  const db = (authenticatedUsers, authenticatedUserRoles) => ({
    command: async () => ({
      authInfo: { authenticatedUsers, authenticatedUserRoles },
    }),
  });
  await expect(
    requireDeploymentIdentity(db(users, scoped)),
  ).resolves.toBeUndefined();
  for (const roles of [
    [{ role: 'readWriteAnyDatabase', db: 'admin' }],
    [...scoped, { role: 'read', db: 'another-db' }],
    [{ role: 'readWrite', db: 'another-db' }],
  ])
    await expect(requireDeploymentIdentity(db(users, roles))).rejects.toThrow();
  await expect(requireDeploymentIdentity(db([], scoped))).rejects.toThrow();
});

it('isolates authenticated media cleanup and protects unmarked imported records', async () => {
  for (const env of ['development', 'production']) {
    const cfg = { ...config, NODE_ENV: env };
    const folders = cleanupFolders(cfg);
    const upload = prepareUpload(
      { purpose: 'recipe_cover', source: Buffer.from('test') },
      { ...cfg, CLOUDINARY_ASSET_FOLDER: uploadRoot(cfg) },
    );
    expect(upload.options.asset_folder).toBe(
      'recipe-hub/' + env + '/recipes/covers',
    );
    expect(folders).toContain(upload.folder);
    const find = vi
      .fn()
      .mockReturnValue({ sort: () => ({ limit: async () => [] }) });
    const worker = createMediaCleanup({
      MediaAsset: { find },
      service: { assertEnabled() {} },
      config: cfg,
    });
    await worker.runOnce({ dryRun: true });
    expect(find.mock.calls[0][0].assetFolder.$in).toEqual(folders);
    expect(folders).not.toContain('recipe-hub/recipes/covers');
  }
});
it('refuses cleanup when Cloudinary reports an asset in another folder or omits its folder', async () => {
  const ref = {
    publicId: crypto.randomUUID(),
    resourceType: 'image',
    deliveryType: 'authenticated',
  };
  for (const asset_folder of ['recipe-hub/development/avatars', undefined]) {
    const storage = createStorage(config, 'cloudinary', {
      inspect: async () => ({ metadata: { asset_folder } }),
    });
    expect(
      await storage.inspectImage(ref, 'recipe-hub/production/avatars'),
    ).toEqual({ outcome: 'unknown' });
  }
});
it('keeps Render health probes separate from the Vercel origin boundary', async () => {
  const app = createApp({
    config,
    logger: createLogger('silent'),
    isReady: async () => true,
  });
  await request(app).get('/health/ready').expect(200);
  await request(app)
    .get('/api/v1/health')
    .set('X-Forwarded-For', '192.0.2.1')
    .expect(403);
  const forwarded = {
    'x-recipe-proxy': base.ORIGIN_PROXY_SECRET,
    'x-recipe-client-ip': '192.0.2.2',
  };
  await request(app).get('/api/v1/health').set(forwarded).expect(200);
  await request(app).get('/api/docs').set(forwarded).expect(404);
  await request(app)
    .get('/api/v1/health')
    .set({ ...forwarded, 'x-recipe-client-ip': 'invalid' })
    .expect(403);
  const limiter = express()
    .use(
      requireOriginProxy(base.ORIGIN_PROXY_SECRET),
      createSecurity(config).limit(1),
    )
    .get('/', (_q, r) => r.sendStatus(200));
  await request(limiter).get('/').set(forwarded).expect(200);
  await request(limiter)
    .get('/')
    .set(forwarded)
    .set('X-Forwarded-For', '192.0.2.88')
    .expect(429);
  await request(limiter)
    .get('/')
    .set({ ...forwarded, 'x-recipe-client-ip': '192.0.2.3' })
    .expect(200);
});
it('allows automatic Vercel Git deployments only from main, including a default block for nested branches', () => {
  const config = JSON.parse(
    readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8'),
  );
  // Vercel enables unmatched branches and lets any matching true rule win.
  expect(config.git.deploymentEnabled).toStrictEqual({
    '**': false,
    main: true,
  });
});
it('routes deep links to the SPA and preserves API bodies, errors and static paths', () => {
  const routing = JSON.parse(
    readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8'),
  );
  expect(routing.proxy).toEqual({
    entrypoint: 'middleware.js',
    matcher: '/api/:path*',
  });
  expect(routing.skipMiddlewareRequestBody).toBe(true);
  const fallbacks = routing.rewrites.filter(
    ({ destination }) => destination === '/index.html',
  );
  const servesSpa = (path) =>
    fallbacks.some(({ source }) => new RegExp('^' + source + '$').test(path));
  for (const path of [
    '/',
    '/admin/login',
    '/my/meal-plans',
    '/recipes/mon-ngon',
  ])
    expect(servesSpa(path)).toBe(true);
  for (const path of [
    '/api',
    '/api/v1/missing',
    '/assets/app.js',
    '/favicon.ico',
  ])
    expect(servesSpa(path)).toBe(false);
});
it('rewrites only production API requests with server credentials and the platform IP', () => {
  const req = new Request(
    'https://kitchen.example.test/api/v1/media/images?slot=1',
    {
      method: 'POST',
      headers: {
        'x-vercel-forwarded-for': '192.0.2.2',
        'x-recipe-client-ip': 'ignored',
        'x-recipe-proxy': 'ignored',
        cookie: 'session=fixture',
        'content-type': 'multipart/form-data; boundary=fixture',
        'x-csrf-token': 'fixture',
      },
    },
  );
  vi.stubEnv('VERCEL_ENV', 'preview');
  expect(gateway(req).status).toBe(503);
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('RENDER_API_ORIGIN', 'https://fixture.onrender.com');
  vi.stubEnv('ORIGIN_PROXY_SECRET', base.ORIGIN_PROXY_SECRET);
  const response = gateway(req);
  const headers = response.headers;
  expect(headers.get('x-middleware-rewrite')).toBe(
    'https://fixture.onrender.com/api/v1/media/images?slot=1',
  );
  for (const [name, value] of Object.entries({
    'x-recipe-proxy': base.ORIGIN_PROXY_SECRET,
    'x-recipe-client-ip': '192.0.2.2',
    cookie: 'session=fixture',
    'x-csrf-token': 'fixture',
    'content-type': 'multipart/form-data; boundary=fixture',
  }))
    expect(headers.get('x-middleware-request-' + name)).toBe(value);
});
describe('Resend HTTPS', () => {
  const msg = {
    email: 'recipient@example.test',
    purpose: 'password_reset',
    token: 'z'.repeat(43),
  };
  it('retries the same content and key after response loss, without tracking HTML', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('lost'))
      .mockResolvedValue(new Response('{"id":"receipt"}'));
    const mail = createEmailProvider(config, undefined, send);
    expect(await mail.send(msg)).toEqual({ accepted: true });
    const [url, first] = send.mock.calls[0],
      [, retry] = send.mock.calls[1];
    expect(url).toBe('https://api.resend.com/emails');
    expect(first.headers).toEqual(retry.headers);
    expect(first.body).toBe(retry.body);
    expect(first.headers.Authorization).toBe('Bearer ' + base.RESEND_API_KEY);
    expect(JSON.parse(first.body)).toMatchObject({
      text: expect.stringContaining('/auth/reset-password#token='),
      reply_to: base.EMAIL_REPLY_TO,
    });
    expect(JSON.parse(first.body)).not.toHaveProperty('html');
  });
  it('isolates the support sender and never retries a permanent rejection or logs its body', async () => {
    const send = vi
      .fn()
      .mockResolvedValue(
        new Response('private provider error', { status: 403 }),
      );
    const mail = createEmailProvider(config, undefined, send);
    await expect(
      mail.verifySender('admin', crypto.randomUUID()),
    ).rejects.toMatchObject({ code: 'EMAIL_REJECTED' });
    expect(send).toHaveBeenCalledTimes(1);
    const [, options] = send.mock.calls[0];
    expect(options.headers.Authorization).toBe(
      'Bearer ' + base.RESEND_ADMIN_API_KEY,
    );
    expect(JSON.parse(options.body)).toMatchObject({
      from: expect.stringContaining(base.EMAIL_ADMIN_FROM),
      to: [base.EMAIL_SUPPORT_ADDRESS],
    });
  });
  it('sends an operator release report only to the configured support mailbox', async () => {
    const send = vi.fn().mockResolvedValue(new Response('{"id":"receipt"}'));
    const provider = createEmailProvider(config, undefined, send);
    await provider.sendDeploymentReport(
      {
        scoped: true,
        activeAdminCount: 1,
        sharedDemoPassword: 0,
        missingIndexes: {},
        email: 'ignored@example.test',
      },
      crypto.randomUUID(),
    );
    const options = send.mock.calls[0][1];
    expect(options.headers.Authorization).toBe(
      'Bearer ' + base.RESEND_ADMIN_API_KEY,
    );
    expect(JSON.parse(options.body).to).toEqual([base.EMAIL_SUPPORT_ADDRESS]);
    expect(options.body).not.toContain('ignored@example.test');
  });
  it('aborts both bounded attempts and reports a sanitized timeout', async () => {
    const send = vi.fn(
      async (_url, { signal }) =>
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          }),
        ),
    );
    const mail = createEmailProvider(
      { ...config, RESEND_TIMEOUT_MS: 20 },
      undefined,
      send,
    );
    await expect(mail.send(msg)).rejects.toMatchObject({
      code: 'EMAIL_TIMEOUT',
    });
    expect(send).toHaveBeenCalledTimes(2);
  });
});
