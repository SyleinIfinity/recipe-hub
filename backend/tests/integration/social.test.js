import { notificationWorker } from '../../src/modules/network/notification-worker.js';
const fixtureRecipeIds = [];
const originalHttpsRequest = https.request;
let networkCalls = 0;
import {
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  it,
  expect,
  vi,
} from 'vitest';
import https from 'node:https';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { parseEnv } from '../../src/config/env.js';
import { createDatabase } from '../../src/config/database.js';
import { createLogger } from '../../src/config/logger.js';
import { createIdentity } from '../../src/modules/auth/identity.js';
import { createCatalog } from '../../src/modules/catalog.js';
import { createMedia } from '../../src/modules/media/index.js';
import { createRecipes } from '../../src/modules/recipes/index.js';
import { createApp } from '../../src/app.js';
import { loadSpec } from '../../src/openapi/docs.js';
import {
  schemaValidator,
  resolveRef,
} from '../../../scripts/openapi-contract.js';
const config = parseEnv({
  NODE_ENV: 'test',
  SMTP_ENABLED: 'false',
  MEDIA_PROVIDER: 'fake',
  IMAGE_DELIVERY_POLICY: 'authenticated',
  CLOUDINARY_FOLDER_MODE: 'dynamic',
  DB_NAME: 'recipe-hub-test',
  MONGODB_URI:
    process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27018/recipe-hub-test',
  AUTH_RATE_LIMIT: 1000,
  CSRF_RATE_LIMIT: 1000,
  SOCIAL_RATE_LIMIT: 1000,
});
const db = createDatabase(config),
  logger = createLogger('silent'),
  prefix = `social-${randomUUID()}`,
  ids = [];
const spec = loadSpec(),
  validates = schemaValidator(spec);
let identity,
  catalog,
  media,
  recipes,
  app,
  a,
  b,
  category,
  otherCategory,
  ingredients,
  c,
  admin,
  admin2;
async function login(label) {
  const client = request.agent(app),
    email = `${prefix}-${label}@example.test`,
    password = 'Recipe search test phrase!';
  const csrf = async () =>
    (await client.get('/api/v1/auth/csrf')).body.data.csrfToken;
  let token = await csrf();
  const reg = await client
    .post('/api/v1/auth/register')
    .set('X-CSRF-Token', token)
    .send({ email, password, displayName: label });
  expect(reg.status).toBe(201);
  ids.push(reg.body.data.id);
  token = await csrf();
  expect(
    (
      await client
        .post('/api/v1/auth/login')
        .set('X-CSRF-Token', token)
        .send({ email, password })
    ).status,
  ).toBe(200);
  return {
    client,
    token: await csrf(),
    actor: { user: await identity.models.User.findById(reg.body.data.id) },
  };
}
beforeAll(async () => {
  https.request = () => {
    networkCalls++;
    throw new Error('External network forbidden');
  };
  await db.connect();
  identity = await createIdentity({
    connection: db.connection,
    config,
    logger,
  });
  catalog = await createCatalog(db.connection, identity);
  media = await createMedia({
    connection: db.connection,
    identity,
    config,
    logger,
  });
  recipes = await createRecipes({
    connection: db.connection,
    identity,
    catalog,
    media,
  });
  app = createApp({
    identity,
    catalog,
    media,
    recipes,
    config,
    logger,
    isReady: db.isReady,
  });
  a = await login('Owner');
  b = await login('Reader');
  c = await login('Third');
  admin = await login('Admin');
  admin2 = await login('SecondAdmin');
  for (const who of [admin, admin2]) {
    await identity.models.User.updateOne(
      { _id: who.actor.user._id },
      { role: 'admin' },
    );
    who.actor.user.role = 'admin';
  }
  category = await catalog.models.Category.create({
    name: 'Search category',
    slug: prefix,
  });
  otherCategory = await catalog.models.Category.create({
    name: 'Other category',
    slug: `${prefix}-other`,
  });
  ingredients = await catalog.models.Ingredient.create(
    [0, 1, 2].map((i) => ({ name: `${prefix}-${i}` })),
  );
});
beforeEach(async () => {
  await identity.models.User.updateMany(
    { _id: { $in: ids } },
    { $set: { status: 'active' } },
  );
  for (const who of [admin, admin2])
    await identity.models.User.updateOne(
      { _id: who.actor.user._id },
      { role: 'admin' },
    );
  await catalog.models.Category.updateMany(
    { _id: { $in: [category._id, otherCategory._id] } },
    { $set: { isActive: true } },
  );
});
afterEach(async () => {
  expect(networkCalls).toBe(0);
  vi.restoreAllMocks();
  https.request = () => {
    networkCalls++;
    throw new Error('External network forbidden');
  };
  for (const model of Object.values(recipes.social.models))
    await model.deleteMany(
      {
        $or: [
          { ownerId: { $in: ids } },
          { authorId: { $in: ids } },
          { userId: { $in: ids } },
          { reporterId: { $in: ids } },
          { recipientId: { $in: ids } },
          { followerId: { $in: ids } },
          { recipeId: { $in: fixtureRecipeIds } },
        ],
      },
      { strictQuery: false },
    );
  await identity.models.AuditLog.deleteMany({ actorId: { $in: ids } });
  await recipes.Favorite.deleteMany({ userId: { $in: ids } });
  await recipes.Bookmark.deleteMany({ userId: { $in: ids } });
  await recipes.Recipe.deleteMany({
    $or: [
      { authorId: { $in: ids } },
      { _id: { $in: fixtureRecipeIds.splice(0) } },
    ],
  });
});
afterAll(async () => {
  expect(networkCalls).toBe(0);
  https.request = originalHttpsRequest;
  vi.restoreAllMocks();
  await catalog.models.Category.deleteMany({
    _id: { $in: [category._id, otherCategory._id] },
  });
  await catalog.models.Ingredient.deleteMany({
    _id: { $in: ingredients.map((i) => i._id) },
  });
  await identity.models.Session.deleteMany({ userId: { $in: ids } });
  await identity.models.User.deleteMany({ _id: { $in: ids } });
  await db.close();
});
const content = () => ({
  title: 'Social recipe',
  description: 'Món ăn gia đình Việt Nam',
  categoryId: String(category._id),
  difficulty: 'easy',
  servings: 2,
  prepMinutes: 10,
  cookMinutes: 20,
  ingredients: [{ name: 'Trứng', quantity: 2, order: 1 }],
  steps: [{ order: 1, instruction: 'Nấu kỹ trong nồi' }],
});
async function published(overrides = {}) {
  const row = await recipes.service.create(
    a.actor,
    { ...content(), ...overrides },
    randomUUID(),
  );
  fixtureRecipeIds.push(row._id);
  return recipes.publication.publish(a.actor, row._id, {
    version: row.version,
  });
}
const recipeId = (r) => String(r._id ?? r.recipeId);
const commentId = (r) => String(r._id ?? r.commentId);
const template = (path) =>
  path
    .replace(
      /recommendation-feedback\/[a-f0-9]{24}/g,
      'recommendation-feedback/{recipeId}',
    )
    .replace(/meal-plans\/\d{4}-\d{2}-\d{2}/g, 'meal-plans/{week}')
    .replace(/shopping-lists\/[a-f0-9]{24}/g, 'shopping-lists/{listId}')
    .replace(/items\/[a-f0-9-]{36}/g, 'items/{itemId}')
    .replace(/collections\/[a-f0-9]{24}/g, 'collections/{collectionId}')
    .replace(/users\/[a-f0-9]{24}\/collections/g, 'users/{userId}/collections')
    .replace(/recipes\/[a-f0-9]{24}/g, 'recipes/{recipeId}')
    .replace(/comments\/[a-f0-9]{24}/g, 'comments/{commentId}')
    .replace(/reports\/[a-f0-9]{24}/g, 'reports/{reportId}');
function contract(method, path, res) {
  const op = spec.paths[template(path.split('?')[0])]?.[method];
  if (op) {
    expect(
      op.responses[res.status],
      `${method} ${path} status ${res.status}`,
    ).toBeDefined();
    if (res.status === 204) expect(res.text).toBe('');
    else
      validates(
        resolveRef(spec, op.responses[res.status]).content['application/json']
          .schema,
        res.body,
      );
  }
  return res;
}
async function write(
  who,
  method,
  path,
  body,
  key = randomUUID(),
  token = who.token,
) {
  return contract(
    method,
    path,
    await who.client[method](path)
      .set('X-CSRF-Token', token)
      .set('Idempotency-Key', key)
      .send(body),
  );
}
async function get(path, who) {
  return contract('get', path, await (who?.client ?? request(app)).get(path));
}
const review = (r, body = { rating: 4 }, who = b) =>
  write(who, 'put', `/api/v1/recipes/${recipeId(r)}/my-review`, body);
const reviews = (r, q = {}) =>
  get(`/api/v1/recipes/${recipeId(r)}/reviews?${new URLSearchParams(q)}`);
const newComment = (
  r,
  body = { content: 'Bình luận' },
  who = b,
  key = randomUUID(),
) => write(who, 'post', `/api/v1/recipes/${recipeId(r)}/comments`, body, key);
const comments = (r) => get(`/api/v1/recipes/${recipeId(r)}/comments`);
const report = (r, targetType = 'recipe', who = b) =>
  write(who, 'post', '/api/v1/reports', {
    targetType,
    targetId: targetType === 'recipe' ? recipeId(r) : commentId(r),
    reason: 'spam',
    details: 'Needs review',
  });
const moderate = (
  r,
  status = 'hidden',
  kind = 'recipe',
  who = admin,
  key = randomUUID(),
  version = r.version,
) =>
  write(
    who,
    'patch',
    `/api/v1/admin/${kind === 'recipe' ? 'recipes' : 'comments'}/${kind === 'recipe' ? recipeId(r) : commentId(r)}/moderation`,
    { status, reason: 'Moderation test', version },
    key,
  );
const resolve = (r, body = {}, who = admin, key = randomUUID()) =>
  write(
    who,
    'patch',
    `/api/v1/admin/reports/${r.reportId ?? r._id}/resolve`,
    {
      version: r.version ?? 0,
      resolution: 'resolved',
      action: 'none',
      reason: 'Reviewed',
      ...body,
    },
    key,
  );
const auditRows = () =>
  identity.models.AuditLog.find({ actorId: { $in: ids } }).sort({
    createdAt: 1,
  });
