import { localExplainer } from './explanation.js';
import { Schema } from 'mongoose';
import { z } from 'zod';
import { lookupName } from '../../shared/catalog-normalization.js';
import { boundedAggregate } from '../../shared/aggregate.js';
import { publicRecipePipeline } from '../recipes/recipe-visibility.js';
import { publicCardProjection } from '../recipes/search.service.js';
import { publicRecipeCardDTO } from '../recipes/recipe.dto.js';
import { interactionSummaryStages } from '../social/interaction-summary.js';
import { oid, fail, pageFacet, pageResult } from '../social/social.policy.js';
import { validate } from '../../middleware/validate.js';
import {
  socialId,
  plainText,
  noQuery,
  noBody,
} from '../social/social.validation.js';
import { paginationFields } from '../recipes/search.validation.js';
import { dietaryTags } from '../users/user.model.js';
const number = (max) =>
  z
    .string()
    .regex(/^(0|[1-9][0-9]*)$/)
    .transform(Number)
    .pipe(z.number().int().max(max));
const csv = (schema, max) =>
  z
    .string()
    .max(1500)
    .transform((v) => v.split(',').map((s) => s.trim()))
    .pipe(z.array(schema).min(1).max(max));
export const recommendationQuery = z.strictObject({
  explain: z.literal('1').optional(),
  pantry: csv(plainText(100), 15).optional(),
  categoryId: socialId.optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  maxPrepMinutes: number(1440).optional(),
  maxTotalMinutes: number(2880).optional(),
  dietary: csv(z.enum(dietaryTags), 6).optional(),
  excluded: csv(socialId, 15).optional(),
  limit: number(24).pipe(z.number().min(1)).default(12),
});
export const feedbackBody = z.strictObject({
  feedback: z.enum(['positive', 'not_interested']),
});
export function feedbackModel(connection) {
  const schema = new Schema(
    {
      userId: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        immutable: true,
      },
      recipeId: {
        type: Schema.Types.ObjectId,
        ref: 'Recipe',
        required: true,
        immutable: true,
      },
      feedback: {
        type: String,
        enum: ['positive', 'not_interested'],
        required: true,
      },
    },
    {
      collection: 'recommendation_feedback',
      timestamps: true,
      strict: 'throw',
      versionKey: false,
    },
  );
  schema.index({ userId: 1, recipeId: 1 }, { unique: true });
  schema.index({ userId: 1, createdAt: -1, _id: -1 });
  return (
    connection.models.RecommendationFeedback ||
    connection.model('RecommendationFeedback', schema)
  );
}
async function preferredCategories({ Favorite, Recipe, User }, userId) {
  const rows = await boundedAggregate(Favorite, [
    { $match: { userId } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 40 },
    {
      $lookup: {
        from: Recipe.collection.name,
        localField: 'recipeId',
        foreignField: '_id',
        pipeline: [
          ...publicRecipePipeline(User),
          { $project: { categoryId: 1 } },
        ],
        as: 'recipe',
      },
    },
    { $unwind: '$recipe' },
    { $group: { _id: '$recipe.categoryId' } },
  ]);
  return new Set(rows.map((r) => String(r._id)));
}
function rankDiverse(candidates, limit) {
  // Compare the entire remaining pool for each position; retain recency/ID order for equal scores.
  const authors = new Map(),
    categories = new Map(),
    selected = [];
  while (candidates.length && selected.length < limit) {
    let best = -Infinity,
      at = 0;
    for (const [i, row] of candidates.entries()) {
      const score =
        row.score -
        0.2 * (authors.get(row.recipe.author.id) ?? 0) -
        0.1 * (categories.get(row.recipe.categoryId) ?? 0);
      if (score > best) {
        best = score;
        at = i;
      }
    }
    const [row] = candidates.splice(at, 1),
      { recipe } = row;
    authors.set(recipe.author.id, (authors.get(recipe.author.id) ?? 0) + 1);
    categories.set(
      recipe.categoryId,
      (categories.get(recipe.categoryId) ?? 0) + 1,
    );
    const { score, ...dto } = row;
    void score;
    selected.push(dto);
  }
  return selected;
}
export function recommendationService(models) {
  const { Recipe, User, Ingredient, Feedback, publication } = models;
  const explain = localExplainer(models.explanationModel);
  return {
    async list(actor, q) {
      const prefs = actor?.user.preferences,
        consent = prefs?.recommendationOptIn === true;
      const prep = [q.maxPrepMinutes, prefs?.maxPrepMinutes].filter(
        (v) => v != null,
      );
      const dietary = [
        ...new Set([...(q.dietary ?? []), ...(prefs?.dietaryTags ?? [])]),
      ];
      const excluded = new Set([
        ...(q.excluded ?? []),
        ...(prefs?.excludedIngredientIds ?? []).map(String),
      ]);
      const filter = {
        ...(q.categoryId ? { categoryId: oid(q.categoryId) } : {}),
        ...(q.difficulty ? { difficulty: q.difficulty } : {}),
        ...(prep.length
          ? { prepMinutes: { $gte: 0, $lte: Math.min(...prep) } }
          : {}),
        ...(q.maxTotalMinutes != null
          ? { totalMinutes: { $gte: 0, $lte: q.maxTotalMinutes } }
          : {}),
        ...(dietary.length ? { tags: { $all: dietary } } : {}),
      };
      const [match, ...author] = publicRecipePipeline(User, filter);
      const rows = await boundedAggregate(Recipe, [
        match,
        { $sort: { publishedAt: -1, _id: -1 } },
        ...author,
        { $limit: 80 },
        { $project: { ...publicCardProjection, ingredients: 1 } },
        ...interactionSummaryStages(User),
      ]);
      const pantry = (q.pantry ?? []).map(lookupName);
      const keys = [
        ...new Set([
          ...pantry,
          ...rows.flatMap((r) =>
            r.ingredients
              .filter((i) => !i.ingredientId)
              .map((i) => lookupName(i.name)),
          ),
        ]),
      ];
      const catalog = keys.length
        ? await boundedAggregate(Ingredient, [
            { $match: { lookupKeys: { $in: keys } } },
            {
              $project: {
                lookupKeys: {
                  $setIntersection: ['$lookupKeys', { $literal: keys }],
                },
              },
            },
          ])
        : [];
      const aliases = new Map();
      for (const row of catalog)
        for (const alias of row.lookupKeys) aliases.set(alias, String(row._id));
      const pantryIds = new Set(
        pantry.map((k) => aliases.get(k) ?? 'text:' + k),
      );
      const [feedback, liked] = consent
        ? await Promise.all([
            Feedback.find({
              userId: actor.user._id,
              recipeId: { $in: rows.map((r) => r._id) },
            })
              .select('recipeId feedback')
              .lean(),
            preferredCategories(models, actor.user._id),
          ])
        : [[], new Set()];
      const signals = new Map(
        feedback.map((f) => [String(f.recipeId), f.feedback]),
      );
      const preferred = new Set(
        consent ? prefs.favoriteCategoryIds.map(String) : [],
      );
      const candidates = [];
      for (const row of rows) {
        const signal = signals.get(String(row._id));
        if (signal === 'not_interested') continue;
        const ingredients = new Map();
        for (const i of row.ingredients) {
          const key = lookupName(i.name);
          ingredients.set(
            i.ingredientId
              ? String(i.ingredientId)
              : (aliases.get(key) ?? 'text:' + key),
            i.name,
          );
        }
        if (
          excluded.size &&
          (!ingredients.size ||
            [...ingredients.keys()].some(
              (k) => excluded.has(k) || k.startsWith('text:'),
            ))
        )
          continue;
        const matched = [],
          missing = [];
        for (const [key, name] of ingredients)
          (pantryIds.has(key) ? matched : missing).push(name);
        if (pantry.length && !matched.length) continue;
        const ratio = ingredients.size ? matched.length / ingredients.size : 0,
          category = String(row.categoryId);
        const { averageRating, ratingCount } = row.ratingSummary;
        const rating = ratingCount
          ? (averageRating / 5) * (ratingCount / (ratingCount + 5))
          : 0;
        const reasons = [];
        if (matched.length)
          reasons.push(
            'Khớp ' +
              matched.length +
              '/' +
              ingredients.size +
              ' loại nguyên liệu trong công thức.',
          );
        if (preferred.has(category))
          reasons.push('Thuộc danh mục bạn đã chọn.');
        if (liked.has(category))
          reasons.push('Cùng danh mục với món bạn đã thích.');
        if (signal === 'positive')
          reasons.push('Bạn đã phản hồi tích cực về món này.');
        if (q.maxTotalMinutes != null || prep.length)
          reasons.push('Nằm trong giới hạn thời gian đã chọn.');
        if (!reasons.length)
          reasons.push('Nằm trong nhóm công thức công khai đăng gần đây.');
        candidates.push({
          recipe: publicRecipeCardDTO(row),
          matchedIngredients: matched,
          missingIngredients: missing,
          matchRatio: ratio,
          reasons,
          feedback: signal ?? null,
          score:
            0.55 * ratio +
            0.15 * Number(preferred.has(category)) +
            0.1 * Number(liked.has(category)) +
            0.1 * Number(signal === 'positive') +
            0.1 * rating,
        });
      }
      const items = rankDiverse(candidates, q.limit);
      if (actor && q.explain && items.length) {
        const text = await explain(items[0].recipe);
        if (text) items[0].reasons.push(text);
      }
      return { personalized: consent, items };
    },
    async set(actor, id, { feedback }) {
      if (!(await publication.isPublic(oid(id))))
        fail(404, 'RECIPE_NOT_FOUND', 'Recipe unavailable');
      const filter = { userId: actor.user._id, recipeId: id };
      try {
        await Feedback.updateOne(
          filter,
          { $set: { feedback } },
          { upsert: true, runValidators: true },
        );
      } catch (error) {
        if (error.code !== 11000) throw error;
        const result = await Feedback.updateOne(filter, { $set: { feedback } });
        if (!result.matchedCount)
          fail(409, 'FEEDBACK_CONFLICT', 'Please review your latest feedback');
      }
      return { recipeId: id, feedback };
    },
    async remove(actor, id) {
      await Feedback.deleteOne({ userId: actor.user._id, recipeId: id });
    },
    async feedback(actor, query) {
      const [page] = await boundedAggregate(Feedback, [
        { $match: { userId: actor.user._id } },
        ...pageFacet({ ...query, sort: '-createdAt' }, {}, [
          {
            $lookup: {
              from: Recipe.collection.name,
              localField: 'recipeId',
              foreignField: '_id',
              pipeline: [
                ...publicRecipePipeline(User),
                { $project: { title: 1 } },
              ],
              as: 'recipe',
            },
          },
        ]),
      ]);
      return {
        ...pageResult(page, query),
        rows: page.rows.map((r) => ({
          recipeId: String(r.recipeId),
          feedback: r.feedback,
          title: r.recipe[0]?.title ?? null,
        })),
      };
    },
  };
}
export function recommendationRoutes(router, service, auth, limit) {
  const cache = (_req, res, next) => {
      res.set('Cache-Control', 'private, no-store');
      next();
    },
    params = validate(z.strictObject({ recipeId: socialId }), 'params'),
    empty = validate(noQuery, 'query');
  const data = (res, body) => res.json({ success: true, data: body });
  const get = async (req, res) =>
    data(res, await service.list(req.actor, req.validated.query));
  router.get(
    '/discovery/recommendations',
    cache,
    limit,
    validate(recommendationQuery, 'query'),
    get,
  );
  router.get(
    '/me/recommendations',
    cache,
    auth,
    limit,
    validate(recommendationQuery, 'query'),
    get,
  );
  const feedback = '/me/recommendation-feedback';
  router.get(
    feedback,
    cache,
    auth,
    validate(z.strictObject(paginationFields), 'query'),
    async (req, res) => {
      const { rows, meta } = await service.feedback(
        req.actor,
        req.validated.query,
      );
      res.json({ success: true, data: rows, meta });
    },
  );
  router.put(
    feedback + '/:recipeId',
    cache,
    auth,
    limit,
    empty,
    params,
    validate(feedbackBody),
    async (req, res) =>
      data(
        res,
        await service.set(
          req.actor,
          req.validated.params.recipeId,
          req.validated.body,
        ),
      ),
  );
  router.delete(
    feedback + '/:recipeId',
    cache,
    auth,
    limit,
    empty,
    params,
    validate(noBody),
    async (req, res) => {
      await service.remove(req.actor, req.validated.params.recipeId);
      res.status(204).end();
    },
  );
}
