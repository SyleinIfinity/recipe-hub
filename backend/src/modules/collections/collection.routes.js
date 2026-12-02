import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { paginationFields } from '../recipes/search.validation.js';
import {
  socialId,
  plainText,
  keyHeaders,
  noQuery,
  version,
} from '../social/social.validation.js';
import { itemLimit } from './collection.model.js';

const fields = {
  name: plainText(100),
  description: plainText(1000, 0),
  visibility: z.enum(['private', 'public']),
};
const create = z.strictObject({
  ...fields,
  description: fields.description.default(''),
  visibility: fields.visibility.default('private'),
});
const patch = z
  .strictObject(fields)
  .partial()
  .extend({
    version,
    recipeIds: z
      .array(socialId)
      .max(itemLimit)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
  })
  .refine((input) => Object.keys(input).length > 1);
export function collectionRoutes(router, service, auth, writeLimit) {
  const own = '/me/collections',
    detail = own + '/:collectionId';
  const id = validate(z.strictObject({ collectionId: socialId }), 'params');
  const empty = validate(noQuery, 'query'),
    page = validate(z.strictObject(paginationFields), 'query');
  const noStore = (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  };
  const ok = (res, data, status = 200) =>
    res.status(status).json({ success: true, data });
  const list = (res, { rows, meta }) =>
    res.json({ success: true, data: rows, meta });
  router.get(own, noStore, auth, page, async (req, res) =>
    list(
      res,
      await service.list(req.actor.user._id, req.validated.query, false),
    ),
  );
  router.post(
    own,
    noStore,
    auth,
    writeLimit,
    empty,
    validate(keyHeaders, 'headers'),
    validate(create),
    async (req, res) =>
      ok(
        res,
        await service.create(
          req.actor.user._id,
          req.validated.body,
          req.validated.headers['idempotency-key'],
        ),
        201,
      ),
  );
  router.get(detail, noStore, auth, id, empty, async (req, res) =>
    ok(
      res,
      await service.detail(
        req.validated.params.collectionId,
        req.actor.user._id,
      ),
    ),
  );
  router.patch(
    detail,
    noStore,
    auth,
    writeLimit,
    id,
    empty,
    validate(patch),
    async (req, res) =>
      ok(
        res,
        await service.update(
          req.actor.user._id,
          req.validated.params.collectionId,
          req.validated.body,
        ),
      ),
  );
  router.delete(
    detail,
    noStore,
    auth,
    writeLimit,
    id,
    empty,
    validate(z.strictObject({ version })),
    async (req, res) => {
      await service.remove(
        req.actor.user._id,
        req.validated.params.collectionId,
        req.validated.body.version,
      );
      res.status(204).end();
    },
  );
  router.get(
    '/collections/:collectionId',
    noStore,
    id,
    empty,
    async (req, res) =>
      ok(res, await service.detail(req.validated.params.collectionId)),
  );
  router.get(
    '/users/:userId/collections',
    noStore,
    validate(z.strictObject({ userId: socialId }), 'params'),
    page,
    async (req, res) =>
      list(
        res,
        await service.list(
          req.validated.params.userId,
          req.validated.query,
          true,
        ),
      ),
  );
}