it('REV-01/02/12/14 PUT creates/updates once; live summary and idempotent own delete', async () => {
  const r = await published();
  expect((await reviews(r)).body.summary).toEqual({
    averageRating: null,
    ratingCount: 0,
  });
  expect((await review(r, { rating: 5, content: 'Rất ngon' })).status).toBe(
    201,
  );
  expect((await review(r, { rating: 3 })).status).toBe(200);
  await review(r, { rating: 4 }, c);
  const list = await reviews(r);
  expect(list.status).toBe(200);
  expect(list.body.summary).toEqual({ averageRating: 3.5, ratingCount: 2 });
  expect(
    await recipes.social.models.Review.countDocuments({ recipeId: r._id }),
  ).toBe(2);
  expect(
    (await write(b, 'delete', `/api/v1/recipes/${r._id}/my-review`)).status,
  ).toBe(204);
  expect(
    (await write(b, 'delete', `/api/v1/recipes/${r._id}/my-review`)).status,
  ).toBe(204);
  expect((await reviews(r)).body.summary).toEqual({
    averageRating: 4,
    ratingCount: 1,
  });
  expect((await review(r)).status).toBe(200);
});
it('returns private review states and includes only eligible reviews in every public summary', async () => {
  const r = await published();
  const path = `/api/v1/recipes/${r._id}/my-review`;
  const own = async () => (await get(path, b)).body.data;
  expect((await get(path)).status).toBe(401);
  expect((await get(path + '?userId=' + c.actor.user._id, b)).status).toBe(400);
  const first = await get(path, b);
  expect(first.headers['cache-control']).toContain('no-store');
  expect(first.body.data).toEqual({ state: 'none' });
  await review(r, { rating: 5, content: 'Ngon' });
  expect(await own()).toEqual({ state: 'active', rating: 5, content: 'Ngon' });
  expect((await get(path, c)).body.data).toEqual({ state: 'none' });
  await review(r, { rating: 2 }, c);
  await recipes.favorites.add(b.actor, String(r._id));
  await write(b, 'put', `/api/v1/me/bookmarks/${r._id}`);
  const list = await reviews(r, { limit: 1 });
  expect(list.body.distribution).toEqual({ 1: 0, 2: 1, 3: 0, 4: 0, 5: 1 });
  for (const listing of [
    '/api/v1/recipes?category=' + category._id,
    '/api/v1/users/' + a.actor.user._id + '/recipes',
    '/api/v1/me/favorites',
    '/api/v1/me/bookmarks',
  ]) {
    const row = (await b.client.get(listing).expect(200)).body.data.find(
      (v) => v.recipeId === String(r._id),
    );
    expect(row.ratingSummary).toEqual(list.body.summary);
  }
  const detail = async () =>
    (
      await request(app)
        .get('/api/v1/recipes/' + r.slug)
        .expect(200)
    ).body.data.ratingSummary;
  expect(await detail()).toEqual({ averageRating: 3.5, ratingCount: 2 });
  await write(b, 'delete', path);
  expect(await own()).toEqual({ state: 'deleted' });
  await recipes.social.models.Review.updateOne(
    { recipeId: r._id, userId: b.actor.user._id },
    { $set: { status: 'hidden' } },
  );
  expect(await own()).toEqual({ state: 'restricted' });
  expect(await detail()).toEqual({ averageRating: 2, ratingCount: 1 });
  await identity.models.User.updateOne(
    { _id: c.actor.user._id },
    { $set: { status: 'suspended' } },
  );
  expect(await detail()).toEqual({ averageRating: null, ratingCount: 0 });
  await recipes.publication.unpublish(a.actor, r._id, { version: r.version });
  expect((await get(path, b)).status).toBe(404);
});
it('REV-03/04/15 concurrent PUT unique and concurrent DELETE summary matches DB', async () => {
  const r = await published();
  const results = await Promise.all(
    Array.from({ length: 10 }, () => review(r, { rating: 4 })),
  );
  expect(results.filter((v) => v.status === 201)).toHaveLength(1);
  expect(results.every((v) => [200, 201].includes(v.status))).toBe(true);
  expect(
    await recipes.social.models.Review.countDocuments({ recipeId: r._id }),
  ).toBe(1);
  await Promise.all([
    review(r, { rating: 5 }),
    write(b, 'delete', `/api/v1/recipes/${r._id}/my-review`),
  ]);
  const row = await recipes.social.models.Review.findOne({ recipeId: r._id });
  const summary = (await reviews(r)).body.summary;
  expect(summary).toEqual(
    row && !row.deletedAt
      ? { averageRating: row.rating, ratingCount: 1 }
      : { averageRating: null, ratingCount: 0 },
  );
});
it.each([
  { rating: 0 },
  { rating: 6 },
  { rating: 1.5 },
  { rating: '4' },
  { rating: 3, content: '<script>' },
  { rating: 3, status: 'hidden' },
])('REV-05/06 HTTP invalid %j', async (body) => {
  expect((await review(await published(), body)).status).toBe(422);
});
it('REV-07/13 own author/admin self-review forbidden and cannot delete another user review', async () => {
  const r = await published();
  expect((await review(r, { rating: 4 }, a)).status).toBe(422);
  await review(r);
  expect(
    (await write(c, 'delete', `/api/v1/recipes/${r._id}/my-review`)).status,
  ).toBe(204);
  expect((await reviews(r)).body.summary.ratingCount).toBe(1);
});
it('REV-16 hidden/suspended review authors excluded before count/page/summary', async () => {
  const r = await published();
  await review(r, { rating: 1 });
  await review(r, { rating: 5 }, c);
  await recipes.social.models.Review.updateOne(
    { recipeId: r._id, userId: b.actor.user._id },
    { status: 'hidden' },
  );
  expect((await reviews(r)).body.summary).toEqual({
    averageRating: 5,
    ratingCount: 1,
  });
  expect((await review(r)).status).toBe(409);
  await identity.models.User.updateOne(
    { _id: c.actor.user._id },
    { status: 'suspended' },
  );
  expect((await reviews(r)).body.summary.ratingCount).toBe(0);
});
it('COM-01/02/03/04 root/reply depth and same-recipe policy, version fence', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data;
  expect(root.parentId).toBe(null);
  const reply = await newComment(
    r,
    { content: 'Trả lời', parentId: root.commentId },
    c,
  );
  expect(reply.status).toBe(201);
  expect(
    (
      await newComment(r, {
        content: 'Too deep',
        parentId: reply.body.data.commentId,
      })
    ).status,
  ).toBe(422);
  expect(
    (
      await newComment(await published(), {
        content: 'Cross recipe',
        parentId: root.commentId,
      })
    ).status,
  ).toBe(422);
  const list = await comments(r);
  expect(list.body.data).toHaveLength(2);
  expect(list.body.data[0].version).toBe(1);
});
it('COM-07/08/09/10 owner PATCH CAS, protected fields, soft delete/repeat retains replies', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data;
  await newComment(r, { content: 'Reply', parentId: root.commentId }, c);
  expect(
    (
      await write(c, 'patch', `/api/v1/comments/${root.commentId}`, {
        content: 'Steal',
        version: 1,
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await write(b, 'patch', `/api/v1/comments/${root.commentId}`, {
        content: 'Edit',
        version: 0,
      })
    ).status,
  ).toBe(409);
  const patched = await write(
    b,
    'patch',
    `/api/v1/comments/${root.commentId}`,
    { content: 'Edit', version: 1 },
  );
  expect(patched.status).toBe(200);
  expect(
    (
      await write(b, 'patch', `/api/v1/comments/${root.commentId}`, {
        content: 'Edit',
        version: 2,
        parentId: null,
      })
    ).status,
  ).toBe(422);
  expect(
    (await write(b, 'delete', `/api/v1/comments/${root.commentId}`)).status,
  ).toBe(204);
  expect(
    (await write(b, 'delete', `/api/v1/comments/${root.commentId}`)).status,
  ).toBe(204);
  expect((await comments(r)).body.meta.total).toBe(0);
  expect(
    await recipes.social.models.Comment.countDocuments({ recipeId: r._id }),
  ).toBe(2);
  expect(
    (await newComment(r, { content: 'After delete', parentId: root.commentId }))
      .status,
  ).toBe(422);
});
it('COM-11 simultaneous edits exactly one CAS winner; edit/delete cannot resurrect', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data;
  const results = await Promise.all(
    ['One', 'Two'].map((content) =>
      write(b, 'patch', `/api/v1/comments/${root.commentId}`, {
        content,
        version: 0,
      }),
    ),
  );
  expect(results.map((v) => v.status).sort()).toEqual([200, 409]);
  await Promise.all([
    write(b, 'patch', `/api/v1/comments/${root.commentId}`, {
      content: 'Late',
      version: 1,
    }),
    write(b, 'delete', `/api/v1/comments/${root.commentId}`),
  ]);
  const row = await recipes.social.models.Comment.findById(root.commentId);
  if (!row.deletedAt)
    expect(
      (await write(b, 'delete', `/api/v1/comments/${root.commentId}`)).status,
    ).toBe(204);
  expect((await comments(r)).body.meta.total).toBe(0);
});
it('COM-12 parent delete between eligibility and reply fence rejects and leaves no public reply', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data,
    Model = recipes.social.models.Comment,
    original = Model.findOneAndUpdate.bind(Model);
  vi.spyOn(Model, 'findOneAndUpdate').mockImplementationOnce(
    async (...args) => {
      await Model.updateOne(
        { _id: root.commentId },
        { $set: { deletedAt: new Date() }, $inc: { version: 1 } },
      );
      return original(...args);
    },
  );
  expect(
    (await newComment(r, { content: 'Racing reply', parentId: root.commentId }))
      .status,
  ).toBe(409);
  expect((await comments(r)).body.meta.total).toBe(0);
});
it('COM-02/12 durable reply after finalize failure is recovered by same key without duplicate', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data,
    Model = recipes.social.models.Comment,
    key = randomUUID(),
    original = Model.findOneAndUpdate.bind(Model);
  vi.spyOn(Model, 'findOneAndUpdate').mockImplementation(async (...args) => {
    if (args[0].creationState === 'pending') throw new Error('finalize canary');
    return original(...args);
  });
  const first = await newComment(
    r,
    { content: 'Recover reply', parentId: root.commentId },
    c,
    key,
  );
  expect(first.status).toBe(503);
  expect((await comments(r)).body.meta.total).toBe(1);
  vi.restoreAllMocks();
  const replay = await newComment(
    r,
    { content: 'Recover reply', parentId: root.commentId },
    c,
    key,
  );
  expect(replay.status).toBe(201);
  expect(
    (
      await newComment(
        r,
        { content: 'Recover reply', parentId: root.commentId },
        c,
        key,
      )
    ).body.data.commentId,
  ).toBe(replay.body.data.commentId);
  expect(await Model.countDocuments({ recipeId: r._id })).toBe(2);
  expect(
    (await Model.findById(root.commentId).select('+replyIntent')).replyIntent,
  ).toBe(null);
});
it('COM-13 stable same-time pagination counts only visible rows', async () => {
  const r = await published();
  for (let i = 0; i < 4; i++) await newComment(r, { content: `Text ${i}` });
  await recipes.social.models.Comment.updateMany(
    { recipeId: r._id },
    { createdAt: new Date('2025-01-01') },
  );
  const all = (await comments(r)).body.data;
  const path = `/api/v1/recipes/${r._id}/comments`;
  const first = await contract(
    'get',
    path,
    await request(app).get(path).query({ limit: 2 }),
  );
  const second = await contract(
    'get',
    path,
    await request(app).get(path).query({ page: 2, limit: 2 }),
  );
  expect(
    [...first.body.data, ...second.body.data].map((v) => v.commentId),
  ).toEqual(all.map((v) => v.commentId));
  expect(first.body.meta.total).toBe(4);
});
it.each(['draft', 'hidden', 'deleted', 'suspended'])(
  'REV-08/09 COM-15 MOD-11/12 all interactions/search/favorites blocked for %s',
  async (state) => {
    let r = await published();
    await review(r);
    const root = (await newComment(r)).body.data;
    await recipes.favorites.add(b.actor, String(r._id));
    if (state === 'suspended')
      await identity.models.User.updateOne(
        { _id: a.actor.user._id },
        { status: 'suspended' },
      );
    else if (state === 'hidden') await moderate(r);
    else
      await recipes.Recipe.updateOne(
        { _id: r._id },
        state === 'draft' ? { status: 'draft' } : { deletedAt: new Date() },
      );
    expect(
      (await request(app).get('/api/v1/comments/' + root.commentId)).status,
    ).toBe(404);
    expect((await reviews(r)).status).toBe(404);
    expect((await comments(r)).status).toBe(404);
    expect((await review(r)).status).toBe(404);
    expect((await newComment(r)).status).toBe(404);
    expect((await report(r)).status).toBe(404);
    expect((await recipes.favorites.list(b.actor, {})).meta.total).toBe(0);
    expect(
      (await recipes.publication.list({ category: String(category._id) })).meta
        .total,
    ).toBe(0);
  },
);
it('RPT-01/02/04/05 partial unique pending concurrent protection and comment target', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data;
  const results = await Promise.all(Array.from({ length: 8 }, () => report(r)));
  expect(results.filter((v) => v.status === 201)).toHaveLength(1);
  expect(results.filter((v) => v.status === 409)).toHaveLength(7);
  expect((await report(root, 'comment')).status).toBe(201);
  expect(
    await recipes.social.models.Report.countDocuments({
      reporterId: b.actor.user._id,
    }),
  ).toBe(2);
});
it('RPT-03/06/07/08 REV-10/11 COM-16 session, role, CSRF, invalid ID and strict bodies', async () => {
  const r = await published(),
    guest = request.agent(app),
    token = (await guest.get('/api/v1/auth/csrf')).body.data.csrfToken;
  expect(
    (
      await guest
        .put(`/api/v1/recipes/${r._id}/my-review`)
        .set('X-CSRF-Token', token)
        .send({ rating: 4 })
    ).status,
  ).toBe(401);
  expect((await review(r, { rating: 4 }, b)).status).toBe(201);
  expect(
    (
      await write(
        b,
        'post',
        '/api/v1/reports',
        { targetType: 'recipe', targetId: String(r._id), reason: 'spam' },
        randomUUID(),
        'wrong',
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await write(b, 'post', '/api/v1/reports', {
        targetType: 'media',
        targetId: String(r._id),
        reason: 'spam',
      })
    ).status,
  ).toBe(422);
  expect(
    (
      await write(b, 'post', '/api/v1/reports', {
        targetType: 'recipe',
        targetId: String(r._id),
        reason: 'spam',
        status: 'resolved',
      })
    ).status,
  ).toBe(422);
  expect((await get('/api/v1/recipes/bad/reviews')).status).toBe(400);
  expect((await get('/api/v1/admin/reports', b)).status).toBe(403);
  await identity.models.User.updateOne(
    { _id: b.actor.user._id },
    { status: 'suspended' },
  );
  expect((await review(r)).status).toBe(401);
  expect((await newComment(r)).status).toBe(401);
});
it('RPT-09/10/11/12 MOD-05 rejected decision, concurrent admins, state terminal and new pending report', async () => {
  const r = await published(),
    rep = (await report(r)).body.data;
  const pending = await get('/api/v1/admin/reports', admin);
  expect(pending.body.data).toHaveLength(1);
  expect(pending.body.data[0].target.title).toBe(r.title);
  const decisions = await Promise.all([
    resolve(rep, { resolution: 'rejected' }, admin),
    resolve(rep, { resolution: 'resolved' }, admin2),
  ]);
  expect(decisions.map((v) => v.status).sort()).toEqual([200, 409]);
  const stored = await recipes.social.models.Report.findById(rep.reportId);
  expect(['resolved', 'rejected']).toContain(stored.status);
  expect(stored.reviewedBy).not.toBe(null);
  expect((await resolve(stored)).status).toBe(409);
  expect((await report(r)).status).toBe(201);
  expect(
    (await auditRows()).filter(
      (r) => r.outcome === 'applied' && r.action === 'report_resolution',
    ),
  ).toHaveLength(1);
});
it('MOD-01/02/08/09/10/14/15 Recipe moderation CAS, idempotent audited receipt and restore does not publish draft', async () => {
  let r = await published();
  const key = randomUUID(),
    old = await recipes.Recipe.findById(r._id).lean();
  const hidden = await moderate(r, 'hidden', 'recipe', admin, key);
  expect(hidden.status).toBe(200);
  expect((await moderate(r, 'hidden', 'recipe', admin, key)).body.data).toEqual(
    hidden.body.data,
  );
  expect((await moderate(r)).status).toBe(409);
  r = await recipes.Recipe.findById(r._id);
  expect(r.status).toBe(old.status);
  expect(r.slug).toBe(old.slug);
  expect(r.authorId).toEqual(old.authorId);
  expect(r.steps.toObject()).toEqual(old.steps);
  r = await recipes.publication.unpublish(a.actor, r._id, {
    version: r.version,
  });
  await expect(
    recipes.publication.publish(a.actor, r._id, { version: r.version }),
  ).rejects.toMatchObject({ code: 'RECIPE_STATE_CONFLICT' });
  expect((await moderate(r, 'normal')).status).toBe(200);
  expect((await recipes.Recipe.findById(r._id)).status).toBe('draft');
  expect((await reviews(r)).status).toBe(404);
  const audits = await auditRows();
  expect(audits.filter((v) => v.outcome === 'applied')).toHaveLength(2);
  expect(audits[0].before.status).toBe('normal');
  expect(audits[0].after.status).toBe('hidden');
});
it('MOD-09 concurrent admins exactly one target transition/audit applied', async () => {
  const r = await published();
  const results = await Promise.all([
    moderate(r, 'hidden', 'recipe', admin),
    moderate(r, 'hidden', 'recipe', admin2),
  ]);
  expect(results.map((v) => v.status).sort()).toEqual([200, 409]);
  expect(
    (await auditRows()).filter((v) => v.outcome === 'applied'),
  ).toHaveLength(1);
});
it('COM-05/06/14 MOD-03/04 hide parent suppresses replies; restore cannot undelete', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data;
  const reply = (
    await newComment(r, { content: 'Reply', parentId: root.commentId }, c)
  ).body.data;
  const byId = () => request(app).get('/api/v1/comments/' + reply.commentId);
  expect((await byId()).body.data).toMatchObject({
    content: 'Reply',
    parentId: root.commentId,
    version: reply.version,
  });
  const current = await recipes.social.models.Comment.findById(root.commentId);
  expect((await moderate(current, 'hidden', 'comment')).status).toBe(200);
  expect((await byId()).status).toBe(404);
  expect((await comments(r)).body.meta.total).toBe(0);
  expect(
    (
      await newComment(r, {
        content: 'Hidden parent reply',
        parentId: root.commentId,
      })
    ).status,
  ).toBe(422);
  expect(
    (
      await write(b, 'patch', `/api/v1/comments/${root.commentId}`, {
        version: current.version + 1,
        content: 'Bypass',
      })
    ).status,
  ).toBe(404);
  const hidden = await recipes.social.models.Comment.findById(root.commentId);
  expect((await moderate(hidden, 'visible', 'comment')).status).toBe(200);
  expect((await comments(r)).body.meta.total).toBe(2);
  await write(b, 'delete', `/api/v1/comments/${root.commentId}`);
  expect(
    (
      await moderate(
        await recipes.social.models.Comment.findById(root.commentId),
        'visible',
        'comment',
      )
    ).status,
  ).toBe(404);
});
it('MOD-03/08 admin hide vs owner edit uses same version fence', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data;
  const results = await Promise.all([
    moderate(root, 'hidden', 'comment'),
    write(b, 'patch', `/api/v1/comments/${root.commentId}`, {
      content: 'Edit',
      version: 0,
    }),
  ]);
  expect(results.filter((v) => v.status === 200)).toHaveLength(1);
  const row = await recipes.social.models.Comment.findById(root.commentId);
  expect(row.version).toBe(1);
});
it('MOD-05/06/07 RBAC freshness, spoof input, CSRF, and never-public draft deny', async () => {
  const r = await published();
  expect((await moderate(r, 'hidden', 'recipe', b)).status).toBe(403);
  const path = `/api/v1/admin/recipes/${r._id}/moderation`;
  expect(
    (
      await write(admin, 'patch', path, {
        version: 0,
        status: 'hidden',
        reason: 'x',
        role: 'admin',
      })
    ).status,
  ).toBe(422);
  expect(
    (
      await write(
        admin,
        'patch',
        path,
        { version: r.version, status: 'hidden', reason: 'x' },
        randomUUID(),
        'wrong',
      )
    ).status,
  ).toBe(403);
  await identity.models.User.updateOne(
    { _id: admin.actor.user._id },
    { role: 'user' },
  );
  expect((await moderate(r)).status).toBe(403);
  await identity.models.User.updateOne(
    { _id: admin.actor.user._id },
    { role: 'admin' },
  );
  const draft = await recipes.service.create(a.actor, {}, randomUUID());
  expect((await moderate(draft)).status).toBe(404);
});
it('RPT-10 AUD-01/02/09 resolution hide emits two linked durable audits and no duplicate retry', async () => {
  const r = await published(),
    rep = (await report(r)).body.data,
    key = randomUUID(),
    body = { action: 'hide', targetVersion: r.version };
  const result = await resolve(rep, body, admin, key);
  expect(result.status).toBe(200);
  expect((await resolve(rep, body, admin, key)).body.data).toEqual(
    result.body.data,
  );
  expect((await recipes.Recipe.findById(r._id)).moderationStatus).toBe(
    'hidden',
  );
  expect(
    (await auditRows()).filter((v) => v.outcome === 'applied'),
  ).toHaveLength(2);
  expect((await reviews(r)).status).toBe(404);
  expect(
    (
      await resolve(rep, {
        resolution: 'rejected',
        action: 'hide',
        targetVersion: r.version,
      })
    ).status,
  ).toBe(422);
});
it('RPT-13/14 admin resolution after target deleted/unpublished has no content leak or accidental restore', async () => {
  let r = await published();
  const rep = (await report(r)).body.data;
  r = await recipes.publication.unpublish(a.actor, r._id, {
    version: r.version,
  });
  await recipes.service.update(a.actor, r._id, {
    version: r.version,
    title: 'PRIVATE DRAFT CONTENT',
  });
  const listed = await get('/api/v1/admin/reports', admin);
  expect(JSON.stringify(listed.body)).not.toContain('PRIVATE DRAFT CONTENT');
  expect(listed.body.data[0].target.available).toBe(false);
  await recipes.Recipe.updateOne({ _id: r._id }, { deletedAt: new Date() });
  expect((await resolve(rep)).status).toBe(200);
  expect((await recipes.Recipe.findById(r._id)).deletedAt).not.toBe(null);
});
it('AUD-05 intent persistence failure leaves target unchanged and no fake success', async () => {
  const r = await published();
  vi.spyOn(identity.models.AuditLog, 'create').mockRejectedValueOnce(
    new Error('sensitive-canary'),
  );
  const result = await moderate(r);
  expect(result.status).toBe(503);
  expect(result.text).not.toContain('sensitive-canary');
  expect((await recipes.Recipe.findById(r._id)).moderationStatus).toBe(
    'normal',
  );
  expect(await auditRows()).toHaveLength(0);
});
it('AUD-06/08 target failure preserves intent; bounded reconciliation applies it exactly once', async () => {
  const r = await published();
  vi.spyOn(recipes.Recipe, 'findOneAndUpdate').mockRejectedValueOnce(
    new Error('DB unavailable'),
  );
  expect((await moderate(r)).status).toBe(503);
  expect((await auditRows())[0].outcome).toBe('pending');
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['backend/scripts/social-reconcile.js', '--apply', '--limit=20'],
    {
      env: {
        ...process.env,
        NODE_ENV: 'test',
        SMTP_ENABLED: 'false',
        DB_NAME: 'recipe-hub-test',
        MONGODB_URI: config.MONGODB_URI,
      },
      timeout: 10000,
    },
  );
  expect(JSON.parse(stdout).moderation.applied).toBe(1);
  expect((await recipes.Recipe.findById(r._id)).version).toBe(r.version + 1);
  expect((await recipes.social.moderation.reconcile()).scanned).toBe(0);
});
it('AUD-07/08 target committed but response lost; retry uses durable marker not duplicate side effect', async () => {
  const r = await published(),
    key = randomUUID(),
    original = recipes.Recipe.findOneAndUpdate.bind(recipes.Recipe);
  vi.spyOn(recipes.Recipe, 'findOneAndUpdate').mockImplementationOnce(
    async (...args) => {
      await original(...args);
      throw new Error('lost response');
    },
  );
  expect((await moderate(r, 'hidden', 'recipe', admin, key)).status).toBe(503);
  expect((await moderate(r, 'hidden', 'recipe', admin, key)).status).toBe(200);
  expect((await recipes.Recipe.findById(r._id)).version).toBe(r.version + 1);
  expect(await auditRows()).toHaveLength(1);
});
it('AUD-05/07 audit finalize failure blocks next moderation and repairs without lost committed action', async () => {
  const r = await published(),
    key = randomUUID(),
    Audit = identity.models.AuditLog,
    original = Audit.updateOne.bind(Audit);
  vi.spyOn(Audit, 'updateOne').mockImplementationOnce(async (...args) => {
    if (args[1].$set.outcome === 'applied')
      throw new Error('audit finalization unavailable');
    return original(...args);
  });
  expect((await moderate(r, 'hidden', 'recipe', admin, key)).status).toBe(503);
  const row = await recipes.Recipe.findById(r._id);
  expect(row.moderationStatus).toBe('hidden');
  expect((await moderate(row, 'normal')).status).toBe(409);
  expect((await moderate(r, 'hidden', 'recipe', admin, key)).status).toBe(200);
  expect((await auditRows())[0].outcome).toBe('applied');
  expect(
    (await recipes.Recipe.findById(r._id).select('+moderationIntent'))
      .moderationIntent,
  ).toBe(null);
});
it('AUD-07 applied audit with uncleared target marker is reconciled after cleanup failure', async () => {
  const r = await published(),
    original = recipes.Recipe.updateOne.bind(recipes.Recipe);
  vi.spyOn(recipes.Recipe, 'updateOne').mockImplementationOnce(
    async (...args) => {
      if (args[0].moderationIntent) throw new Error('cleanup unavailable');
      return original(...args);
    },
  );
  expect((await moderate(r)).status).toBe(503);
  expect((await auditRows())[0].outcome).toBe('applied');
  expect((await recipes.social.moderation.reconcile()).applied).toBe(1);
  expect(
    (await recipes.Recipe.findById(r._id).select('+moderationIntent'))
      .moderationIntent,
  ).toBe(null);
});
it('AUD-07/09 report target committed before report failure; recovery retains decision and dedupes both audits', async () => {
  const r = await published(),
    rep = (await report(r)).body.data,
    Report = recipes.social.models.Report,
    original = Report.findOneAndUpdate.bind(Report);
  vi.spyOn(Report, 'findOneAndUpdate').mockImplementation(async (...args) => {
    if (args[1].$set?.status) throw new Error('report finalize unavailable');
    return original(...args);
  });
  expect(
    (await resolve(rep, { action: 'hide', targetVersion: r.version })).status,
  ).toBe(503);
  expect((await recipes.Recipe.findById(r._id)).moderationStatus).toBe(
    'hidden',
  );
  expect((await resolve(rep, {}, admin2)).status).toBe(409);
  vi.restoreAllMocks();
  const result = await recipes.social.moderation.reconcile();
  expect(result.uncertain).toBe(0);
  expect((await Report.findById(rep.reportId)).status).toBe('resolved');
  expect(
    (await auditRows()).filter((v) => v.outcome === 'applied'),
  ).toHaveLength(2);
  expect((await recipes.Recipe.findById(r._id)).version).toBe(r.version + 1);
});
it('AUD-07 report final commit response lost can be repaired without a second resolution', async () => {
  const r = await published(),
    rep = (await report(r)).body.data,
    Report = recipes.social.models.Report,
    original = Report.findOneAndUpdate.bind(Report),
    key = randomUUID();
  vi.spyOn(Report, 'findOneAndUpdate').mockImplementation(async (...args) => {
    const value = await original(...args);
    if (args[1].$set?.status) throw new Error('lost resolution response');
    return value;
  });
  expect((await resolve(rep, {}, admin, key)).status).toBe(503);
  vi.restoreAllMocks();
  expect((await resolve(rep, {}, admin, key)).status).toBe(200);
  expect(
    (await auditRows()).filter((v) => v.outcome === 'applied'),
  ).toHaveLength(1);
});
it('AUD-06 report target CAS conflict fences report claim; no false applied decision', async () => {
  const r = await published(),
    rep = (await report(r)).body.data,
    original = recipes.Recipe.findOneAndUpdate.bind(recipes.Recipe);
  vi.spyOn(recipes.Recipe, 'findOneAndUpdate').mockImplementationOnce(
    async (...args) => {
      await recipes.Recipe.updateOne({ _id: r._id }, { $inc: { version: 1 } });
      return original(...args);
    },
  );
  expect(
    (await resolve(rep, { action: 'hide', targetVersion: r.version })).status,
  ).toBe(409);
  const stored = await recipes.social.models.Report.findById(
    rep.reportId,
  ).select('+decisionIntent');
  expect(stored.status).toBe('pending');
  expect(stored.version).toBe(1);
  expect(stored.decisionIntent).toBe(null);
  expect((await recipes.Recipe.findById(r._id)).moderationStatus).toBe(
    'normal',
  );
  expect(
    (await auditRows()).filter((v) => v.outcome === 'applied'),
  ).toHaveLength(0);
  expect((await resolve(stored)).status).toBe(200);
});
it('AUD-05/08 child audit creation failure retains report claim and replay finishes both steps', async () => {
  const r = await published(),
    rep = (await report(r)).body.data,
    Audit = identity.models.AuditLog,
    original = Audit.create.bind(Audit),
    key = randomUUID();
  vi.spyOn(Audit, 'create').mockImplementation(async (...args) => {
    if (args[0].action === 'recipe_moderation')
      throw new Error('child audit unavailable');
    return original(...args);
  });
  expect(
    (
      await resolve(
        rep,
        { action: 'hide', targetVersion: r.version },
        admin,
        key,
      )
    ).status,
  ).toBe(503);
  expect((await recipes.Recipe.findById(r._id)).moderationStatus).toBe(
    'normal',
  );
  vi.restoreAllMocks();
  expect(
    (
      await resolve(
        rep,
        { action: 'hide', targetVersion: r.version },
        admin,
        key,
      )
    ).status,
  ).toBe(200);
  expect(
    (await auditRows()).filter((v) => v.outcome === 'applied'),
  ).toHaveLength(2);
});
it('AUD-04/09 operation key cannot be reused for different target/state/body', async () => {
  const r = await published(),
    key = randomUUID();
  await moderate(r, 'hidden', 'recipe', admin, key);
  expect((await moderate(r, 'normal', 'recipe', admin, key)).status).toBe(409);
  expect(
    (await moderate(await published(), 'hidden', 'recipe', admin, key)).status,
  ).toBe(409);
  expect(await auditRows()).toHaveLength(1);
});
it('COM-12 reply parent commit response loss and cleanup error recover through bounded command service', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data,
    Model = recipes.social.models.Comment,
    original = Model.findOneAndUpdate.bind(Model),
    key = randomUUID();
  vi.spyOn(Model, 'findOneAndUpdate').mockImplementationOnce(
    async (...args) => {
      await original(...args);
      throw new Error('parent response lost');
    },
  );
  expect(
    (
      await newComment(
        r,
        { content: 'Pending reply', parentId: root.commentId },
        c,
        key,
      )
    ).status,
  ).toBe(503);
  expect((await recipes.social.comments.reconcile()).completed).toBe(1);
  expect((await comments(r)).body.meta.total).toBe(2);
  const replay = await newComment(
    r,
    { content: 'Pending reply', parentId: root.commentId },
    c,
    key,
  );
  expect(replay.status).toBe(201);
});
it('COM-02/16 comment root lost create response, idempotent retry and hidden replay fail-closed', async () => {
  const r = await published(),
    Model = recipes.social.models.Comment,
    original = Model.create.bind(Model),
    key = randomUUID();
  vi.spyOn(Model, 'create').mockImplementationOnce(async (...args) => {
    await original(...args);
    throw new Error('lost root response');
  });
  expect(
    (await newComment(r, { content: 'Root recovery' }, b, key)).status,
  ).toBe(503);
  const result = await newComment(r, { content: 'Root recovery' }, b, key);
  expect(result.status).toBe(201);
  expect(await Model.countDocuments({ recipeId: r._id })).toBe(1);
  await moderate(result.body.data, 'hidden', 'comment');
  expect(
    (await newComment(r, { content: 'Root recovery' }, b, key)).status,
  ).toBe(404);
});
it('MOD-13 actual Recipe moderation revokes existing secure media gateway grant without storage mutation', async () => {
  const r = await published();
  const { createRecipeMedia } =
    await import('../../src/modules/recipes/recipe-media.service.js');
  const { randomBytes } = await import('node:crypto');
  const assetId = new mongoose.Types.ObjectId();
  // Registry fixture only: no upload/provider invocation or public URL.
  const asset = {
    _id: assetId,
    ownerId: r.authorId,
    status: 'attached',
    purpose: 'recipe_cover',
    uploadOutcome: 'confirmed',
    cloudinary: { deliveryType: 'authenticated' },
    attachedTo: { resourceId: r._id, kind: 'recipe_cover' },
  };
  await recipes.Recipe.updateOne(
    { _id: r._id },
    { coverImageAssetId: assetId },
  );
  const gateway = createRecipeMedia({
    Recipe: recipes.Recipe,
    User: identity.models.User,
    MediaAsset: { findOne: async () => asset },
    publication: recipes.publication,
    transport: {
      read: async () => ({ buffer: randomBytes(1), contentType: 'image/png' }),
    },
  });
  expect(
    await gateway.authorize(undefined, String(r._id), String(assetId)),
  ).toBeDefined();
  await moderate(r);
  await expect(
    gateway.authorize(undefined, String(r._id), String(assetId)),
  ).rejects.toMatchObject({ status: 404 });
});
it('QA-02 audit payload minimal, admin context bounded and public DTO no private metadata', async () => {
  const r = await published();
  await review(r);
  const root = (await newComment(r)).body.data;
  await report(root, 'comment');
  await moderate(root, 'hidden', 'comment');
  const audits = JSON.stringify(await auditRows());
  expect(audits).not.toMatch(
    /passwordHash|tokenHash|csrfToken|cloudinary|creationKey|Bình luận/,
  );
  const backlog = await get('/api/v1/admin/reports', admin);
  expect(backlog.body.data[0].target.content).toBe('Bình luận');
  expect((await report(root, 'comment', c)).status).toBe(404);
  expect((await comments(r)).body.meta.total).toBe(0);
});
it('REV-16 COM-13 RPT-09 database indexes and explain plans on representative local fixtures', async () => {
  const r = await published(),
    { Review, Comment, Report } = recipes.social.models;
  await Review.insertMany(
    Array.from({ length: 100 }, () => ({
      userId: new mongoose.Types.ObjectId(),
      recipeId: r._id,
      rating: 4,
      status: 'visible',
    })),
  );
  await Comment.insertMany(
    Array.from({ length: 100 }, () => ({
      authorId: b.actor.user._id,
      recipeId: r._id,
      content: 'Indexed comment',
    })),
  );
  const plans = [];
  for (const [Model, filter, index] of [
    [
      Review,
      { recipeId: r._id, status: 'visible' },
      'recipeId_1_status_1_createdAt_-1__id_-1',
    ],
    [
      Comment,
      {
        recipeId: r._id,
        status: 'visible',
        deletedAt: null,
        creationState: 'complete',
      },
      'recipeId_1_status_1_deletedAt_1_creationState_1_createdAt_1__id_1',
    ],
    [Report, { status: 'pending' }, 'status_1_createdAt_-1__id_-1'],
  ]) {
    const plan = await Model.find(filter)
      .sort({
        createdAt: Model === Comment ? 1 : -1,
        _id: Model === Comment ? 1 : -1,
      })
      .limit(20)
      .maxTimeMS(3000)
      .explain('executionStats');
    expect(JSON.stringify(plan.queryPlanner.winningPlan)).toContain(index);
    plans.push({
      collection: Model.collection.name,
      index,
      docs: plan.executionStats.totalDocsExamined,
      keys: plan.executionStats.totalKeysExamined,
      millis: plan.executionStats.executionTimeMillis,
    });
  }
  const indexes = await Report.collection.indexes();
  expect(indexes.find((i) => i.unique).partialFilterExpression).toEqual({
    status: 'pending',
  });
  const AuditIndexes = await identity.models.AuditLog.collection.indexes();
  expect(AuditIndexes.find((i) => i.name === 'operationKey_1').unique).toBe(
    true,
  );
  console.log('BE13_EXPLAIN', JSON.stringify(plans));
  // Exact IDs created by this performance case, including synthetic review users.
  await Review.deleteMany({ recipeId: r._id });
});
it('COM-12 deterministic parent hide after eligibility rejects reply fence; replay key cannot bypass', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data,
    Model = recipes.social.models.Comment,
    original = Model.findOneAndUpdate.bind(Model);
  vi.spyOn(Model, 'findOneAndUpdate').mockImplementationOnce(
    async (...args) => {
      await moderate(root, 'hidden', 'comment');
      return original(...args);
    },
  );
  expect(
    (
      await newComment(
        r,
        { content: 'Racing hidden parent', parentId: root.commentId },
        c,
      )
    ).status,
  ).toBe(409);
  expect((await comments(r)).body.meta.total).toBe(0);
});
it('COM-15 deterministic unpublish during comment create keeps interaction inaccessible and returns no private content', async () => {
  let r = await published();
  const Model = recipes.social.models.Comment,
    original = Model.create.bind(Model),
    key = randomUUID();
  vi.spyOn(Model, 'create').mockImplementationOnce(async (...args) => {
    r = await recipes.publication.unpublish(a.actor, r._id, {
      version: r.version,
    });
    return original(...args);
  });
  const res = await newComment(r, { content: 'Before unpublish' }, b, key);
  expect(res.status).toBe(404);
  expect(res.text).not.toContain('Before unpublish');
  expect((await comments(r)).status).toBe(404);
  expect(
    (await newComment(r, { content: 'Before unpublish' }, b, key)).status,
  ).toBe(404);
});
it('MOD-04 owner deletion before Admin restore CAS keeps deleted content hidden', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data;
  await moderate(root, 'hidden', 'comment');
  const hidden = await recipes.social.models.Comment.findById(root.commentId),
    Model = recipes.social.models.Comment,
    original = Model.findOneAndUpdate.bind(Model);
  vi.spyOn(Model, 'findOneAndUpdate').mockImplementationOnce(
    async (...args) => {
      await write(b, 'delete', `/api/v1/comments/${root.commentId}`);
      return original(...args);
    },
  );
  expect((await moderate(hidden, 'visible', 'comment')).status).toBe(409);
  expect((await Model.findById(root.commentId)).deletedAt).not.toBe(null);
  expect((await comments(r)).body.meta.total).toBe(0);
});
it('AUD-07 completed reply with uncleared marker is repaired without adding another reply', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data,
    Model = recipes.social.models.Comment,
    original = Model.updateOne.bind(Model);
  vi.spyOn(Model, 'updateOne').mockImplementationOnce(async (...args) => {
    if (args[0].replyIntent) throw new Error('reply marker cleanup');
    return original(...args);
  });
  expect(
    (
      await newComment(
        r,
        { content: 'Durable reply', parentId: root.commentId },
        c,
      )
    ).status,
  ).toBe(503);
  expect((await recipes.social.comments.reconcile()).completed).toBe(1);
  expect(await Model.countDocuments({ recipeId: r._id })).toBe(2);
  expect(
    (await Model.findById(root.commentId).select('+replyIntent')).replyIntent,
  ).toBe(null);
});
it('REV-16 public review paging tie-breaker and strict query; suspended count remains correct', async () => {
  const r = await published();
  for (const who of [b, c, admin]) await review(r, { rating: 4 }, who);
  await recipes.social.models.Review.updateMany(
    { recipeId: r._id },
    { createdAt: new Date('2025-01-01') },
  );
  const path = `/api/v1/recipes/${r._id}/reviews`,
    all = await request(app).get(path).query({ sort: 'createdAt' });
  const pages = [];
  for (let page = 1; page <= 3; page++) {
    const res = await request(app)
      .get(path)
      .query({ page, limit: 1, sort: 'createdAt' });
    expect(res.body.meta.total).toBe(3);
    pages.push(res.body.data[0].reviewId);
  }
  expect(pages).toEqual(all.body.data.map((v) => v.reviewId));
  expect(
    (await request(app).get(path).query({ page: 4, limit: 1 })).body.data,
  ).toEqual([]);
  expect((await request(app).get(path).query({ sort: 'rating' })).status).toBe(
    400,
  );
});
it('RPT-10 comment report hide action uses Comment CAS and linked audit', async () => {
  const r = await published(),
    root = (await newComment(r)).body.data,
    rep = (await report(root, 'comment', c)).body.data;
  expect(
    (await resolve(rep, { action: 'hide', targetVersion: root.version }))
      .status,
  ).toBe(200);
  expect((await comments(r)).body.meta.total).toBe(0);
  expect((await auditRows()).map((a) => a.action).sort()).toEqual([
    'comment_moderation',
    'report_resolution',
  ]);
});
it('QA-07 mutation rate limit is independent of auth/health and retains CSRF', async () => {
  const { socialRoutes } =
    await import('../../src/modules/social/social.routes.js');
  const { createSocialController } =
    await import('../../src/modules/social/social.controller.js');
  const { authenticate } = await import('../../src/middleware/authenticate.js');
  const r = await published(),
    social = {
      ...recipes.social,
      router: socialRoutes(
        createSocialController(recipes.social),
        authenticate(identity.sessions, identity.security.sessionCookie),
        { ...identity.security, socialRateLimit: 1 },
      ),
    };
  const server = createApp({
      identity,
      catalog,
      media,
      recipes: { ...recipes, social },
      config,
      logger,
      isReady: db.isReady,
    }),
    client = request(server);
  const cookies = await b.client.get('/api/v1/auth/csrf');
  b.token = cookies.body.data.csrfToken;
  // Use the real authenticated agent against another application sharing the identity service.
  const session = await identity.sessions.create(
    await identity.models.User.findById(b.actor.user._id).select(
      '+authVersion',
    ),
  );
  const cookie = `${identity.security.sessionCookie}=${session.token}`;
  const agent = request.agent(server);
  await agent.get('/api/v1/auth/csrf').set('Cookie', cookie);
  const token = (await agent.get('/api/v1/auth/csrf').set('Cookie', cookie))
    .body.data.csrfToken;
  expect(
    (
      await agent
        .put(`/api/v1/recipes/${r._id}/my-review`)
        .set('Cookie', cookie)
        .set('X-CSRF-Token', token)
        .send({ rating: 4 })
    ).status,
  ).toBe(201);
  expect(
    (
      await agent
        .put(`/api/v1/recipes/${r._id}/my-review`)
        .set('Cookie', cookie)
        .set('X-CSRF-Token', token)
        .send({ rating: 4 })
    ).status,
  ).toBe(429);
  expect((await client.get('/health/live')).status).toBe(200);
  expect(cookies.status).toBe(200);
});
it('AUD-05 intent creation committed but acknowledgement lost is recovered by same key', async () => {
  const r = await published(),
    key = randomUUID(),
    Audit = identity.models.AuditLog,
    original = Audit.create.bind(Audit);
  vi.spyOn(Audit, 'create').mockImplementationOnce(async (...args) => {
    await original(...args);
    throw new Error('lost audit acknowledgement');
  });
  expect((await moderate(r, 'hidden', 'recipe', admin, key)).status).toBe(503);
  expect((await recipes.Recipe.findById(r._id)).moderationStatus).toBe(
    'normal',
  );
  expect((await moderate(r, 'hidden', 'recipe', admin, key)).status).toBe(200);
  expect(await auditRows()).toHaveLength(1);
});
it('replays a lost report receipt after resolution without accepting a second report', async () => {
  const r = await published(),
    key = randomUUID();
  const path = '/api/v1/reports',
    payload = { targetType: 'recipe', targetId: String(r._id), reason: 'spam' };
  const first = await write(b, 'post', path, payload, key);
  expect(first.status).toBe(201);
  const id = first.body.data.reportId;
  expect(
    (
      await write(admin, 'patch', '/api/v1/admin/reports/' + id + '/resolve', {
        version: 0,
        action: 'none',
        resolution: 'rejected',
        reason: 'Reviewed',
      })
    ).status,
  ).toBe(200);
  const retried = await write(b, 'post', path, payload, key);
  expect(retried.body.data).toMatchObject({ reportId: id, status: 'rejected' });
  expect(
    (await write(b, 'post', path, { ...payload, reason: 'other' }, key)).body
      .error.code,
  ).toBe('IDEMPOTENCY_CONFLICT');
  expect(
    await recipes.social.models.Report.countDocuments({ targetId: r._id }),
  ).toBe(1);
  expect((await write(c, 'post', path, payload, key)).status).toBe(201);
});
it('limits recipe owner feedback to approved public reasons', async () => {
  const r = await published();
  const ownerPath = '/api/v1/me/recipes/' + r._id,
    path = '/api/v1/admin/recipes/' + r._id + '/moderation';
  await write(admin, 'patch', path, {
    version: r.version,
    status: 'hidden',
    reason: 'Reporter private note',
  });
  const hidden = (await a.client.get(ownerPath).expect(200)).body.data;
  expect(hidden.ownerModerationFeedback).toBe(
    'Công thức đang bị ẩn theo quyết định kiểm duyệt.',
  );
  expect(JSON.stringify(hidden)).not.toContain('Reporter private note');
  const restored = await write(admin, 'patch', path, {
    version: hidden.version,
    status: 'normal',
    reason: 'Restored',
  });
  await write(admin, 'patch', path, {
    version: restored.body.data.version,
    status: 'hidden',
    reason: 'Nội dung vi phạm bản quyền.',
  });
  expect(
    (await a.client.get(ownerPath).expect(200)).body.data
      .ownerModerationFeedback,
  ).toBe('Nội dung vi phạm bản quyền.');
});
it('RPT-11 explicit rejection records reviewer/audit and never hides or edits target', async () => {
  const r = await published(),
    rep = (await report(r)).body.data,
    before = await recipes.Recipe.findById(r._id).lean();
  expect((await resolve(rep, { resolution: 'rejected' })).status).toBe(200);
  const stored = await recipes.social.models.Report.findById(rep.reportId);
  expect(stored.status).toBe('rejected');
  expect(String(stored.reviewedBy)).toBe(String(admin.actor.user._id));
  expect(await recipes.Recipe.findById(r._id).lean()).toEqual(before);
  expect((await auditRows())[0].after.status).toBe('rejected');
});
it('REV-12 moderation survives review deletion; hidden review cannot be recreated as visible', async () => {
  const r = await published(),
    created = await review(r),
    id = created.body.data.reviewId,
    Model = recipes.social.models.Review;
  await Model.updateOne({ _id: id }, { status: 'hidden' });
  expect(
    (await write(b, 'delete', `/api/v1/recipes/${r._id}/my-review`)).status,
  ).toBe(204);
  expect((await review(r, { rating: 5 })).status).toBe(409);
  const row = await Model.findById(id);
  expect(row.status).toBe('hidden');
  expect(row.deletedAt).toBeInstanceOf(Date);
  expect((await reviews(r)).body.summary.ratingCount).toBe(0);
});

