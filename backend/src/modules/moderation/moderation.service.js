import { createHash } from 'node:crypto';
import { boundedAggregate } from '../../shared/aggregate.js';
import { escapeRegex } from '../../shared/catalog-normalization.js';
import { publicRecipePipeline } from '../recipes/recipe-visibility.js';
import {
  activeAuthorPipeline,
  activeActor,
  fail,
} from '../social/social.policy.js';
import { moderationReceipt } from '../social/social.dto.js';
const actions = [
  'recipe_moderation',
  'comment_moderation',
  'review_moderation',
  'report_resolution',
];
const same = (a, b) => String(a ?? '') === String(b ?? '');
const uncertain = () =>
  fail(
    503,
    'MODERATION_UNCERTAIN',
    'Decision requires reconciliation; retry with the same Idempotency-Key',
  );
export function createModerationService({
  Recipe,
  Comment,
  Review,
  Report,
  User,
  AuditLog,
}) {
  const models = {
    recipe: Recipe,
    comment: Comment,
    review: Review,
    report: Report,
  };
  const model = (kind) => models[kind];
  const stateField = (kind) =>
    kind === 'recipe' ? 'moderationStatus' : 'status';
  const marker = (kind) =>
    kind === 'report' ? 'decisionIntent' : 'moderationIntent';
  async function auditIntent(data) {
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          action: data.action,
          targetType: data.targetType,
          targetId: String(data.targetId),
          after: data.after,
          plan: data.plan,
          reason: data.reason,
        }),
      )
      .digest('hex');
    let row = await AuditLog.findOne({
      operationKey: data.operationKey,
    }).select('+fingerprint');
    if (!row)
      try {
        row = await AuditLog.create({ ...data, fingerprint });
      } catch (err) {
        if (err.code !== 11000) throw err;
        row = await AuditLog.findOne({
          operationKey: data.operationKey,
        }).select('+fingerprint');
      }
    if (!row || row.fingerprint !== fingerprint)
      fail(409, 'IDEMPOTENCY_CONFLICT', 'Key belongs to a different decision');
    return row;
  }
  async function clearMarker(row) {
    const Model = model(row.targetType),
      field = marker(row.targetType);
    await Model.updateOne(
      { _id: row.targetId, [field]: row._id },
      { $set: { [field]: null } },
      { timestamps: false },
    );
    await AuditLog.updateOne(
      { _id: row._id },
      { $set: { reconciledAt: new Date() } },
    );
  }
  async function conflict(row) {
    // Fences any delayed report claimant before releasing its durable decision.
    if (row.targetType === 'report')
      await Report.updateOne(
        { _id: row.targetId, status: 'pending', decisionIntent: row._id },
        { $set: { decisionIntent: null }, $inc: { version: 1 } },
      );
    await AuditLog.updateOne(
      { _id: row._id, outcome: 'pending' },
      { $set: { outcome: 'conflict', reconciledAt: new Date() } },
    );
    fail(
      409,
      'VERSION_CONFLICT',
      'Target changed; fetch current state before a new decision',
    );
  }
  async function applied(row) {
    await AuditLog.updateOne(
      { _id: row._id, outcome: 'pending' },
      { $set: { outcome: 'applied' } },
    );
    await clearMarker(row);
    return moderationReceipt(row);
  }
  const reviewScope = [
    ...activeAuthorPipeline(User, 'userId'),
    {
      $lookup: {
        from: Recipe.collection.name,
        localField: 'recipeId',
        foreignField: '_id',
        pipeline: [...publicRecipePipeline(User), { $project: { title: 1 } }],
        as: 'publicRecipe',
      },
    },
    { $unwind: '$publicRecipe' },
  ];
  async function canModerateReview(id) {
    const rows = await boundedAggregate(Review, [
      { $match: { _id: id, deletedAt: null } },
      ...reviewScope,
      { $project: { _id: 1 } },
      { $limit: 1 },
    ]);
    return rows.length === 1;
  }
  async function executeTarget(row) {
    const Model = model(row.targetType),
      field = stateField(row.targetType);
    let target = await Model.findById(row.targetId).select('+moderationIntent');
    if (same(target?.moderationIntent, row._id)) return applied(row);
    const review = row.targetType === 'review';
    if (review && !(await canModerateReview(row.targetId))) {
      // Another worker may already have applied this same deletion.
      if (await Model.exists({ _id: row.targetId, moderationIntent: row._id }))
        return applied(row);
      const current = await AuditLog.findById(row._id);
      if (current.outcome === 'applied') return moderationReceipt(current);
      return conflict(row);
    }
    const deletion = row.after.status === 'deleted';
    const changes = {
      [field]: deletion ? 'hidden' : row.after.status,
      moderationIntent: row._id,
    };
    if (!review) changes.moderationReason = row.reason;
    if (deletion) {
      changes.deletedAt = row.createdAt;
      changes.adminDeletedAt = row.createdAt;
      if (row.targetType === 'recipe') {
        changes.coverImageAssetId = null;
        changes['steps.$[].imageAssetId'] = null;
      }
    }
    const result = await Model.findOneAndUpdate(
      {
        _id: row.targetId,
        ...(review && row.plan.expectedVersion === 0
          ? { $or: [{ version: 0 }, { version: { $exists: false } }] }
          : { version: row.plan.expectedVersion }),
        [field]: row.before.status,
        moderationIntent: null,
        deletedAt: null,
        ...(row.targetType === 'recipe'
          ? { creationState: 'complete', publishedAt: { $ne: null } }
          : review
            ? { adminDeletedAt: null }
            : { creationState: 'complete' }),
      },
      {
        $set: changes,
        $inc: { version: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    );
    if (!result) {
      const fresh = await AuditLog.findById(row._id);
      if (fresh.outcome === 'applied') {
        await clearMarker(fresh);
        return moderationReceipt(fresh);
      }
      target = await Model.findById(row.targetId).select('+moderationIntent');
      if (!same(target?.moderationIntent, row._id)) return conflict(row);
    }
    return applied(row);
  }
  async function executeReport(row) {
    let report = await Report.findById(row.targetId).select('+decisionIntent');
    if (!same(report?.decisionIntent, row._id)) {
      const claimed = await Report.findOneAndUpdate(
        {
          _id: row.targetId,
          version: row.plan.expectedVersion,
          status: 'pending',
          decisionIntent: null,
        },
        { $set: { decisionIntent: row._id } },
        { returnDocument: 'after' },
      );
      if (!claimed) {
        const fresh = await AuditLog.findById(row._id);
        if (fresh.outcome === 'applied') {
          await clearMarker(fresh);
          return moderationReceipt(fresh);
        }
        report = await Report.findById(row.targetId).select('+decisionIntent');
        if (!same(report?.decisionIntent, row._id)) return conflict(row);
      } else report = claimed;
    }
    if (report.status === 'pending') {
      if (row.plan.resolutionAction === 'hide') {
        const child = await auditIntent({
          actorId: row.actorId,
          action: `${row.plan.targetType}_moderation`,
          targetType: row.plan.targetType,
          targetId: row.plan.targetId,
          reason: row.reason,
          requestId: row.requestId,
          operationKey: `${row.operationKey}:target`,
          before: {
            status: row.plan.targetStatus,
            version: row.plan.targetVersion,
          },
          after: { status: 'hidden', version: row.plan.targetVersion + 1 },
          plan: { expectedVersion: row.plan.targetVersion },
        });
        try {
          await execute(child);
        } catch (err) {
          if (err.status === 409) return conflict(row);
          throw err;
        }
      }
      const changed = await Report.findOneAndUpdate(
        {
          _id: row.targetId,
          status: 'pending',
          version: row.plan.expectedVersion,
          decisionIntent: row._id,
        },
        {
          $set: {
            status: row.after.status,
            reviewedBy: row.actorId,
            reviewedAt: new Date(),
            notificationDueAt: new Date(),
            resolutionNote: row.reason,
            resolutionAction: row.plan.resolutionAction,
          },
          $inc: { version: 1 },
        },
        { returnDocument: 'after', runValidators: true },
      );
      if (!changed) {
        report = await Report.findById(row.targetId).select('+decisionIntent');
        if (
          !same(report?.decisionIntent, row._id) ||
          report.status !== row.after.status
        )
          uncertain();
      }
    } else if (report.status !== row.after.status) uncertain();
    return applied(row);
  }
  async function execute(input) {
    const row = await AuditLog.findById(input._id);
    if (row.outcome === 'conflict')
      fail(
        409,
        'VERSION_CONFLICT',
        'Decision conflicted; use a new key with current state',
      );
    if (row.outcome === 'applied') {
      await clearMarker(row);
      return moderationReceipt(row);
    }
    if (row.targetType === 'report') return executeReport(row);
    return executeTarget(row);
  }
  async function executeSafely(row) {
    try {
      return await execute(row);
    } catch (err) {
      if (err.status === 409) throw err;
      uncertain();
    }
  }
  async function existing(key, actor, kind, id, body) {
    const row = await AuditLog.findOne({ operationKey: `${actor}:${key}` });
    if (!row) return null;
    const expected =
      row.plan.expectedVersion === body.version &&
      same(row.targetId, id) &&
      row.targetType === kind &&
      row.reason === body.reason &&
      row.after.status === (body.resolution ?? body.status) &&
      (kind !== 'report' ||
        (row.plan.resolutionAction === body.action &&
          row.plan.targetVersion === body.targetVersion));
    if (!expected)
      fail(409, 'IDEMPOTENCY_CONFLICT', 'Key belongs to a different decision');
    return executeSafely(row);
  }
  async function moderate(actor, kind, id, body, key, requestId) {
    const actorId = await activeActor(User, actor, true);
    const replay = await existing(key, actorId, kind, id, body);
    if (replay) return replay;
    const target = await model(kind).findById(id).select('+moderationIntent');
    if (
      !target ||
      target.deletedAt ||
      (kind === 'review'
        ? !(await canModerateReview(target._id))
        : target.creationState !== 'complete') ||
      (kind === 'recipe' && !target.publishedAt)
    )
      fail(404, 'TARGET_NOT_FOUND', 'Moderation target not found');
    if (target.moderationIntent)
      fail(409, 'MODERATION_PENDING', 'Previous decision needs reconciliation');
    const field = stateField(kind);
    if (target.version !== body.version)
      fail(409, 'VERSION_CONFLICT', 'Target version changed');
    if (target[field] === body.status)
      fail(409, 'STATE_CONFLICT', 'Target already has that moderation state');
    let row;
    try {
      row = await auditIntent({
        actorId,
        action: `${kind}_moderation`,
        targetType: kind,
        targetId: target._id,
        reason: body.reason,
        requestId,
        operationKey: `${actorId}:${key}`,
        before: { status: target[field], version: target.version },
        after: { status: body.status, version: target.version + 1 },
        plan: { expectedVersion: target.version },
      });
    } catch (err) {
      if (err.status === 409) throw err;
      uncertain();
    }
    return executeSafely(row);
  }
  async function resolve(actor, id, body, key, requestId) {
    const actorId = await activeActor(User, actor, true);
    const replay = await existing(key, actorId, 'report', id, body);
    if (replay) return replay;
    const report = await Report.findById(id).select('+decisionIntent');
    if (!report) fail(404, 'REPORT_NOT_FOUND', 'Report not found');
    if (report.decisionIntent)
      fail(409, 'REPORT_PROCESSING', 'Report already has a durable decision');
    if (report.status !== 'pending' || report.version !== body.version)
      fail(409, 'VERSION_CONFLICT', 'Report no longer pending at this version');
    // Read current target even for action=none; missing/deleted targets can be resolved without mutation.
    const target = await model(report.targetType)
      .findById(report.targetId)
      .select('+moderationIntent');
    const field = stateField(report.targetType);
    if (body.action === 'hide') {
      if (
        !target ||
        target.deletedAt ||
        target.creationState !== 'complete' ||
        (report.targetType === 'recipe' && !target.publishedAt)
      )
        fail(
          409,
          'TARGET_UNAVAILABLE',
          'Target cannot be moderated; use action none',
        );
      if (target.moderationIntent)
        fail(409, 'MODERATION_PENDING', 'Target decision needs reconciliation');
      if (target.version !== body.targetVersion || target[field] === 'hidden')
        fail(409, 'VERSION_CONFLICT', 'Target changed; use current state');
    }
    let row;
    try {
      row = await auditIntent({
        actorId,
        action: 'report_resolution',
        targetType: 'report',
        targetId: report._id,
        reason: body.reason,
        requestId,
        operationKey: `${actorId}:${key}`,
        before: { status: 'pending', version: report.version },
        after: { status: body.resolution, version: report.version + 1 },
        plan: {
          expectedVersion: report.version,
          resolutionAction: body.action,
          ...(body.action === 'hide'
            ? {
                targetType: report.targetType,
                targetId: report.targetId,
                targetVersion: body.targetVersion,
                targetStatus: target[field],
              }
            : {}),
        },
      });
    } catch (err) {
      if (err.status === 409) throw err;
      uncertain();
    }
    return executeSafely(row);
  }
  async function reconcile({ limit = 20, dryRun = false } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new Error('Invalid reconciliation batch');
    const rows = await AuditLog.find({
      action: { $in: actions },
      reconciledAt: null,
    })
      .sort({ _id: 1 })
      .limit(limit)
      .maxTimeMS(3000);
    const result = {
      scanned: rows.length,
      applied: 0,
      conflicted: 0,
      uncertain: 0,
      dryRun,
    };
    if (!dryRun)
      for (const row of rows)
        try {
          await execute(row);
          result.applied++;
        } catch (err) {
          if (err.status === 409) result.conflicted++;
          else result.uncertain++;
        }
    return result;
  }
  async function listReviews(actor, { page, limit, status }) {
    await activeActor(User, actor, true);
    const match =
      status === 'deleted'
        ? { adminDeletedAt: { $type: 'date' } }
        : status
          ? { status, deletedAt: null }
          : {
              $or: [{ deletedAt: null }, { adminDeletedAt: { $type: 'date' } }],
            };
    const [result] = await boundedAggregate(Review, [
      { $match: match },
      { $sort: { createdAt: -1, _id: -1 } },
      ...reviewScope,
      {
        $facet: {
          rows: [
            { $skip: (page - 1) * limit },
            { $limit: limit },
            {
              $project: {
                _id: 0,
                reviewId: '$_id',
                recipeId: 1,
                title: '$publicRecipe.title',
                author: '$publicAuthor.displayName',
                createdAt: 1,
                rating: {
                  $cond: [
                    { $ifNull: ['$adminDeletedAt', false] },
                    null,
                    '$rating',
                  ],
                },
                content: {
                  $cond: [
                    { $ifNull: ['$adminDeletedAt', false] },
                    null,
                    '$content',
                  ],
                },
                status: {
                  $cond: [
                    { $ifNull: ['$adminDeletedAt', false] },
                    'deleted',
                    '$status',
                  ],
                },
                version: { $ifNull: ['$version', 0] },
                processing: {
                  $ne: [{ $ifNull: ['$moderationIntent', null] }, null],
                },
              },
            },
          ],
          count: [{ $count: 'total' }],
        },
      },
    ]);
    return {
      data: result.rows,
      meta: { page, limit, total: result.count[0]?.total ?? 0 },
    };
  }
  async function listRecipes(
    actor,
    { page, limit, status, moderationStatus, q },
  ) {
    await activeActor(User, actor, true);
    const match = {
      publishedAt: { $type: 'date' },
      deletedAt: null,
      creationState: 'complete',
    };
    if (status) match.status = status;
    if (moderationStatus) match.moderationStatus = moderationStatus;
    // Matching newer draft titles would disclose private edits through the result count.
    if (q) {
      if (status === 'draft')
        return { data: [], meta: { page, limit, total: 0 } };
      match.status = 'published';
      match.title = { $regex: '^' + escapeRegex(q), $options: 'i' };
    }
    const [result] = await boundedAggregate(Recipe, [
      { $match: match },
      { $sort: { publishedAt: -1, _id: -1 } },
      {
        $facet: {
          rows: [
            { $skip: (page - 1) * limit },
            { $limit: limit },
            {
              $project: {
                _id: 0,
                recipeId: '$_id',
                authorId: 1,
                publishedAt: 1,
                status: 1,
                moderationStatus: 1,
                version: 1,
                title: {
                  $cond: [{ $eq: ['$status', 'published'] }, '$title', null],
                },
                processing: {
                  $ne: [{ $ifNull: ['$moderationIntent', null] }, null],
                },
              },
            },
          ],
          count: [{ $count: 'total' }],
        },
      },
    ]);
    return {
      data: result.rows,
      meta: { page, limit, total: result.count[0]?.total ?? 0 },
    };
  }
  return { moderate, resolve, reconcile, listRecipes, listReviews };
}
