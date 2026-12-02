import { z } from 'zod';
import { boundedAggregate } from '../../shared/aggregate.js';
import { publicRecipePipeline } from '../recipes/recipe-visibility.js';
import {
  activeActor,
  commentVisibilityPipeline,
  visibleReviews,
} from '../social/social.policy.js';

export const activityQuery = z
  .strictObject({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
    granularity: z.enum(['day', 'week', 'month']).default('day'),
    timezone: z
      .string()
      .min(1)
      .max(64)
      .refine((value) => {
        // MongoDB accepts IANA zones and UTC. Do not accept Intl-only offset syntax.
        if (!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/.test(value)) return false;
        try {
          new Intl.DateTimeFormat('en', { timeZone: value });
          return true;
        } catch {
          return false;
        }
      })
      .transform(
        (value) =>
          new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions()
            .timeZone,
      )
      .default('UTC'),
  })
  .refine((q) => {
    const span = Date.parse(q.to) - Date.parse(q.from);
    return span > 0 && span <= 366 * 86400000;
  }, 'Use a positive range of up to 366 days');

const countIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
async function totals(Model, fields, stages = []) {
  const [row] = await boundedAggregate(Model, [
    ...stages,
    { $group: { _id: null, ...fields } },
  ]);
  return Object.fromEntries(
    Object.keys(fields).map((key) => [key, row?.[key] ?? 0]),
  );
}
const statusCount = (value) => countIf({ $eq: ['$status', value] });

export function createDashboard({
  User,
  Recipe,
  Category,
  Ingredient,
  Favorite,
  Bookmark,
  Comment,
  Review,
  Report,
  AuditLog,
}) {
  const readableRecipe = [
    {
      $lookup: {
        from: Recipe.collection.name,
        localField: 'recipeId',
        foreignField: '_id',
        pipeline: [...publicRecipePipeline(User), { $project: { _id: 1 } }],
        as: 'publicRecipe',
      },
    },
    { $match: { 'publicRecipe.0': { $exists: true } } },
  ];
  async function summary(actor) {
    await activeActor(User, actor, true);
    const generatedAt = new Date();
    const live = { $eq: [{ $ifNull: ['$deletedAt', null] }, null] };
    const catalogTotals = {
      active: countIf('$isActive'),
      inactive: countIf({ $eq: ['$isActive', false] }),
    };
    const [
      users,
      recipes,
      [publicPage],
      reports,
      comment,
      review,
      favorite,
      bookmark,
      categories,
      ingredients,
      audit,
    ] = await Promise.all([
      totals(User, {
        total: { $sum: 1 },
        active: statusCount('active'),
        suspended: statusCount('suspended'),
      }),
      totals(
        Recipe,
        {
          total: { $sum: 1 },
          draft: countIf({ $and: [live, { $eq: ['$status', 'draft'] }] }),
          published: countIf({
            $and: [live, { $eq: ['$status', 'published'] }],
          }),
          hidden: countIf({
            $and: [live, { $eq: ['$moderationStatus', 'hidden'] }],
          }),
          deleted: countIf({ $not: [live] }),
        },
        [{ $match: { creationState: 'complete' } }],
      ),
      boundedAggregate(Recipe, [
        ...publicRecipePipeline(User),
        {
          $facet: {
            count: [{ $count: 'value' }],
            categories: [
              { $group: { _id: '$categoryId', count: { $sum: 1 } } },
              { $sort: { count: -1, _id: 1 } },
              { $limit: 20 },
              {
                $lookup: {
                  from: Category.collection.name,
                  localField: '_id',
                  foreignField: '_id',
                  pipeline: [{ $project: { name: 1 } }],
                  as: 'category',
                },
              },
              {
                $project: {
                  _id: 0,
                  categoryId: '$_id',
                  name: { $ifNull: [{ $first: '$category.name' }, null] },
                  count: 1,
                },
              },
            ],
          },
        },
      ]),
      totals(Report, {
        pending: statusCount('pending'),
        resolved: statusCount('resolved'),
        rejected: statusCount('rejected'),
        processing: countIf({
          $and: [
            { $eq: ['$status', 'pending'] },
            { $ne: [{ $ifNull: ['$decisionIntent', null] }, null] },
          ],
        }),
      }),
      totals(Comment, { visibleComments: { $sum: 1 } }, [
        ...commentVisibilityPipeline(User),
        ...readableRecipe,
      ]),
      totals(Review, { visibleReviews: { $sum: 1 } }, [
        ...visibleReviews(User),
        ...readableRecipe,
      ]),
      totals(Favorite, { favorites: { $sum: 1 } }),
      totals(Bookmark, { bookmarks: { $sum: 1 } }),
      totals(Category, catalogTotals),
      totals(Ingredient, catalogTotals),
      totals(AuditLog, {
        pendingRecovery: countIf({
          $eq: [{ $ifNull: ['$reconciledAt', null] }, null],
        }),
        recentDecisions: countIf({
          $gte: ['$createdAt', new Date(+generatedAt - 7 * 86400000)],
        }),
      }),
    ]);
    return {
      generatedAt,
      users,
      recipes: { ...recipes, public: publicPage.count[0]?.value ?? 0 },
      reports,
      community: { ...comment, ...review, ...favorite, ...bookmark },
      catalog: { categories, ingredients },
      audit,
      topCategories: publicPage.categories,
    };
  }

  async function activity(actor, query) {
    await activeActor(User, actor, true);
    const { from, to, timezone, granularity } = query;
    const events = [
      ['registrations', User, 'createdAt'],
      ['publications', Recipe, 'publishedAt'],
      ['reportsCreated', Report, 'createdAt'],
      ['reportsReviewed', Report, 'reviewedAt'],
      ['decisions', AuditLog, 'createdAt'],
    ];
    const series = await Promise.all(
      events.map(([, Model, field]) =>
        boundedAggregate(Model, [
          { $match: { [field]: { $gte: new Date(from), $lt: new Date(to) } } },
          {
            $group: {
              _id: {
                $dateTrunc: {
                  date: '$' + field,
                  unit: granularity,
                  timezone,
                  ...(granularity === 'week' ? { startOfWeek: 'monday' } : {}),
                },
              },
              count: { $sum: 1 },
            },
          },
        ]),
      ),
    );
    const buckets = new Map();
    for (let i = 0; i < events.length; i++)
      for (const row of series[i]) {
        const date = row._id.toISOString();
        if (!buckets.has(date))
          buckets.set(date, {
            start: date,
            registrations: 0,
            publications: 0,
            reportsCreated: 0,
            reportsReviewed: 0,
            decisions: 0,
          });
        buckets.get(date)[events[i][0]] = row.count;
      }
    return {
      from,
      to,
      timezone,
      granularity,
      buckets: [...buckets.values()].sort((a, b) =>
        a.start.localeCompare(b.start),
      ),
    };
  }
  return { summary, activity };
}
