import { boundedAggregate } from '../../shared/aggregate.js';
import { publicRecipePipeline } from '../recipes/recipe-visibility.js';
import { publicCardProjection } from '../recipes/search.service.js';
import { publicRecipeCardDTO } from '../recipes/recipe.dto.js';
import { publicAuthorDto } from '../users/user.dto.js';
import {
  activeActor,
  activeAuthorPipeline,
  commentVisibilityPipeline,
  fail,
  oid,
  pageFacet,
  pageResult,
} from '../social/social.policy.js';
import { interactionSummaryStages } from '../social/interaction-summary.js';
import { notificationWorker } from './notification-worker.js';

export function createNetwork(models) {
  const { User, Recipe, Follow, Notification, Comment, Report } = models;
  const worker = notificationWorker(models);
  async function target(id) {
    if (!(await User.exists({ _id: id, status: 'active' })))
      fail(404, 'USER_NOT_FOUND', 'Profile unavailable');
  }
  function relationStages(id, direction) {
    const incoming = direction === 'followers';
    return [
      { $match: { [incoming ? 'followingId' : 'followerId']: oid(id) } },
      ...activeAuthorPipeline(User, incoming ? 'followerId' : 'followingId'),
    ];
  }
  async function people(id, direction, query) {
    await target(id);
    const [result] = await boundedAggregate(Follow, [
      ...relationStages(id, direction),
      ...pageFacet({ ...query, sort: '-createdAt' }),
    ]);
    const { rows, meta } = pageResult(result, query);
    return { rows: rows.map((row) => publicAuthorDto(row.publicAuthor)), meta };
  }
  async function noticeLinks(rows) {
    const ids = (type) =>
      rows.filter((row) => type.includes(row.type)).map((row) => row.targetId);
    const authors = await User.find({
      _id: { $in: ids(['follow']) },
      status: 'active',
    })
      .select('_id')
      .lean();
    const comments = await boundedAggregate(Comment, [
      ...commentVisibilityPipeline(User, {
        _id: { $in: ids(['comment', 'reply']) },
      }),
      { $project: { recipeId: 1 } },
    ]);
    const recipes = await boundedAggregate(Recipe, [
      ...publicRecipePipeline(User, {
        _id: {
          $in: [
            ...ids(['publication']),
            ...comments.map((row) => row.recipeId),
          ],
        },
      }),
      { $project: { slug: 1 } },
    ]);
    const links = new Map(
      authors.map((u) => ['follow:' + u._id, '/users/' + u._id]),
    );
    const slugs = new Map(
      recipes.map((r) => [String(r._id), '/recipes/' + r.slug]),
    );
    for (const recipe of recipes)
      links.set('publication:' + recipe._id, slugs.get(String(recipe._id)));
    for (const comment of comments) {
      const href = slugs.get(String(comment.recipeId));
      if (href)
        for (const type of ['comment', 'reply'])
          links.set(type + ':' + comment._id, href);
    }
    return links;
  }
  return {
    worker,
    people,
    async summary(id) {
      await target(id);
      const [followers, following] = await Promise.all(
        ['followers', 'following'].map(async (direction) => {
          const [row] = await boundedAggregate(Follow, [
            ...relationStages(id, direction),
            { $count: 'total' },
          ]);
          return row?.total ?? 0;
        }),
      );
      return { followers, following };
    },
    async membership(actor, id) {
      const followerId = await activeActor(User, actor);
      await target(id);
      return {
        following: Boolean(
          await Follow.exists({ followerId, followingId: id }),
        ),
      };
    },
    async set(actor, id, following) {
      const followerId = await activeActor(User, actor),
        filter = { followerId, followingId: oid(id) };
      if (following) {
        await target(id);
        if (String(followerId) === id)
          fail(422, 'SELF_FOLLOW', 'Cannot follow yourself');
        try {
          await Follow.updateOne(
            filter,
            {
              $setOnInsert: {
                ...filter,
                createdAt: new Date(),
                notificationDueAt: new Date(),
              },
            },
            { upsert: true },
          );
        } catch (err) {
          if (err.code !== 11000 || !(await Follow.exists(filter))) throw err;
        }
      } else {
        const prior = await Follow.findOne(filter)
          .select('+notificationDueAt')
          .lean();
        if (prior?.notificationDueAt) {
          try {
            await worker.finishFollow(prior);
          } catch {
            fail(
              503,
              'FOLLOW_PENDING',
              'Retry removal after notification reconciliation',
            );
          }
        }
        if (prior) {
          const removed = await Follow.deleteOne({
            _id: prior._id,
            notificationDueAt: null,
          });
          if (
            !removed.deletedCount &&
            (await Follow.exists({ _id: prior._id }))
          )
            fail(503, 'FOLLOW_PENDING', 'Notification reconciliation pending');
        }
      }
      return { following };
    },
    async feed(actor, query) {
      const followerId = await activeActor(User, actor);
      const [first, ...author] = publicRecipePipeline(User);
      const [result] = await boundedAggregate(Recipe, [
        first,
        { $sort: { publishedAt: -1, _id: -1 } },
        {
          $lookup: {
            from: Follow.collection.name,
            localField: 'authorId',
            foreignField: 'followingId',
            pipeline: [
              { $match: { followerId } },
              { $limit: 1 },
              { $project: { _id: 1 } },
            ],
            as: 'relationship',
          },
        },
        { $match: { 'relationship.0': { $exists: true } } },
        ...author,
        { $project: publicCardProjection },
        {
          $facet: {
            rows: [
              { $skip: (query.page - 1) * query.limit },
              { $limit: query.limit },
              ...interactionSummaryStages(User),
            ],
            count: [{ $count: 'total' }],
          },
        },
      ]);
      const { rows, meta } = pageResult(result, query);
      return { rows: rows.map(publicRecipeCardDTO), meta };
    },
    async notices(actor, query) {
      const recipientId = await activeActor(User, actor);
      const cutoff = new Date();
      const filter = {
        recipientId,
        ...(query.status === 'unread'
          ? { readAt: null }
          : query.status === 'read'
            ? { readAt: { $type: 'date' } }
            : {}),
      };
      const [result] = await boundedAggregate(Notification, [
        { $match: filter },
        ...pageFacet({ ...query, sort: '-createdAt' }),
      ]);
      const { rows, meta } = pageResult(result, query),
        links = await noticeLinks(rows);
      const reports = await Report.find({
        _id: {
          $in: rows.filter((r) => r.type === 'report').map((r) => r.targetId),
        },
        reporterId: recipientId,
        status: { $in: ['resolved', 'rejected'] },
      })
        .select('status')
        .lean();
      const outcomes = new Map(reports.map((r) => [String(r._id), r.status]));
      return {
        rows: rows.map((r) => ({
          ...(r.type === 'report' && outcomes.has(String(r.targetId))
            ? { outcome: outcomes.get(String(r.targetId)) }
            : {}),
          notificationId: String(r._id),
          type: r.type,
          createdAt: r.createdAt,
          readAt: r.readAt,
          href: links.get(r.type + ':' + r.targetId) ?? null,
        })),
        meta: { ...meta, cutoff },
      };
    },
    async unread(actor) {
      const recipientId = await activeActor(User, actor);
      return {
        unreadCount: await Notification.countDocuments({
          recipientId,
          readAt: null,
        }).maxTimeMS(3000),
      };
    },
    async read(actor, id) {
      const recipientId = await activeActor(User, actor),
        filter = { recipientId, _id: id };
      const changed = await Notification.updateOne(
        { ...filter, readAt: null },
        { $set: { readAt: new Date() } },
      );
      if (!changed.matchedCount && !(await Notification.exists(filter)))
        fail(404, 'NOTIFICATION_NOT_FOUND', 'Notification unavailable');
    },
    async readAll(actor, cutoff) {
      const recipientId = await activeActor(User, actor),
        now = new Date();
      if (+new Date(cutoff) > +now)
        fail(422, 'INVALID_CUTOFF', 'Cutoff must not be in the future');
      await Notification.updateMany(
        { recipientId, readAt: null, createdAt: { $lt: new Date(cutoff) } },
        { $set: { readAt: now } },
      ).maxTimeMS(3000);
    },
  };
}