it('paginates roots and each reply thread independently while preserving the flat listing', async () => {
  const r = await published();
  const anotherRecipe = await published();
  const first = (await newComment(r)).body.data;
  const replyIds = [];
  for (const content of ['Một', 'Hai', 'Ba']) {
    const reply = await newComment(
      r,
      { content, parentId: first.commentId },
      c,
    );
    expect(reply.status).toBe(201);
    replyIds.push(reply.body.data.commentId);
  }
  const second = (await newComment(r, { content: 'Thử lần hai' }, a)).body.data;
  const threads = (recipe, query) =>
    get(`/api/v1/recipes/${recipe._id}/comments?${new URLSearchParams(query)}`);
  const roots = await threads(r, { scope: 'roots', limit: 1 });
  expect(roots.body.meta.total).toBe(2);
  expect(roots.body.data).toMatchObject([
    {
      commentId: first.commentId,
      replyCount: 3,
      author: { id: String(b.actor.user._id), avatarUrl: null },
    },
  ]);
  expect(
    (await threads(r, { scope: 'roots', limit: 1, page: 2 })).body.data,
  ).toMatchObject([{ commentId: second.commentId, replyCount: 0 }]);
  const replies = await threads(r, {
    scope: 'replies',
    parentId: first.commentId,
    limit: 1,
    page: 2,
  });
  expect(replies.body.meta.total).toBe(3);
  expect(replies.body.data).toMatchObject([
    { commentId: replyIds[1], parentId: first.commentId },
  ]);
  expect(replies.body.data[0]).not.toHaveProperty('replyCount');
  expect((await comments(r)).body.meta.total).toBe(5);
  for (const [recipe, parentId] of [
    [anotherRecipe, first.commentId],
    [r, replyIds[0]],
    [r, new mongoose.Types.ObjectId().toString()],
  ]) {
    const page = await threads(recipe, { scope: 'replies', parentId });
    expect(page.status).toBe(200);
    expect(page.body.meta.total).toBe(0);
  }
  for (const query of [
    { scope: 'replies' },
    { scope: 'roots', parentId: first.commentId },
    { scope: 'all', parentId: first.commentId },
    { scope: 'replies', parentId: 'bad' },
    { scope: 'everything' },
  ]) {
    expect((await threads(r, query)).status).toBe(400);
  }
});

