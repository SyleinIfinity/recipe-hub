import { recommendationRoutes } from '../recommendations/recommendations.js';
import { cookingRoutes } from '../cooking/cooking.routes.js';
import { collectionRoutes } from '../collections/collection.routes.js';
import { networkRoutes } from '../network/network.routes.js';
import { activityQuery } from '../admin/dashboard.js';
import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { authorize } from '../../middleware/authenticate.js';
import {
  reviewBody,
  commentBody,
  commentPatch,
  reportBody,
  socialQuery,
  commentQuery,
  reportQuery,
  recipeParams,
  commentParams,
  reportParams,
  reviewModerationBody,
  reviewParams,
  adminReviewQuery,
  adminRecipesQuery,
  recipeModerationBody,
  commentModerationBody,
  resolutionBody,
  keyHeaders,
  noQuery,
  noBody,
} from './social.validation.js';
export function socialRoutes(controller, requireAuth, security) {
  const router = Router(),
    admin = [requireAuth, authorize('admin')],
    writeLimit = security.limit(security.socialRateLimit ?? 120);
  const params = (schema) => validate(schema, 'params'),
    query = (schema) => validate(schema, 'query'),
    body = (schema) => validate(schema),
    key = validate(keyHeaders, 'headers');
  cookingRoutes(router, controller.cooking, requireAuth, writeLimit);
  recommendationRoutes(
    router,
    controller.recommendations,
    requireAuth,
    writeLimit,
  );
  collectionRoutes(router, controller.collections, requireAuth, writeLimit);
  networkRoutes(router, controller.network, requireAuth, writeLimit);
  router.get(
    '/recipes/:recipeId/reviews',
    params(recipeParams),
    query(socialQuery),
    controller.listReviews,
  );
  router.get(
    '/recipes/:recipeId/my-review',
    requireAuth,
    params(recipeParams),
    query(noQuery),
    controller.ownReview,
  );
  router.put(
    '/recipes/:recipeId/my-review',
    requireAuth,
    writeLimit,
    params(recipeParams),
    query(noQuery),
    body(reviewBody),
    controller.putReview,
  );
  router.delete(
    '/recipes/:recipeId/my-review',
    requireAuth,
    params(recipeParams),
    query(noQuery),
    body(noBody),
    controller.deleteReview,
  );
  router.get(
    '/recipes/:recipeId/comments',
    params(recipeParams),
    query(commentQuery),
    controller.listComments,
  );
  router.post(
    '/recipes/:recipeId/comments',
    requireAuth,
    writeLimit,
    params(recipeParams),
    query(noQuery),
    key,
    body(commentBody),
    controller.createComment,
  );
  router.get(
    '/comments/:commentId',
    params(commentParams),
    query(noQuery),
    controller.readComment,
  );
  router.patch(
    '/comments/:commentId',
    requireAuth,
    writeLimit,
    params(commentParams),
    query(noQuery),
    body(commentPatch),
    controller.patchComment,
  );
  router.delete(
    '/comments/:commentId',
    requireAuth,
    params(commentParams),
    query(noQuery),
    body(noBody),
    controller.deleteComment,
  );
  router.post(
    '/reports',
    requireAuth,
    writeLimit,
    query(noQuery),
    validate(keyHeaders.partial(), 'headers'),
    body(reportBody),
    controller.createReport,
  );
  router.get(
    '/admin/reports',
    ...admin,
    query(reportQuery),
    controller.listReports,
  );
  router.patch(
    '/admin/reports/:reportId/resolve',
    ...admin,
    params(reportParams),
    query(noQuery),
    key,
    body(resolutionBody),
    controller.resolveReport,
  );
  router.get(
    '/admin/dashboard/summary',
    ...admin,
    query(noQuery),
    controller.dashboardSummary,
  );
  router.get(
    '/admin/dashboard/activity',
    ...admin,
    query(activityQuery),
    controller.dashboardActivity,
  );
  router.get(
    '/admin/recipes',
    ...admin,
    query(adminRecipesQuery),
    controller.listAdminRecipes,
  );
  router.get(
    '/admin/reviews',
    ...admin,
    query(adminReviewQuery),
    controller.listAdminReviews,
  );
  router.patch(
    '/admin/reviews/:reviewId/moderation',
    ...admin,
    writeLimit,
    params(reviewParams),
    query(noQuery),
    key,
    body(reviewModerationBody),
    controller.moderateReview,
  );
  router.patch(
    '/admin/recipes/:recipeId/moderation',
    ...admin,
    writeLimit,
    params(recipeParams),
    query(noQuery),
    key,
    body(recipeModerationBody),
    controller.moderateRecipe,
  );
  router.patch(
    '/admin/comments/:commentId/moderation',
    ...admin,
    params(commentParams),
    query(noQuery),
    key,
    body(commentModerationBody),
    controller.moderateComment,
  );
  return router;
}
