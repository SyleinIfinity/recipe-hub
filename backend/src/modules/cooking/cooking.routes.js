import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { paginationFields } from '../recipes/search.validation.js';
import {
  version,
  socialId,
  keyHeaders,
  noQuery,
} from '../social/social.validation.js';
import {
  week,
  saveWeek,
  copyWeek,
  generate,
  editList,
  manualItem,
  editItem,
  previewBody,
  applyBody,
} from './cooking.validation.js';

export function cookingRoutes(router, service, auth, limit) {
  const plans = '/me/meal-plans',
    lists = '/me/shopping-lists',
    list = lists + '/:listId';
  const privateRead = [
    (_req, res, next) => {
      res.set('Cache-Control', 'private, no-store');
      next();
    },
    auth,
  ];
  const empty = validate(noQuery, 'query'),
    mutation = [...privateRead, limit, empty],
    key = validate(keyHeaders, 'headers');
  const weekParam = validate(z.strictObject({ week }), 'params'),
    listParam = validate(z.strictObject({ listId: socialId }), 'params'),
    itemParam = validate(
      z.strictObject({ listId: socialId, itemId: z.uuidv4() }),
      'params',
    );
  const data = (res, value, status = 200) =>
    res.status(status).json({ success: true, data: value });
  router.get(
    plans + '/by-week',
    ...privateRead,
    validate(z.strictObject({ week: week.optional() }), 'query'),
    async (req, res) =>
      data(res, await service.week(req.actor, req.validated.query.week)),
  );
  router.put(
    plans + '/:week',
    ...mutation,
    weekParam,
    key,
    validate(saveWeek),
    async (req, res) =>
      data(
        res,
        await service.save(
          req.actor,
          req.validated.params.week,
          req.validated.body,
          req.validated.headers['idempotency-key'],
        ),
      ),
  );
  router.post(
    plans + '/:week/copy',
    ...mutation,
    weekParam,
    key,
    validate(copyWeek),
    async (req, res) =>
      data(
        res,
        await service.copy(
          req.actor,
          req.validated.params.week,
          req.validated.body,
          req.validated.headers['idempotency-key'],
        ),
        201,
      ),
  );
  router.get(
    lists,
    ...privateRead,
    validate(
      z.strictObject({
        ...paginationFields,
        status: z.enum(['active', 'archived']).optional(),
      }),
      'query',
    ),
    async (req, res) => {
      const { rows, meta } = await service.lists(
        req.actor,
        req.validated.query,
      );
      res.json({ success: true, data: rows, meta });
    },
  );
  router.post(lists, ...mutation, key, validate(generate), async (req, res) =>
    data(
      res,
      await service.generate(
        req.actor,
        req.validated.body,
        req.validated.headers['idempotency-key'],
      ),
      201,
    ),
  );
  router.get(list, ...privateRead, empty, listParam, async (req, res) =>
    data(res, await service.list(req.actor, req.validated.params.listId)),
  );
  router.patch(
    list,
    ...mutation,
    listParam,
    validate(editList),
    async (req, res) =>
      data(
        res,
        await service.edit(
          req.actor,
          req.validated.params.listId,
          req.validated.body,
        ),
      ),
  );
  router.post(
    list + '/items',
    ...mutation,
    listParam,
    validate(z.strictObject({ version, manual: manualItem })),
    async (req, res) =>
      data(
        res,
        await service.item(
          req.actor,
          req.validated.params.listId,
          null,
          req.validated.body,
          'post',
        ),
        201,
      ),
  );
  for (const method of ['patch', 'delete'])
    router[method](
      list + '/items/:itemId',
      ...mutation,
      itemParam,
      validate(method === 'patch' ? editItem : previewBody),
      async (req, res) =>
        data(
          res,
          await service.item(
            req.actor,
            req.validated.params.listId,
            req.validated.params.itemId,
            req.validated.body,
            method,
          ),
        ),
    );
  for (const mode of ['preview', 'apply'])
    router.post(
      list + '/resync/' + mode,
      ...mutation,
      listParam,
      validate(mode === 'preview' ? previewBody : applyBody),
      async (req, res) =>
        data(
          res,
          await service.resync(
            req.actor,
            req.validated.params.listId,
            req.validated.body,
            mode === 'apply',
          ),
        ),
    );
}