it('computes public interaction counts from active members and visible roots and replies on every card', async () => {
  const r = await published();
  const detailPath = `/api/v1/recipes/${r.slug}`;
  const detail = async () =>
    (await request(app).get(detailPath).expect(200)).body.data
      .interactionSummary;
  expect(await detail()).toEqual({ favoriteCount: 0, commentCount: 0 });
  for (const who of [b, c])
    await recipes.favorites.add(who.actor, String(r._id));
  const first = (await newComment(r)).body.data;
  const reply = (
    await newComment(r, { content: 'Thêm gừng', parentId: first.commentId }, c)
  ).body.data;
  await newComment(r, { content: 'Cảm ơn' }, a);
  const counts = { favoriteCount: 2, commentCount: 3 };
  expect(await detail()).toEqual(counts);
  for (const response of [
    await request(app)
      .get('/api/v1/recipes')
      .query({ category: String(category._id) }),
    await b.client.get('/api/v1/me/favorites'),
    await request(app).get(`/api/v1/users/${a.actor.user._id}/recipes`),
  ]) {
    expect(response.status).toBe(200);
    expect(
      response.body.data.find((row) => row.recipeId === String(r._id))
        .interactionSummary,
    ).toEqual(counts);
  }
  const Comment = recipes.social.models.Comment;
  const readThread = () =>
    get(
      `/api/v1/recipes/${r._id}/comments?scope=replies&parentId=${first.commentId}`,
    );
  for (const fields of [
    { status: 'hidden' },
    { deletedAt: new Date() },
    { creationState: 'pending' },
  ]) {
    await Comment.updateOne({ _id: first.commentId }, { $set: fields });
    expect(await detail()).toEqual({ favoriteCount: 2, commentCount: 1 });
    expect((await readThread()).body.data).toEqual([]);
    await Comment.updateOne(
      { _id: first.commentId },
      {
        $set: { status: 'visible', deletedAt: null, creationState: 'complete' },
      },
    );
  }
  await identity.models.User.updateOne(
    { _id: b.actor.user._id },
    { $set: { status: 'suspended' } },
  );
  expect(await detail()).toEqual({ favoriteCount: 1, commentCount: 1 });
  expect((await readThread()).body.data).toEqual([]);
  await identity.models.User.updateOne(
    { _id: b.actor.user._id },
    { $set: { status: 'active' } },
  );
  await Comment.updateOne(
    { _id: reply.commentId },
    { $set: { deletedAt: new Date() } },
  );
  expect(await detail()).toEqual({ favoriteCount: 2, commentCount: 2 });
  const roots = await get(`/api/v1/recipes/${r._id}/comments?scope=roots`);
  expect(
    roots.body.data.find((x) => x.commentId === first.commentId).replyCount,
  ).toBe(0);
  await recipes.publication.unpublish(a.actor, r._id, { version: r.version });
  expect((await request(app).get(detailPath)).status).toBe(404);
  expect((await readThread()).status).toBe(404);
  expect((await b.client.get('/api/v1/me/favorites')).body.data).toEqual([]);
});

