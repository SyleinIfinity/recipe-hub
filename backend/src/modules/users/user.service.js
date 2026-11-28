import { createStatusDecisions } from './status-decision.js';
import { boundedAggregate } from '../../shared/aggregate.js';
import { oid } from '../social/social.policy.js';
import { authorizedReader } from '../media/authorized-reader.js';
import { AppError, unauthenticated } from '../../shared/errors.js';
export function createUserService({ User, AuditLog, logger }) {
  const decisions = createStatusDecisions({ User, AuditLog, logger });
  let media;
  const actorFilter = (actor) => ({
    _id: actor.user._id,
    status: 'active',
    authVersion: actor.session.authVersion,
  });
  async function updateSelf(actor, update) {
    const user = await User.findOneAndUpdate(actorFilter(actor), update, {
      returnDocument: 'after',
      runValidators: true,
    });
    if (!user) throw unauthenticated();
    return user;
  }
  return {
    setMedia(value) {
      media = value;
    },
    async readAvatar(userId, assetId) {
      const authorize = async () => {
        const user = await User.findOne({
          _id: userId,
          status: 'active',
          avatarAssetId: assetId,
        });
        const asset =
          user &&
          media?.MediaAsset &&
          (await media.MediaAsset.findOne({
            _id: assetId,
            ownerId: userId,
            purpose: 'avatar',
            status: 'attached',
            uploadOutcome: 'confirmed',
            attachmentIntent: null,
            deleteRequestedAt: null,
            'attachedTo.kind': 'user_avatar',
            'attachedTo.resourceId': userId,
            'cloudinary.deliveryType': 'authenticated',
          }));
        if (!asset)
          throw new AppError(404, 'MEDIA_NOT_FOUND', 'Image not found');
        return asset;
      };
      return authorizedReader(authorize, media?.reader)();
    },
    async getPublicProfile(userId) {
      const user = await User.findOne({ _id: userId, status: 'active' });
      if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      return user;
    },
    getCurrentProfile: (actor) => actor.user,
    async updateProfile(actor, input) {
      const { mediaVersion, ...fields } = input;
      if (!Object.hasOwn(input, 'avatarAssetId'))
        return updateSelf(actor, { $set: fields });
      if (!media)
        throw new AppError(503, 'MEDIA_NOT_AVAILABLE', 'Media unavailable');
      const old = await User.findOne(actorFilter(actor));
      if (!old) throw unauthenticated();
      if ((old.mediaVersion ?? 0) !== mediaVersion)
        throw new AppError(409, 'VERSION_CONFLICT', 'Avatar changed');
      const target = { kind: 'user_avatar', resourceId: String(old._id) };
      const before = old.avatarAssetId
        ? [{ assetId: String(old.avatarAssetId), target }]
        : [];
      const after = fields.avatarAssetId
        ? [{ assetId: fields.avatarAssetId, target }]
        : [];
      return media.lifecycle.applyReferences(actor, {
        before,
        after,
        expectedVersion: mediaVersion,
        commit: () =>
          User.findOneAndUpdate(
            {
              ...actorFilter(actor),
              ...(mediaVersion === 0
                ? {
                    $or: [
                      { mediaVersion: 0 },
                      { mediaVersion: { $exists: false } },
                    ],
                  }
                : { mediaVersion }),
            },
            { $set: fields, $inc: { mediaVersion: 1 } },
            { returnDocument: 'after', runValidators: true },
          ),
      });
    },
    async updatePreferences(actor, input) {
      const fields = {};
      for (const [key, value] of Object.entries(input)) {
        if (key === 'notificationSettings') {
          for (const [name, enabled] of Object.entries(value))
            fields[`preferences.notificationSettings.${name}`] = enabled;
        } else fields[`preferences.${key}`] = value;
      }
      return updateSelf(actor, { $set: fields });
    },
    async listUsers(actor, { page, limit, status, role, q }) {
      if (actor.user.role !== 'admin')
        throw new AppError(403, 'FORBIDDEN', 'Insufficient permissions');
      const filter = { ...(status && { status }), ...(role && { role }) };
      if (q) {
        const match = {
          $regex: '^' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
          $options: 'i',
        };
        filter.$or = [{ displayName: match }, { email: match }];
      }
      const [users, total] = await Promise.all([
        User.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .maxTimeMS(3000),
        User.countDocuments(filter).maxTimeMS(3000),
      ]);
      return { users, meta: { page, limit, total } };
    },
    changeUserStatus: decisions.change,
    async listAudit(
      actor,
      { page, limit, from, to, targetId, actorId, ...fields },
    ) {
      if (actor.user.role !== 'admin')
        throw new AppError(403, 'FORBIDDEN', 'Administrator required');
      const match = {
        ...fields,
        ...(targetId && { targetId: oid(targetId) }),
        ...(actorId && { actorId: oid(actorId) }),
      };
      if (from || to)
        match.createdAt = {
          ...(from && { $gte: new Date(from) }),
          ...(to && { $lt: new Date(to) }),
        };
      const [result] = await boundedAggregate(AuditLog, [
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        {
          $facet: {
            rows: [
              { $skip: (page - 1) * limit },
              { $limit: limit },
              {
                $project: {
                  _id: 0,
                  auditId: '$_id',
                  actorId: 1,
                  targetType: 1,
                  targetId: 1,
                  action: 1,
                  reason: 1,
                  'before.status': 1,
                  'before.version': 1,
                  'after.status': 1,
                  'after.version': 1,
                  outcome: 1,
                  createdAt: 1,
                  reconciledAt: { $ifNull: ['$reconciledAt', null] },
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
    },
  };
}
