import { networkModels } from '../network/network.models.js';
import { createNetwork } from '../network/network.service.js';
import { createDashboard } from '../admin/dashboard.js';
import { createReviewModel } from '../reviews/review.model.js';
import { createCommentModel } from '../comments/comment.model.js';
import { createReportModel } from '../reports/report.model.js';
import { createReviewService } from '../reviews/review.service.js';
import { createCommentService } from '../comments/comment.service.js';
import { createReportService } from '../reports/report.service.js';
import { createModerationService } from '../moderation/moderation.service.js';
import { createSocialController } from './social.controller.js';
import { socialRoutes } from './social.routes.js';
import { authenticate } from '../../middleware/authenticate.js';
export async function createSocial({
  connection,
  identity,
  catalog,
  Favorite,
  Bookmark,
  Recipe,
  publication,
}) {
  const Review = createReviewModel(connection),
    Comment = createCommentModel(connection),
    Report = createReportModel(connection);
  const { Follow, Notification } = networkModels(connection);
  await Promise.all([
    Follow.createIndexes(),
    Notification.createIndexes(),
    Review.createIndexes(),
    Comment.createIndexes(),
    Report.createIndexes(),
  ]);
  const shared = {
    Recipe,
    User: identity.models.User,
    Review,
    Comment,
    Report,
    publication,
  };
  const reviews = createReviewService(shared),
    comments = createCommentService(shared),
    reports = createReportService({ ...shared, comments }),
    moderation = createModerationService({
      ...shared,
      AuditLog: identity.models.AuditLog,
    });
  const dashboard = createDashboard({
    ...shared,
    ...catalog.models,
    Favorite,
    Bookmark,
    AuditLog: identity.models.AuditLog,
  });
  const network = createNetwork({ ...shared, Follow, Notification, comments });
  const services = {
    network,
    reviews,
    comments,
    reports,
    moderation,
    dashboard,
  };
  return {
    ...services,
    models: { Review, Comment, Report, Follow, Notification },
    router: socialRoutes(
      createSocialController(services),
      authenticate(identity.sessions, identity.security.sessionCookie),
      identity.security,
    ),
  };
}