it('returns a timeout error for a failed summary aggregate', async () => {
  const r = await published();
  const option = vi
    .fn()
    .mockRejectedValue(Object.assign(new Error('timeout'), { code: 50 }));
  vi.spyOn(recipes.Recipe, 'aggregate').mockReturnValue({ option });
  const response = await request(app).get(`/api/v1/recipes/${r.slug}`);
  expect(response.status).toBe(503);
  expect(response.body.error.code).toBe('QUERY_TIMEOUT');
  expect(response.body).not.toHaveProperty('data');
});

it('admin recipe list omits never-public drafts and prevents title/count disclosure after unpublish', async () => {
  const recipe = await published(),
    id = recipeId(recipe);
  const privateTitle = 'Chưa công bố ' + randomUUID();
  const draft = await recipes.service.create(
    a.actor,
    { ...content(), title: privateTitle },
    randomUUID(),
  );
  fixtureRecipeIds.push(draft._id);
  const endpoint = '/api/v1/admin/recipes';
  await request(app).get(endpoint).expect(401);
  await b.client.get(endpoint).expect(403);
  const list = (params) => admin.client.get(endpoint).query(params).expect(200);
  const initial = await list({ q: 'Social recipe' });
  const row = initial.body.data.find((item) => item.recipeId === id);
  expect(row.title).toBe('Social recipe');
  expect(Object.keys(row).sort()).toEqual(
    [
      'recipeId',
      'authorId',
      'title',
      'publishedAt',
      'status',
      'moderationStatus',
      'version',
      'processing',
    ].sort(),
  );
  await recipes.Recipe.updateOne(
    { _id: id },
    { $set: { status: 'draft', title: privateTitle } },
  );
  expect((await list({ q: privateTitle })).body.meta.total).toBe(0);
  const metadata = await list({ status: 'draft' });
  expect(metadata.body.data).toContainEqual(
    expect.objectContaining({ recipeId: id, title: null }),
  );
  expect(
    metadata.body.data.some((item) => item.recipeId === String(draft._id)),
  ).toBe(false);
  expect(JSON.stringify(metadata.body)).not.toContain(privateTitle);
  await admin.client.get(endpoint).query({ status: 'arbitrary' }).expect(400);
});

it('dashboard counts public interactions and overlapping administrative states from the same fixtures', async () => {
  const endpoint = '/api/v1/admin/dashboard/summary';
  await request(app).get(endpoint).expect(401);
  await b.client.get(endpoint).expect(403);
  const snapshot = async () =>
    (await admin.client.get(endpoint).expect(200)).body.data;
  const original = await snapshot(),
    recipe = await published();
  expect((await review(recipe)).status).toBe(201);
  const comment = await newComment(recipe);
  expect(comment.status).toBe(201);
  expect(
    (
      await newComment(
        recipe,
        { content: 'Trả lời', parentId: comment.body.data.commentId },
        c,
      )
    ).status,
  ).toBe(201);
  expect((await report(recipe)).status).toBe(201);
  const live = await snapshot();
  expect(live.users.active).toBe(original.users.active);
  expect(live.recipes.public).toBe(original.recipes.public + 1);
  expect(live.recipes.published).toBe(original.recipes.published + 1);
  expect(live.community.visibleComments).toBe(
    original.community.visibleComments + 2,
  );
  expect(live.community.visibleReviews).toBe(
    original.community.visibleReviews + 1,
  );
  expect(live.reports.pending).toBe(original.reports.pending + 1);
  expect(
    live.topCategories.find((row) => row.categoryId === String(category._id))
      .count,
  ).toBeGreaterThan(0);
  await moderate(recipe);
  const hidden = await snapshot();
  expect(hidden.recipes.hidden).toBe(original.recipes.hidden + 1);
  expect(hidden.recipes.public).toBe(original.recipes.public);
  expect(hidden.recipes.published).toBe(live.recipes.published);
  expect(hidden.community.visibleReviews).toBe(
    original.community.visibleReviews,
  );
  expect(hidden.community.visibleComments).toBe(
    original.community.visibleComments,
  );
  expect(hidden.audit.recentDecisions).toBe(original.audit.recentDecisions + 1);
});

