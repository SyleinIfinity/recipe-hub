import { z } from 'zod';
import { objectId } from '../auth/auth.validation.js';
import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { authorize } from '../../middleware/authenticate.js';
import { userParams } from '../auth/auth.validation.js';
import {
  profileSchema,
  preferencesSchema,
  listUsersSchema,
  auditQuery,
  statusSchema,
} from './user.validation.js';
export function userRoutes(controller, authenticate) {
  const router = Router();
  router.get(
    '/users/:userId',
    validate(userParams, 'params'),
    controller.publicProfile,
  );
  router.get(
    '/users/:userId/avatar/:assetId',
    validate(z.strictObject({ userId: objectId, assetId: objectId }), 'params'),
    controller.avatar,
  );
  router.patch(
    '/me/profile',
    authenticate,
    validate(profileSchema),
    controller.updateProfile,
  );
  router.get('/me/preferences', authenticate, controller.preferences);
  router.patch(
    '/me/preferences',
    authenticate,
    validate(preferencesSchema),
    controller.updatePreferences,
  );
  router.get(
    '/admin/audit-logs',
    authenticate,
    authorize('admin'),
    validate(auditQuery, 'query'),
    controller.audit,
  );
  router.get(
    '/admin/users',
    authenticate,
    authorize('admin'),
    validate(listUsersSchema, 'query'),
    controller.list,
  );
  router.patch(
    '/admin/users/:userId/status',
    authenticate,
    authorize('admin'),
    validate(userParams, 'params'),
    validate(z.strictObject({}), 'query'),
    validate(
      z.object({
        'idempotency-key': z
          .uuidv4()
          .transform((v) => v.toLowerCase())
          .optional(),
      }),
      'headers',
    ),
    validate(statusSchema),
    controller.changeStatus,
  );
  return router;
}
