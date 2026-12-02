import { reviewBody, socialQuery } from '../social/social.validation.js';
import {
  oid,
  activeActor,
  visibleReviews,
  ratingSummaryStages,
  emptyRating,
  publicInteractions,
  pageFacet,
  pageResult,
  fail,
} from '../social/social.policy.js';
export function createReviewService({ Review, Recipe, User, publication }) {
  return {
    async own(actor, id) {
      const userId = await activeActor(User, actor);
      const row = await publicInteractions(
        { Recipe, User },
        id,
        Review.collection.name,
        [
          { $match: { userId, recipeId: oid(id) } },
          { $project: { status: 1, deletedAt: 1, rating: 1, content: 1 } },
        ],
      );
      if (!row) return { state: 'none' };
      if (row.status !== 'visible') return { state: 'restricted' };
      if (row.deletedAt) return { state: 'deleted' };
      return { state: 'active', rating: row.rating, content: row.content };
    },
    async put(actor, id, raw) {
      const userId = await activeActor(User, actor),
        input = reviewBody.parse(raw),
        recipe = await publication.isPublic(oid(id));
      if (!recipe) fail(404, 'RECIPE_NOT_FOUND', 'Recipe not found');
      if (String(recipe.authorId) === String(userId))
        fail(422, 'SELF_REVIEW', 'Cannot review your own recipe');
      let result;
      for (let attempt = 0; attempt < 2; attempt++)
        try {
          result = await Review.findOneAndUpdate(
            {
              userId,
              recipeId: id,
              status: 'visible',
              moderationIntent: null,
              adminDeletedAt: null,
            },
            {
              $set: {
                rating: input.rating,
                content: input.content,
                deletedAt: null,
              },
              $inc: { version: 1 },
              $setOnInsert: { userId, recipeId: id, status: 'visible' },
            },
            {
              upsert: true,
              returnDocument: 'after',
              includeResultMetadata: true,
              runValidators: true,
            },
          );
          break;
        } catch (err) {
          if (err.code !== 11000) throw err;
          const prior = await Review.findOne({ userId, recipeId: id }).select(
            '+moderationIntent',
          );
          if (prior?.moderationIntent)
            fail(
              409,
              'MODERATION_PENDING',
              'Review decision needs reconciliation',
            );
          if (prior?.status === 'hidden')
            fail(409, 'REVIEW_HIDDEN', 'Hidden review cannot be edited');
          if (attempt === 1)
            fail(
              409,
              'REVIEW_CONFLICT',
              'Concurrent review change; retry the same PUT',
            );
        }
      return {
        row: {
          ...result.value.toObject(),
          publicAuthor: { _id: userId, displayName: actor.user.displayName },
        },
        created: !result.lastErrorObject.updatedExisting,
      };
    },
    async remove(actor, id) {
      const userId = await activeActor(User, actor);
      const result = await Review.updateOne(
        {
          userId,
          moderationIntent: null,
          adminDeletedAt: null,
          recipeId: id,
          deletedAt: null,
        },
        { $set: { deletedAt: new Date() }, $inc: { version: 1 } },
      );
      if (
        !result.matchedCount &&
        (await Review.exists({
          userId,
          recipeId: id,
          moderationIntent: { $ne: null },
        }))
      )
        fail(409, 'MODERATION_PENDING', 'Review decision needs reconciliation');
    },
    async list(id, raw) {
      const query = socialQuery.parse(raw);
      const result = await publicInteractions(
        { Recipe, User },
        id,
        Review.collection.name,
        [
          { $match: { recipeId: oid(id) } },
          ...visibleReviews(User),
          ...pageFacet(query, {
            summary: ratingSummaryStages(),
            stars: [{ $group: { _id: '$rating', count: { $sum: 1 } } }],
          }),
        ],
      );
      const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      for (const { _id, count } of result.stars) distribution[_id] = count;
      return {
        distribution,
        ...pageResult(result, query),
        summary: result.summary[0] ?? emptyRating,
      };
    },
  };
}