it('dashboard groups first publication by local Monday and uses an exclusive cutoff', async () => {
  const first = await published(),
    second = await published();
  await recipes.Recipe.updateOne(
    { _id: recipeId(first) },
    {
      $set: { publishedAt: new Date('2020-03-09T04:00:00Z'), status: 'draft' },
    },
  );
  await recipes.Recipe.updateOne(
    { _id: recipeId(second) },
    { $set: { publishedAt: new Date('2020-03-10T00:00:00Z') } },
  );
  const endpoint = '/api/v1/admin/dashboard/activity';
  const query = {
    from: '2020-03-09T04:00:00Z',
    to: '2020-03-10T00:00:00Z',
    timezone: 'America/New_York',
    granularity: 'week',
  };
  const response = await admin.client.get(endpoint).query(query).expect(200);
  expect(response.body.data.buckets).toContainEqual(
    expect.objectContaining({
      start: '2020-03-09T04:00:00.000Z',
      publications: 1,
    }),
  );
  await admin.client
    .get(endpoint)
    .query({ ...query, from: query.to })
    .expect(400);
  await admin.client
    .get(endpoint)
    .query({ ...query, to: '2022-04-01T00:00:00Z' })
    .expect(400);
  await admin.client
    .get(endpoint)
    .query({ ...query, timezone: 'Mars/Olympus' })
    .expect(400);
  await b.client.get(endpoint).query(query).expect(403);
});
it('moderates legacy reviews with version fencing, replay and a permanent admin tombstone', async () => {
  const recipe = await published(),
    id = recipeId(recipe),
    { Review } = recipes.social.models;
  const written = await review(recipe);
  const reviewId = written.body.data.reviewId;
  await Review.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(reviewId) },
    { $unset: { version: 1, adminDeletedAt: 1, moderationIntent: 1 } },
  );
  const endpoint = '/api/v1/admin/reviews/' + reviewId + '/moderation';
  const decide = (status, version, key = randomUUID(), who = admin) =>
    write(
      who,
      'patch',
      endpoint,
      { status, version, reason: 'Kiểm tra nội dung' },
      key,
    );
  const listing = async (status) =>
    (
      await admin.client
        .get('/api/v1/admin/reviews')
        .query({ status })
        .expect(200)
    ).body.data;
  expect(await listing('visible')).toContainEqual(
    expect.objectContaining({ reviewId, version: 0, rating: 4 }),
  );
  expect((await decide('hidden', 0, randomUUID(), b)).status).toBe(403);
  expect((await review(recipe, { rating: 5 })).status).toBe(200);
  expect((await decide('hidden', 0)).status).toBe(409);
  const key = randomUUID();
  expect((await decide('hidden', 1, key)).status).toBe(200);
  expect((await decide('hidden', 1, key)).status).toBe(200);
  expect((await reviews(recipe)).body.meta.total).toBe(0);
  expect((await review(recipe)).status).toBe(409);
  expect((await decide('visible', 2)).status).toBe(200);
  expect((await reviews(recipe)).body.summary.ratingCount).toBe(1);
  const deletion = randomUUID();
  vi.spyOn(identity.models.AuditLog, 'updateOne').mockRejectedValueOnce(
    new Error('lost audit finalization'),
  );
  expect((await decide('deleted', 3, deletion)).status).toBe(503);
  await recipes.social.moderation.reconcile({ limit: 100 });
  expect((await decide('deleted', 3, deletion)).status).toBe(200);
  expect(
    (await b.client.get('/api/v1/recipes/' + id + '/my-review')).body.data,
  ).toEqual({ state: 'restricted' });
  expect((await review(recipe)).status).toBe(409);
  expect((await decide('visible', 4)).status).toBe(404);
  expect(await listing('deleted')).toContainEqual(
    expect.objectContaining({
      reviewId,
      content: null,
      rating: null,
      version: 4,
    }),
  );
  await moderate(recipe);
  expect((await listing('deleted')).some((r) => r.reviewId === reviewId)).toBe(
    false,
  );
});
it('administrative recipe deletion detaches canonical media, survives replay and prevents owner restore', async () => {
  const sharp = (await import('sharp')).default;
  const image = await sharp({
    create: { width: 12, height: 10, channels: 3, background: 'green' },
  })
    .png()
    .toBuffer();
  const upload = (purpose) =>
    media.service.uploadImage(
      a.actor,
      { buffer: image, mime: 'image/png' },
      purpose,
      randomUUID(),
    );
  const assets = [];
  try {
    assets.push(await upload('recipe_cover'), await upload('recipe_step'));
    const recipe = await recipes.service.create(
      a.actor,
      {
        ...content(),
        coverImageAssetId: String(assets[0]._id),
        steps: [
          {
            order: 1,
            instruction: 'Nấu kỹ trong nồi',
            imageAssetId: String(assets[1]._id),
          },
        ],
      },
      randomUUID(),
    );
    fixtureRecipeIds.push(recipe._id);
    expect((await moderate(recipe, 'deleted')).status).toBe(404);
    const posted = await recipes.publication.publish(a.actor, recipe._id, {
      version: recipe.version,
    });
    await review(posted);
    await newComment(posted);
    await write(b, 'put', '/api/v1/me/bookmarks/' + recipe._id, undefined);
    await write(b, 'put', '/api/v1/me/favorites/' + recipe._id, undefined);
    const draft = await recipes.publication.unpublish(a.actor, recipe._id, {
      version: posted.version,
    });
    const key = randomUUID();
    const deleted = await moderate(draft, 'deleted', 'recipe', admin, key);
    expect(deleted.status).toBe(200);
    expect(
      (await moderate(draft, 'deleted', 'recipe', admin, key)).body.data,
    ).toEqual(deleted.body.data);
    const stored = await recipes.Recipe.findById(recipe._id);
    expect(stored.deletedAt).toBeTruthy();
    expect(stored.coverImageAssetId).toBeNull();
    expect(stored.steps[0].imageAssetId).toBeNull();
    await expect(
      recipes.service.restore(a.actor, recipe._id, stored.version),
    ).rejects.toMatchObject({ status: 404 });
    expect(
      await recipes.Bookmark.countDocuments({ recipeId: recipe._id }),
    ).toBe(1);
    expect(
      await recipes.Favorite.countDocuments({ recipeId: recipe._id }),
    ).toBe(1);
    expect(
      await recipes.social.models.Review.countDocuments({
        recipeId: recipe._id,
      }),
    ).toBe(1);
    expect(
      await recipes.social.models.Comment.countDocuments({
        recipeId: recipe._id,
      }),
    ).toBe(1);
    await expect(
      recipes.images.authorize(
        a.actor,
        String(recipe._id),
        String(assets[0]._id),
      ),
    ).rejects.toMatchObject({ status: 404 });
    await media.cleanup.runOnce({ limit: 100 });
    for (const asset of assets) {
      const row = await media.MediaAsset.findById(asset._id);
      expect(row.status).toBe('temporary');
      expect(+row.expiresAt).toBeGreaterThan(Date.now());
    }
  } finally {
    await media.MediaAsset.deleteMany({
      ownerId: a.actor.user._id,
      _id: { $in: assets.map((row) => row._id) },
    });
  }
});

it('clones one owned version into an independent draft and replays it even after its source changes', async () => {
  const source = await published(),
    id = recipeId(source),
    v = source.version,
    key = randomUUID();
  const clone = (actor, version, keyValue = key) =>
    write(
      actor,
      'post',
      '/api/v1/recipes/' + id + '/clone',
      { version },
      keyValue,
    );
  await review(source);
  await newComment(source);
  await write(b, 'put', '/api/v1/me/favorites/' + id, undefined);
  await recipes.Recipe.updateOne(
    { _id: source._id },
    {
      $set: {
        coverImageAssetId: new mongoose.Types.ObjectId(),
        'steps.0.imageAssetId': new mongoose.Types.ObjectId(),
      },
    },
  );
  const endpoint = '/api/v1/recipes/' + id + '/clone';
  const guest = request.agent(app);
  const guestToken = (await guest.get('/api/v1/auth/csrf')).body.data.csrfToken;
  await guest
    .post(endpoint)
    .set('X-CSRF-Token', guestToken)
    .set('Idempotency-Key', key)
    .send({ version: v })
    .expect(401);
  await a.client
    .post(endpoint)
    .set('Idempotency-Key', key)
    .send({ version: v })
    .expect(403);
  expect(
    (
      await write(a, 'post', endpoint, {
        version: v,
        authorId: b.actor.user._id,
      })
    ).status,
  ).toBe(422);
  expect((await clone(b, v)).status).toBe(404);
  expect((await clone(a, v - 1, randomUUID())).status).toBe(409);
  const [first, again] = await Promise.all([clone(a, v), clone(a, v)]);
  expect(first.status).toBe(201);
  const draft = first.body.data;
  fixtureRecipeIds.push(new mongoose.Types.ObjectId(draft.recipeId));
  expect(again.body.data.recipeId).toBe(draft.recipeId);
  expect((await clone(a, v + 1, key)).status).toBe(409);
  expect(draft.recipeId).not.toBe(id);
  expect(draft).toMatchObject({
    title: source.title,
    status: 'draft',
    slug: null,
    publishedAt: null,
    coverImageAssetId: null,
  });
  expect(draft.steps[0].stepId).not.toBe(source.steps[0].stepId);
  expect(draft.steps[0].imageAssetId).toBeNull();
  const created = await recipes.publication.publish(a.actor, draft.recipeId, {
    version: draft.version,
  });
  expect(created.slug).not.toBe(source.slug);
  for (const model of [
    recipes.Favorite,
    recipes.Bookmark,
    recipes.social.models.Comment,
    recipes.social.models.Review,
  ]) {
    expect(await model.countDocuments({ recipeId: draft.recipeId })).toBe(0);
  }
  await moderate(source);
  expect((await clone(a, v)).body.data.recipeId).toBe(draft.recipeId);
  expect((await clone(a, v + 1, randomUUID())).status).toBe(404);
});

it('ranks public recent recipes by eligible likes and filters hidden recipes and suspended likers', async () => {
  const source = await published(),
    id = recipeId(source);
  const read = async () =>
    (await request(app).get('/api/v1/discovery/featured').expect(200)).body
      .data;
  expect((await read()).map((r) => r.recipeId)).not.toContain(id);
  for (const actor of [a, b, c, admin, admin2])
    await write(actor, 'put', '/api/v1/me/favorites/' + id, undefined);
  expect((await read())[0]).toMatchObject({
    recipeId: id,
    interactionSummary: { favoriteCount: 5 },
  });
  await identity.models.User.updateOne(
    { _id: c.actor.user._id },
    { $set: { status: 'suspended' } },
  );
  try {
    expect((await read())[0].interactionSummary.favoriteCount).toBe(4);
  } finally {
    await identity.models.User.updateOne(
      { _id: c.actor.user._id },
      { $set: { status: 'active' } },
    );
  }
  await moderate(source);
  expect((await read()).map((r) => r.recipeId)).not.toContain(id);
  await request(app).get('/api/v1/discovery/featured?limit=5000').expect(400);
});

