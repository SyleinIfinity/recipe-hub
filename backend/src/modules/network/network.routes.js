import { z } from 'zod';
import { objectId, userParams } from '../auth/auth.validation.js';
import { validate } from '../../middleware/validate.js';
import { noBody, noQuery } from '../social/social.validation.js';

export function networkRoutes(router, service, auth, writeLimit) {
  const paging = z.strictObject({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  });
  const page = validate(paging, 'query'),
    user = validate(userParams, 'params'),
    empty = validate(noQuery, 'query'),
    noInput = validate(noBody);
  const privateRoute = [
    auth,
    (_req, res, next) => {
      res.set('Cache-Control', 'private, no-store');
      next();
    },
  ];
  const data = (res, result) => res.json({ success: true, data: result });
  const list = (res, { rows, meta }) =>
    res.json({ success: true, data: rows, meta });
  for (const direction of ['followers', 'following']) {
    router.get('/users/:userId/' + direction, user, page, async (req, res) =>
      list(
        res,
        await service.people(
          req.validated.params.userId,
          direction,
          req.validated.query,
        ),
      ),
    );
  }
  router.get('/users/:userId/follow-summary', user, empty, async (req, res) =>
    data(res, await service.summary(req.validated.params.userId)),
  );
  router.get('/me/following', ...privateRoute, page, async (req, res) =>
    list(
      res,
      await service.people(
        req.actor.user._id,
        'following',
        req.validated.query,
      ),
    ),
  );
  router.get(
    '/me/following/:userId',
    ...privateRoute,
    user,
    empty,
    async (req, res) =>
      data(
        res,
        await service.membership(req.actor, req.validated.params.userId),
      ),
  );
  for (const method of ['put', 'delete']) {
    router[method](
      '/me/following/:userId',
      ...privateRoute,
      writeLimit,
      user,
      empty,
      noInput,
      async (req, res) =>
        data(
          res,
          await service.set(
            req.actor,
            req.validated.params.userId,
            method === 'put',
          ),
        ),
    );
  }
  router.get('/me/feed', ...privateRoute, page, async (req, res) =>
    list(res, await service.feed(req.actor, req.validated.query)),
  );
  router.get(
    '/me/notifications',
    ...privateRoute,
    validate(
      paging.extend({
        status: z.enum(['all', 'read', 'unread']).default('all'),
      }),
      'query',
    ),
    async (req, res) =>
      list(res, await service.notices(req.actor, req.validated.query)),
  );
  router.get(
    '/me/notifications/unread-count',
    ...privateRoute,
    empty,
    async (req, res) => data(res, await service.unread(req.actor)),
  );
  router.patch(
    '/me/notifications/:notificationId/read',
    ...privateRoute,
    writeLimit,
    validate(z.strictObject({ notificationId: objectId }), 'params'),
    empty,
    noInput,
    async (req, res) => {
      await service.read(req.actor, req.validated.params.notificationId);
      res.status(204).end();
    },
  );
  router.post(
    '/me/notifications/read-all',
    ...privateRoute,
    writeLimit,
    empty,
    validate(z.strictObject({ cutoff: z.iso.datetime() })),
    async (req, res) => {
      await service.readAll(req.actor, req.validated.body.cutoff);
      res.status(204).end();
    },
  );
}
