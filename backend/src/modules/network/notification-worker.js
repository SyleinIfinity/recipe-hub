import { boundedAggregate } from '../../shared/aggregate.js';
import { publicRecipePipeline } from '../recipes/recipe-visibility.js';

const batchSize = 40;
const settingFor = {
  follow: 'follows',
  publication: 'recipes',
  comment: 'comments',
  reply: 'comments',
};
export function notificationWorker({
  Follow,
  Notification,
  Recipe,
  Comment,
  Report,
  User,
  comments,
}) {
  async function deliver(type, sourceId, actorId, recipientIds, targetId) {
    const recipients = recipientIds.filter(
      (id) => String(id) !== String(actorId),
    );
    if (!recipients.length) return;
    if (actorId && !(await User.exists({ _id: actorId, status: 'active' })))
      return;
    const group = settingFor[type];
    const allowed = await User.find({
      _id: { $in: recipients },
      status: 'active',
      ...(group
        ? { ['preferences.notificationSettings.' + group]: { $ne: false } }
        : {}),
    })
      .select('_id')
      .lean();
    const eventKey = type + ':' + sourceId;
    const createdAt = new Date();
    for (const recipient of allowed) {
      const filter = { recipientId: recipient._id, eventKey };
      try {
        await Notification.updateOne(
          filter,
          {
            $setOnInsert: {
              ...filter,
              type,
              targetId,
              actorId,
              createdAt,
              readAt: null,
            },
          },
          { upsert: true },
        );
      } catch (e) {
        if (e.code !== 11000 || !(await Notification.exists(filter))) throw e;
      }
    }
  }
  async function processSource(Model, row) {
    const filter = { _id: row._id, notificationDueAt: row.notificationDueAt };
    let nextCursor = null;
    if (Model === Follow) {
      await deliver(
        'follow',
        row._id,
        row.followerId,
        [row.followingId],
        row.followerId,
      );
    } else if (Model === Recipe) {
      filter.notificationCursor = row.notificationCursor ?? null;
      const [recipe] = await boundedAggregate(Recipe, [
        ...publicRecipePipeline(User, { _id: row._id }),
        { $project: { authorId: 1, publishedAt: 1 } },
      ]);
      if (recipe) {
        const relations = await Follow.find({
          followingId: recipe.authorId,
          createdAt: { $lte: recipe.publishedAt },
          ...(row.notificationCursor
            ? { _id: { $gt: row.notificationCursor } }
            : {}),
        })
          .sort({ _id: 1 })
          .limit(batchSize)
          .select('followerId')
          .lean();
        await deliver(
          'publication',
          row._id,
          recipe.authorId,
          relations.map((r) => r.followerId),
          row._id,
        );
        if (relations.length === batchSize) nextCursor = relations.at(-1)._id;
      }
    } else if (Model === Comment) {
      const visible = await comments.publicComment(row._id, row.recipeId);
      if (visible) {
        const owner = visible.parentId
          ? await Comment.findById(visible.parentId).select('authorId').lean()
          : await Recipe.findById(visible.recipeId).select('authorId').lean();
        if (owner)
          await deliver(
            visible.parentId ? 'reply' : 'comment',
            row._id,
            row.authorId,
            [owner.authorId],
            row._id,
          );
      }
    } else if (
      row.reviewedBy &&
      String(row.reporterId) !== String(row.reviewedBy)
    ) {
      await deliver('report', row._id, null, [row.reporterId], row._id);
    }
    const update = nextCursor
      ? {
          $set: {
            notificationCursor: nextCursor,
            notificationDueAt: new Date(),
          },
        }
      : {
          $unset: {
            notificationDueAt: 1,
            ...(Model === Recipe ? { notificationCursor: 1 } : {}),
          },
        };
    await Model.updateOne(filter, update, { timestamps: false });
  }
  async function runOnce({ limit = 10 } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new RangeError('Invalid batch limit');
    let failed = 0;
    for (const Model of [Follow, Recipe, Comment, Report]) {
      const rows = await Model.find({
        notificationDueAt: { $lte: new Date(), $type: 'date' },
      })
        .sort({ notificationDueAt: 1, _id: 1 })
        .limit(limit)
        .select(
          '_id authorId recipeId followerId followingId reporterId reviewedBy +notificationDueAt ' +
            (Model === Recipe ? '+notificationCursor' : ''),
        )
        .lean();
      for (const row of rows) {
        try {
          await processSource(Model, row);
        } catch {
          failed++;
          await Model.updateOne(
            {
              _id: row._id,
              notificationDueAt: row.notificationDueAt,
              ...(Model === Recipe
                ? { notificationCursor: row.notificationCursor ?? null }
                : {}),
            },
            { $set: { notificationDueAt: new Date(Date.now() + 30000) } },
            { timestamps: false },
          );
        }
      }
    }
    return { failed };
  }
  return { runOnce, finishFollow: (row) => processSource(Follow, row) };
}