it('follows idempotently, lists active authors and preserves one alert per follow generation on retry', async () => {
  const { Follow, Notification } = recipes.social.models,
    net = recipes.social.network;
  const uid = (who) => String(who.actor.user._id),
    path = '/api/v1/me/following/' + uid(a);
  const add = () => write(b, 'put', path),
    remove = () => write(b, 'delete', path);
  await request(app).get('/api/v1/me/feed').expect(401);
  expect((await write(a, 'put', path)).status).toBe(422);
  expect((await Promise.all([add(), add()])).map((v) => v.status)).toEqual([
    200, 200,
  ]);
  expect(
    await Follow.countDocuments({
      followerId: b.actor.user._id,
      followingId: a.actor.user._id,
    }),
  ).toBe(1);
  expect((await b.client.get(path)).body.data.following).toBe(true);
  expect(
    (await request(app).get('/api/v1/users/' + uid(a) + '/follow-summary')).body
      .data.followers,
  ).toBe(1);
  expect(
    (await get('/api/v1/me/following?limit=1', b)).body.data[0],
  ).toMatchObject({ id: uid(a) });
  for (const [person, direction] of [
    [a, 'followers'],
    [b, 'following'],
  ]) {
    const url = '/api/v1/users/' + uid(person) + '/' + direction;
    const response = await request(app).get(url).expect(200);
    contract('get', '/api/v1/users/{userId}/' + direction, response);
  }
  const original = Follow.updateOne.bind(Follow);
  vi.spyOn(Follow, 'updateOne')
    .mockImplementationOnce(() => {
      throw new Error('lost receipt');
    })
    .mockImplementation(original);
  await net.worker.runOnce({ limit: 100 });
  const pending = await Follow.findOne({ followerId: b.actor.user._id }).select(
    '+notificationDueAt',
  );
  expect(pending.notificationDueAt).toBeTruthy();
  await Follow.updateOne(
    { _id: pending._id },
    { $set: { notificationDueAt: new Date() } },
  );
  await net.worker.runOnce({ limit: 100 });
  expect(
    await Notification.countDocuments({
      recipientId: a.actor.user._id,
      type: 'follow',
    }),
  ).toBe(1);
  const source = await published();
  await net.worker.runOnce({ limit: 100 });
  expect(
    (await get('/api/v1/me/feed', b)).body.data.map((r) => r.recipeId),
  ).toContain(recipeId(source));
  const notices = (await b.client.get('/api/v1/me/notifications')).body.data;
  expect(notices).toContainEqual(
    expect.objectContaining({
      type: 'publication',
      href: '/recipes/' + source.slug,
    }),
  );
  expect(
    (
      await write(
        a,
        'patch',
        '/api/v1/me/notifications/' + notices[0].notificationId + '/read',
      )
    ).status,
  ).toBe(404);
  await moderate(source);
  expect((await get('/api/v1/me/feed', b)).body.data).toEqual([]);
  expect(
    (await b.client.get('/api/v1/me/notifications')).body.data[0].href,
  ).toBeNull();
  expect((await remove()).status).toBe(200);
  expect((await remove()).status).toBe(200);
  expect((await add()).status).toBe(200);
  await net.worker.runOnce({ limit: 100 });
  expect(
    await Notification.countDocuments({
      recipientId: a.actor.user._id,
      type: 'follow',
    }),
  ).toBe(2);
  await identity.models.User.updateOne(
    { _id: a.actor.user._id },
    { $set: { status: 'suspended' } },
  );
  expect((await add()).status).toBe(404);
  expect((await remove()).status).toBe(200);
});
it('delivers comments, replies and private report decisions, respects settings and read-all cutoff', async () => {
  const { Notification } = recipes.social.models,
    worker = recipes.social.network.worker;
  const recipe = await published(),
    root = await newComment(recipe);
  await newComment(
    recipe,
    { content: 'Trả lời', parentId: root.body.data.commentId },
    a,
  );
  const complaint = await report(recipe);
  expect((await resolve(complaint.body.data)).status).toBe(200);
  await worker.runOnce({ limit: 100 });
  const inbox = async (who) =>
    (await who.client.get('/api/v1/me/notifications')).body;
  const owner = await inbox(a),
    reader = await inbox(b);
  expect(owner.data.map((r) => r.type)).toEqual(['comment']);
  expect(reader.data.map((r) => r.type).sort()).toEqual(['reply', 'report']);
  expect(reader.data.find((r) => r.type === 'report')).toEqual(
    expect.objectContaining({ href: null, outcome: 'resolved' }),
  );
  expect(JSON.stringify(reader)).not.toContain(String(admin.actor.user._id));
  const endpoint = '/api/v1/me/notifications';
  expect(
    (await b.client.get(endpoint + '/unread-count')).body.data.unreadCount,
  ).toBe(2);
  await write(
    b,
    'patch',
    endpoint + '/' + reader.data[0].notificationId + '/read',
  );
  expect(
    (await b.client.get(endpoint + '/unread-count')).body.data.unreadCount,
  ).toBe(1);
  await newComment(
    recipe,
    { content: 'Une autre réponse', parentId: root.body.data.commentId },
    c,
  );
  await worker.runOnce({ limit: 100 });
  expect(
    (
      await write(b, 'post', endpoint + '/read-all', {
        cutoff: reader.meta.cutoff,
      })
    ).status,
  ).toBe(204);
  expect(
    (await b.client.get(endpoint + '/unread-count')).body.data.unreadCount,
  ).toBe(1);
  expect(
    (await a.client.get(endpoint + '/unread-count')).body.data.unreadCount,
  ).toBe(1);
  await identity.models.User.updateOne(
    { _id: b.actor.user._id },
    { $set: { 'preferences.notificationSettings.comments': false } },
  );
  try {
    await newComment(
      recipe,
      { content: 'Khác', parentId: root.body.data.commentId },
      a,
    );
    await worker.runOnce({ limit: 100 });
    expect(
      await Notification.countDocuments({
        recipientId: b.actor.user._id,
        type: 'reply',
      }),
    ).toBe(2);
  } finally {
    await identity.models.User.updateOne(
      { _id: b.actor.user._id },
      { $set: { 'preferences.notificationSettings.comments': true } },
    );
  }
});

it('resumes first-publication notifications past one fan-out batch and excludes opt-outs and later follows', async () => {
  const { Follow, Notification } = recipes.social.models,
    worker = recipes.social.network.worker,
    User = identity.models.User;
  const group = Array.from({ length: 44 }, (_, i) => ({
    _id: new mongoose.Types.ObjectId(),
    email: prefix + '-fan-' + i + '@example.test',
    displayName: 'Cook ' + i,
    status: 'active',
    passwordHash: 'test-only',
    preferences: { notificationSettings: { recipes: i !== 40 } },
  }));
  try {
    await User.collection.insertMany(group);
    await Follow.insertMany(
      group.slice(0, 43).map((u) => ({
        followerId: u._id,
        followingId: a.actor.user._id,
        createdAt: new Date(Date.now() - 10000),
        notificationDueAt: null,
      })),
    );
    const recipe = await published();
    await Follow.create({
      followerId: group[43]._id,
      followingId: a.actor.user._id,
      createdAt: new Date(+recipe.publishedAt + 100),
      notificationDueAt: null,
    });
    const filter = { type: 'publication', targetId: recipe._id };
    const write = recipes.Recipe.updateOne.bind(recipes.Recipe);
    vi.spyOn(recipes.Recipe, 'updateOne')
      .mockImplementationOnce(() => {
        throw new Error('cursor lost after delivery');
      })
      .mockImplementation(write);
    expect((await worker.runOnce({ limit: 100 })).failed).toBeGreaterThan(0);
    await recipes.Recipe.updateOne(
      { _id: recipe._id },
      { $set: { notificationDueAt: new Date() } },
    );
    // A replacement instance starts with only persisted source state after a sleep/restart.
    const restarted = notificationWorker({
      ...recipes.social.models,
      User,
      Recipe: recipes.Recipe,
      comments: recipes.social.comments,
    });
    await Promise.all([
      restarted.runOnce({ limit: 100 }),
      worker.runOnce({ limit: 100 }),
    ]);
    await worker.runOnce({ limit: 100 });
    expect(await Notification.countDocuments(filter)).toBe(42);
    expect(
      await Notification.exists({
        ...filter,
        recipientId: { $in: [group[40]._id, group[43]._id] },
      }),
    ).toBeNull();
    const draft = await recipes.publication.unpublish(a.actor, recipe._id, {
      version: recipe.version,
    });
    await recipes.publication.publish(a.actor, recipe._id, {
      version: draft.version,
    });
    await worker.runOnce({ limit: 100 });
    expect(await Notification.countDocuments(filter)).toBe(42);
  } finally {
    const disposable = group.map((u) => u._id);
    await Follow.deleteMany({ followerId: { $in: disposable } });
    await Notification.deleteMany({ recipientId: { $in: disposable } });
    await User.deleteMany({ _id: { $in: disposable } });
  }
});

const collectionPath = '/api/v1/me/collections';

it('COL-01/03 creates private collections once per intent and paginates only the current owner', async () => {
  const key = randomUUID(),
    input = { name: 'Bữa trưa' };
  const [first, retry] = await Promise.all(
    [1, 2].map(() => write(b, 'post', collectionPath, input, key)),
  );
  expect([first.status, retry.status]).toEqual([201, 201]);
  const row = first.body.data;
  expect(retry.body.data).toEqual(row);
  expect(row.visibility).toBe('private');
  expect(
    (await write(b, 'post', collectionPath, { name: 'Bữa tối' }, key)).status,
  ).toBe(409);
  expect((await get(collectionPath)).status).toBe(401);
  expect((await get(collectionPath, c)).body.meta.total).toBe(0);
  const path = collectionPath + '/' + row.collectionId;
  for (const who of [admin, c]) {
    expect((await get(path, who)).status).toBe(404);
    expect(
      (await write(who, 'patch', path, { version: 0, name: 'Khác' })).status,
    ).toBe(404);
    expect((await write(who, 'delete', path, { version: 0 })).status).toBe(404);
  }
  expect((await get('/api/v1/collections/' + row.collectionId)).status).toBe(
    404,
  );
  expect(
    (await get('/api/v1/users/' + row.ownerId + '/collections')).body.meta
      .total,
  ).toBe(0);
  expect(
    (await write(b, 'post', collectionPath, { name: 'Bữa tối' })).status,
  ).toBe(201);
  const page = await get(collectionPath + '?page=2&limit=1', b);
  expect(page.body.meta).toEqual({ page: 2, limit: 1, total: 2 });
  expect(page.body.data[0].collectionId).toBe(row.collectionId);
  expect(page.headers['cache-control']).toContain('no-store');
  expect(
    (
      await write(b, 'patch', path, {
        version: 0,
        ownerId: String(c.actor.user._id),
      })
    ).status,
  ).toBe(422);
  expect(
    (
      await write(
        b,
        'patch',
        path,
        { version: 0, name: 'Khác' },
        randomUUID(),
        'invalid',
      )
    ).status,
  ).toBe(403);
});

it('COL-02/04 returns ordered public cards, removes hidden cover and counts only public collections', async () => {
  const one = recipeId(await published()),
    two = recipeId(await published());
  const { collectionId, ownerId } = (
    await write(b, 'post', collectionPath, { name: 'Món Việt' })
  ).body.data;
  const own = collectionPath + '/' + collectionId,
    publicPath = '/api/v1/collections/' + collectionId;
  const update = (version, fields) =>
    write(b, 'patch', own, { version, ...fields });
  expect((await update(0, { recipeIds: [one, one] })).status).toBe(422);
  expect(
    (
      await update(0, {
        recipeIds: Array.from({ length: 101 }, () =>
          String(new mongoose.Types.ObjectId()),
        ),
      })
    ).status,
  ).toBe(422);
  expect(
    (await update(0, { recipeIds: [String(new mongoose.Types.ObjectId())] }))
      .status,
  ).toBe(422);
  expect(
    (await update(0, { visibility: 'public', recipeIds: [one, two] })).status,
  ).toBe(200);
  expect((await update(1, { recipeIds: [two, one] })).status).toBe(200);
  const read = async () => (await get(publicPath)).body.data;
  expect((await read()).items.map((r) => r.recipeId)).toEqual([two, one]);
  const asset = new mongoose.Types.ObjectId();
  const alternate = new mongoose.Types.ObjectId();
  await recipes.Recipe.updateOne(
    { _id: one },
    { $set: { coverImageAssetId: alternate } },
  );
  await recipes.Recipe.updateOne(
    { _id: two },
    { $set: { coverImageAssetId: asset } },
  );
  expect((await read()).coverImageUrl).toContain(String(asset));
  const listing = '/api/v1/users/' + ownerId + '/collections';
  expect((await get(listing)).body.data[0]).toMatchObject({
    recipeCount: 2,
    coverImageUrl: (await read()).coverImageUrl,
  });
  await recipes.Recipe.updateOne(
    { _id: two },
    { $set: { moderationStatus: 'hidden' } },
  );
  const visible = await read();
  expect(visible.items.map((r) => r.recipeId)).toEqual([one]);
  expect(visible.coverImageUrl).toContain(String(alternate));
  for (const [path, session, recipeCount] of [
    [listing, undefined, 1],
    [collectionPath, b, 2],
  ]) {
    const card = (await get(path, session)).body.data[0];
    expect(card).toMatchObject({
      recipeCount,
      coverImageUrl: visible.coverImageUrl,
    });
    expect(JSON.stringify(card)).not.toContain(two);
  }
  expect(JSON.stringify(visible)).not.toContain(two);
  expect((await get(own, b)).body.data.recipeIds).toEqual([two, one]);
  await identity.models.User.updateOne(
    { _id: a.actor.user._id },
    { status: 'suspended' },
  );
  expect((await read()).items).toEqual([]);
  const publicListing = await get(listing);
  expect(publicListing.body.meta.total).toBe(1);
  expect(publicListing.body.data[0]).toMatchObject({
    recipeCount: 0,
    coverImageUrl: null,
  });
  expect((await get(collectionPath, b)).body.data[0]).toMatchObject({
    recipeCount: 2,
    coverImageUrl: null,
  });
  await identity.models.User.updateOne(
    { _id: b.actor.user._id },
    { status: 'suspended' },
  );
  expect((await get(publicPath)).status).toBe(404);
  expect((await get(listing)).body.meta.total).toBe(0);
});

it('COL-02/05 fences concurrent edits and deletion; replay cannot restore a deleted collection', async () => {
  const id = recipeId(await published()),
    key = randomUUID(),
    input = { name: 'Bếp nhà', visibility: 'public' };
  const row = (await write(b, 'post', collectionPath, input, key)).body.data;
  const own = collectionPath + '/' + row.collectionId;
  await write(b, 'put', '/api/v1/me/bookmarks/' + id);
  const [edit, other] = await Promise.all([
    write(b, 'patch', own, { version: 0, recipeIds: [id] }),
    write(b, 'patch', own, { version: 0, name: 'Bếp mới' }),
  ]);
  expect([edit.status, other.status].sort()).toEqual([200, 409]);
  const [del, add] = await Promise.all([
    write(b, 'delete', own, { version: 1 }),
    write(b, 'patch', own, { version: 1, recipeIds: [id] }),
  ]);
  if (del.status === 204) expect([404, 409]).toContain(add.status);
  else {
    expect([del.status, add.status]).toEqual([409, 200]);
    expect((await write(b, 'delete', own, { version: 2 })).status).toBe(204);
  }
  expect((await get(own, b)).status).toBe(404);
  expect((await get('/api/v1/collections/' + row.collectionId)).status).toBe(
    404,
  );
  expect((await write(b, 'post', collectionPath, input, key)).status).toBe(404);
  const deleted = await recipes.social.models.Collection.findById(
    row.collectionId,
  ).lean();
  expect(deleted.recipeIds).toEqual([]);
  expect(deleted.deletedAt).toBeInstanceOf(Date);
  expect(
    await recipes.Bookmark.exists({ userId: b.actor.user._id, recipeId: id }),
  ).toBeTruthy();
  expect(
    await recipes.publication.isPublic(new mongoose.Types.ObjectId(id)),
  ).toBeTruthy();
});

const plans = '/api/v1/me/meal-plans',
  shopping = '/api/v1/me/shopping-lists',
  week = '2026-12-28';
