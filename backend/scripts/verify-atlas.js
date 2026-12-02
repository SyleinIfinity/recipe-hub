import { publicDemoPassword } from './recipe-hub-seed.mjs';
import { parseEnv } from '../src/config/env.js';
import { createEmailProvider } from '../src/integrations/email-provider.js';
import { createSessionModel } from '../src/modules/auth/auth-session.model.js';
import { createTokenModel } from '../src/modules/auth/auth-token.model.js';
import { createBookmarkModel } from '../src/modules/bookmarks/bookmark.model.js';
import { createCategoryModel } from '../src/modules/categories/category.model.js';
import { collectionModel } from '../src/modules/collections/collection.model.js';
import { createCommentModel } from '../src/modules/comments/comment.model.js';
import { createFavoriteModel } from '../src/modules/favorites/favorite.model.js';
import { createIngredientModel } from '../src/modules/ingredients/ingredient.model.js';
import { createMediaAssetModel } from '../src/modules/media/media-asset.model.js';
import { createRecipeModel } from '../src/modules/recipes/recipe.model.js';
import { createReportModel } from '../src/modules/reports/report.model.js';
import { createReviewModel } from '../src/modules/reviews/review.model.js';
import { createAuditLogModel } from '../src/modules/users/audit-log.model.js';
import { createUserModel } from '../src/modules/users/user.model.js';
import { networkModels } from '../src/modules/network/network.models.js';
import { cookingModels } from '../src/modules/cooking/cooking.models.js';
import { feedbackModel } from '../src/modules/recommendations/recommendations.js';
import { createDatabase } from '../src/config/database.js';
import { isDeploymentAtlas, readAtlasIdentity } from '../src/config/atlas.js';
import { verifyPassword } from '../src/modules/auth/password.js';
import { pathToFileURL } from 'node:url';

export async function inspectDeployment(db) {
  const connection = db.connection;
  if (!(await db.isReady())) throw new Error('readiness');
  const { dedicated, scoped } = await readAtlasIdentity(connection.db);
  for (const factory of [
    createSessionModel,
    createTokenModel,
    createBookmarkModel,
    createCategoryModel,
    collectionModel,
    createCommentModel,
    createFavoriteModel,
    createIngredientModel,
    createMediaAssetModel,
    createRecipeModel,
    createReportModel,
    createReviewModel,
    createAuditLogModel,
    createUserModel,
    networkModels,
    cookingModels,
    feedbackModel,
  ])
    factory(connection);
  const missingIndexes = {};
  for (const model of Object.values(connection.models)) {
    // diffIndexes reads metadata. Never sync, drop or create indexes here.
    const { toCreate } = await model.diffIndexes();
    if (toCreate.length)
      missingIndexes[model.collection.name] = toCreate.length;
  }
  const User = connection.models.User;
  const activeAdminCount = await User.countDocuments({
    role: 'admin',
    status: 'active',
  });
  let sharedDemoPassword = 0;
  for await (const user of User.find({
    status: 'active',
    $or: [{ email: /^rh\.demo\d{2}@example\.test$/ }, { role: 'admin' }],
  })
    .select('+passwordHash')
    .lean()
    .cursor()) {
    if (await verifyPassword(user.passwordHash, publicDemoPassword))
      sharedDemoPassword++;
  }
  return {
    dedicated,
    scoped,
    ready: true,
    models: Object.keys(connection.models).length,
    missingIndexes,
    activeAdminCount,
    sharedDemoPassword,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let db;
  let stage = 'arguments and dedicated URI';
  try {
    const [flag, runId, ...extra] = process.argv.slice(2);
    if (
      flag !== undefined &&
      (flag !== '--notify-support' ||
        extra.length ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(runId || ''))
    )
      throw new Error('arguments');
    if (!isDeploymentAtlas(process.env.MONGODB_URI))
      throw new Error('configuration');
    db = createDatabase({
      NODE_ENV: 'production',
      DB_NAME: 'recipe-hub',
      MONGODB_URI: process.env.MONGODB_URI,
      DB_TIMEOUT_MS: 10000,
    });
    stage =
      'SRV/TLS connection and authentication (check Network Access and cluster status)';
    await db.connect();
    stage = 'database readiness, role, index inventory and account checks';
    const result = await inspectDeployment(db);
    console.log(JSON.stringify(result));
    if (flag === '--notify-support') {
      stage = 'support mail configuration and delivery';
      const provider = createEmailProvider(parseEnv(process.env));
      await provider.sendDeploymentReport(result, runId);
      console.log('Support report accepted by Resend.');
    }
    if (
      !result.dedicated ||
      !result.scoped ||
      !result.activeAdminCount ||
      result.sharedDemoPassword ||
      Object.keys(result.missingIndexes).length
    )
      process.exitCode = 1;
  } catch {
    console.error('Deployment verification incomplete at ' + stage + '.');
    process.exitCode = 1;
  } finally {
    await db?.close();
  }
}