const meal = (id, servings = 2) => ({
  mealId: randomUUID(),
  recipeId: id,
  day: 0,
  slot: 'dinner',
  servings,
});
it('MEAL-01..05 keeps one local Monday per owner, versions edits and copies only available recipes', async () => {
  const id = recipeId(await published()),
    entries = [meal(id, 4)],
    path = plans + '/' + week,
    key = randomUUID();
  const draft = await recipes.service.create(a.actor, content(), randomUUID());
  expect((await get(plans + '/by-week?week=2026-12-29', a)).status).toBe(400);
  expect((await get(plans + '/by-week?week=' + week)).status).toBe(401);
  expect(
    (
      await write(b, 'put', path, {
        version: null,
        entries: [meal(String(draft._id))],
      })
    ).status,
  ).toBe(422);
  const first = await Promise.all(
    [1, 2].map(() => write(b, 'put', path, { version: null, entries }, key)),
  );
  expect(first.map((r) => r.body.data.version)).toEqual([0, 0]);
  expect(
    (await write(b, 'put', path, { version: null, entries: [] }, key)).status,
  ).toBe(409);
  expect(
    (await get(plans + '/by-week?week=' + week, admin)).body.data.version,
  ).toBeNull();
  await identity.models.User.updateOne(
    { _id: b.actor.user._id },
    { 'preferences.timezone': 'America/New_York' },
  );
  try {
    expect(
      (await get(plans + '/by-week?week=' + week, b)).body.data.timezone,
    ).toBe('Asia/Ho_Chi_Minh');
    const copies = plans + '/2027-01-04/copy',
      body = { sourceWeek: week, sourceVersion: 0 },
      copyKey = randomUUID();
    const copied = (await write(b, 'post', copies, body, copyKey)).body.data;
    expect(copied.timezone).toBe('America/New_York');
    expect(copied.entries[0].mealId).not.toBe(entries[0].mealId);
    expect((await write(b, 'post', copies, body, copyKey)).body.data).toEqual(
      copied,
    );
    expect((await write(b, 'post', copies, body)).status).toBe(409);
    expect(
      (
        await write(b, 'put', path, {
          version: 0,
          entries: [{ ...entries[0], servings: 0 }],
        })
      ).status,
    ).toBe(422);
    const edits = await Promise.all(
      [3, 5].map((servings) =>
        write(b, 'put', path, {
          version: 0,
          entries: [{ ...entries[0], servings }],
        }),
      ),
    );
    expect(edits.map((r) => r.status).sort()).toEqual([200, 409]);
    await recipes.Recipe.updateOne({ _id: id }, { status: 'draft' });
    expect(
      (await get(plans + '/by-week?week=' + week, b)).body.data.entries[0]
        .title,
    ).toBeNull();
    expect(
      (
        await write(b, 'post', plans + '/2027-01-11/copy', {
          sourceWeek: week,
          sourceVersion: 1,
        })
      ).status,
    ).toBe(422);
    expect(
      (await write(b, 'put', path, { version: 1, entries: [] })).body.data
        .entries,
    ).toEqual([]);
    expect(
      (
        await write(a, 'put', path, {
          version: null,
          entries: [meal(String(draft._id))],
        })
      ).status,
    ).toBe(200);
  } finally {
    await identity.models.User.updateOne(
      { _id: b.actor.user._id },
      { 'preferences.timezone': 'Asia/Ho_Chi_Minh' },
    );
  }
});
it('SHOP-01..05 scales and merges compatible units, preserves manual purchases and fences stale resync', async () => {
  const ingredientId = String(ingredients[0]._id);
  const ginger = (quantity, unit) => ({
    ingredientId,
    quantity,
    unit,
    name: 'Gừng',
    order: 1,
  });
  const source = await published({ ingredients: [ginger(500, 'g')] });
  const kilograms = await published({ ingredients: [ginger(0.2, 'kg')] });
  const pieces = await published({
    ingredients: [
      ginger(1, 'củ'),
      { name: 'Muối', quantityText: 'vừa đủ', order: 2 },
    ],
  });
  const id = recipeId(source);
  const entries = [source, kilograms, pieces].map((r) => meal(recipeId(r), 4));
  await write(b, 'put', plans + '/' + week, { version: null, entries });
  const input = { name: 'Đi chợ', week, planVersion: 0 },
    key = randomUUID();
  const list = (await write(b, 'post', shopping, input, key)).body.data,
    path = shopping + '/' + list.listId;
  expect(list.items.map((i) => i.quantity)).toEqual([1400, 2, null]);
  expect(list.items[2].quantityText).toBe('vừa đủ');
  expect((await write(b, 'post', shopping, input, key)).body.data.listId).toBe(
    list.listId,
  );
  expect((await get(path, c)).status).toBe(404);
  expect((await get(path, admin)).status).toBe(404);
  expect((await get(shopping, b)).body.data[0]).toMatchObject({
    listId: list.listId,
    itemCount: 3,
    purchasedCount: 0,
  });
  expect((await get(shopping + '?status=archived', b)).body.meta.total).toBe(0);
  expect((await get(shopping + '?status=invalid', b)).status).toBe(400);
  const manual = {
    name: 'Trà',
    quantity: 1,
    unit: 'gói',
    group: 'Khác',
    quantityText: '',
  };
  const added = (
    await write(b, 'post', path + '/items', { version: 0, manual })
  ).body.data;
  const manualId = added.items.at(-1).itemId,
    first = list.items[0].itemId;
  await write(b, 'patch', path + '/items/' + manualId, {
    version: 1,
    purchased: true,
    manual: { ...manual, name: 'Trà xanh' },
  });
  await write(b, 'patch', path + '/items/' + first, {
    version: 2,
    purchased: true,
  });
  const preview = async () =>
    (await write(b, 'post', path + '/resync/preview', { version: 3 })).body
      .data;
  const stale = await preview();
  await write(b, 'put', plans + '/' + week, {
    version: 0,
    entries: entries.map((entry) => ({ ...entry, servings: 6 })),
  });
  const apply = (p) =>
    write(b, 'post', path + '/resync/apply', {
      version: 3,
      fingerprint: p.fingerprint,
    });
  expect((await apply(stale)).status).toBe(409);
  const recipePreview = await preview();
  await recipes.publication.updatePublished(a.actor, id, {
    version: source.version,
    description: 'Cập nhật nguồn sau khi xem trước.',
  });
  expect((await apply(recipePreview)).status).toBe(409);
  const next = await preview();
  expect(next.changes[0].change).toBe('increased');
  expect((await get(path, b)).body.data.items[0].quantity).toBe(1400);
  const updated = (await apply(next)).body.data;
  expect(updated.items[0]).toMatchObject({
    itemId: first,
    quantity: 2100,
    purchased: false,
  });
  expect(updated.items.at(-1)).toMatchObject({
    name: 'Trà xanh',
    purchased: true,
    itemId: manualId,
  });
  await recipes.Recipe.updateOne({ _id: id }, { moderationStatus: 'hidden' });
  expect(
    (await write(b, 'post', path + '/resync/preview', { version: 4 })).status,
  ).toBe(422);
  expect(
    (await write(b, 'delete', path + '/items/' + manualId, { version: 4 })).body
      .data.items,
  ).toHaveLength(3);
  expect(
    (await write(b, 'patch', path, { version: 5, status: 'archived' })).body
      .data.status,
  ).toBe('archived');
  const archive = (await get(shopping + '?status=archived&limit=1', b)).body;
  expect(archive.meta.total).toBe(1);
  expect(archive.data[0]).toMatchObject({
    listId: list.listId,
    itemCount: 3,
    purchasedCount: 0,
  });
  expect((await get(shopping + '?status=active', b)).body.meta.total).toBe(0);
  expect((await get(shopping + '?status=archived', c)).body.meta.total).toBe(0);
  expect(
    (await write(b, 'post', path + '/items', { version: 6, manual })).status,
  ).toBe(409);
});

it('RECO-01..06 ranks visible candidates using permitted signals, resolves aliases and honors hard limits', async () => {
  const { Ingredient } = catalog.models,
    ing = ingredients[0];
  const alias = prefix + '-ginger';
  await Ingredient.updateOne(
    { _id: ing._id },
    { $addToSet: { lookupKeys: alias } },
  );
  const first = recipeId(await published()),
    second = recipeId(await published());
  const base = '/api/v1/discovery/recommendations?categoryId=' + category._id,
    personal = base.replace('discovery', 'me');
  const fb = '/api/v1/me/recommendation-feedback/' + first;
  await recipes.Recipe.updateOne(
    { _id: first },
    {
      ingredients: [
        { ingredientId: ing._id, name: 'Gừng', order: 1 },
        { ingredientId: ing._id, name: 'Gừng', order: 2 },
        { name: 'Muối', order: 3 },
      ],
      tags: ['vegetarian'],
    },
  );
  const matching =
    '&pantry=' +
    encodeURIComponent(alias) +
    '&dietary=vegetarian&maxPrepMinutes=10&maxTotalMinutes=30&difficulty=easy';
  const response = await get(base + matching);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  const publicRows = response.body.data;
  expect(publicRows.personalized).toBe(false);
  expect(publicRows.items).toHaveLength(1);
  expect(publicRows.items[0]).toMatchObject({
    matchedIngredients: ['Gừng'],
    missingIngredients: ['Muối'],
    matchRatio: 0.5,
  });
  expect((await get(base + '&maxPrepMinutes=9')).body.data.items).toEqual([]);
  expect((await get(base + '&maxTotalMinutes=29')).body.data.items).toEqual([]);
  expect((await get(base + '&pantry=absent')).body.data.items).toEqual([]);
  expect(
    (await get(base + '&excluded=' + ingredients[2]._id)).body.data.items,
  ).toEqual([]); // unresolved Muối/Trứng
  expect((await get(base + '&limit=25')).status).toBe(400);
  await Promise.all(
    [1, 2].map(() => write(b, 'put', fb, { feedback: 'not_interested' })),
  );
  expect((await get(personal + matching, b)).body.data.items).toHaveLength(1); // opt-out
  expect(
    (await get('/api/v1/me/recommendation-feedback', c)).body.meta.total,
  ).toBe(0);
  expect(
    (await get('/api/v1/me/recommendation-feedback', b)).body.meta.total,
  ).toBe(1);
  await identity.models.User.updateOne(
    { _id: b.actor.user._id },
    {
      'preferences.recommendationOptIn': true,
      'preferences.favoriteCategoryIds': [category._id],
    },
  );
  try {
    expect((await get(personal + matching, b)).body.data.items).toEqual([]);
    await write(b, 'delete', fb);
    await write(b, 'put', fb, { feedback: 'positive' });
    const ranked = (await get(personal, b)).body.data;
    expect(ranked.personalized).toBe(true);
    expect(ranked.items[0]).toMatchObject({
      recipe: { recipeId: first },
      feedback: 'positive',
    });
    expect(ranked.items.map((i) => i.recipe.recipeId)).toContain(second);
    expect((await get(personal, b)).body.data).toEqual(ranked);
    await recipes.Recipe.updateOne(
      { _id: first },
      { moderationStatus: 'hidden' },
    );
    expect(
      (await get('/api/v1/me/recommendation-feedback', b)).body.data[0].title,
    ).toBeNull();
    expect((await write(b, 'delete', fb)).status).toBe(204);
    expect((await write(b, 'put', fb, { feedback: 'positive' })).status).toBe(
      404,
    );
    await identity.models.User.updateOne(
      { _id: a.actor.user._id },
      { status: 'suspended' },
    );
    expect((await get(base)).body.data.items).toEqual([]);
  } finally {
    await identity.models.User.updateOne(
      { _id: b.actor.user._id },
      {
        'preferences.recommendationOptIn': false,
        'preferences.favoriteCategoryIds': [],
      },
    );
  }
});

it('RECO-04 diversifies tied candidates by author and category before applying the result limit', async () => {
  const tag = prefix + '-diverse';
  const dishes = [];
  for (const [actor, categoryId] of [
    [b.actor, otherCategory._id],
    [a.actor, category._id],
    [a.actor, category._id],
  ]) {
    const draft = await recipes.service.create(
      actor,
      {
        ...content(),
        categoryId: String(categoryId),
        ingredients: [{ name: tag, quantity: 1, order: 1 }],
      },
      randomUUID(),
    );
    dishes.push(
      recipeId(
        await recipes.publication.publish(actor, draft._id, {
          version: draft.version,
        }),
      ),
    );
  }
  const response = await get(
    '/api/v1/discovery/recommendations?pantry=' + tag + '&limit=2',
  );
  expect(response.body.data.items.map((i) => i.recipe.recipeId)).toEqual([
    dishes[2],
    dishes[0],
  ]);
});

it('QA-007 resolves catalog groups in batch and adds Vietnamese litres to ml in a real list', async () => {
  const ingredientId = String(ingredients[1]._id);
  const ingredient = (quantity, unit) => ({
    ingredientId,
    quantity,
    unit,
    name: 'Sữa tươi',
    order: 1,
  });
  await catalog.models.Ingredient.updateOne(
    { _id: ingredientId },
    { group: 'Quầy lạnh' },
  );
  try {
    const small = await published({ ingredients: [ingredient(250, 'ml')] });
    const large = await published({ ingredients: [ingredient(1, 'lít')] });
    const entries = [small, large].map((r) => meal(recipeId(r)));
    await write(b, 'put', plans + '/' + week, { version: null, entries });
    const result = await write(b, 'post', shopping, {
      name: 'Sữa',
      week,
      planVersion: 0,
    });
    expect(result.status).toBe(201);
    expect(result.body.data.items).toHaveLength(1);
    expect(result.body.data.items[0]).toMatchObject({
      ingredientId,
      quantity: 1250,
      unit: 'ml',
      group: 'Quầy lạnh',
    });
  } finally {
    await catalog.models.Ingredient.updateOne(
      { _id: ingredientId },
      { group: '' },
    );
  }
});
