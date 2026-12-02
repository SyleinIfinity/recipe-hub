import { Schema } from 'mongoose';

export function networkModels(connection) {
  const ref = { type: Schema.Types.ObjectId, required: true, immutable: true };
  const follow = new Schema(
    {
      followerId: { ...ref, ref: 'User' },
      followingId: { ...ref, ref: 'User' },
      createdAt: { type: Date, default: Date.now, immutable: true },
      notificationDueAt: { type: Date, default: Date.now, select: false },
    },
    { collection: 'follows', strict: 'throw', versionKey: false },
  );
  follow.index({ followerId: 1, followingId: 1 }, { unique: true });
  follow.index({ followerId: 1, createdAt: -1, _id: -1 });
  follow.index({ followingId: 1, createdAt: -1, _id: -1 });
  follow.index({ followingId: 1, _id: 1 });
  follow.index(
    { notificationDueAt: 1, _id: 1 },
    { partialFilterExpression: { notificationDueAt: { $type: 'date' } } },
  );
  const notice = new Schema(
    {
      recipientId: { ...ref, ref: 'User' },
      actorId: { type: Schema.Types.ObjectId, immutable: true, default: null },
      type: {
        type: String,
        required: true,
        immutable: true,
        enum: ['follow', 'publication', 'comment', 'reply', 'report'],
      },
      targetId: ref,
      eventKey: {
        type: String,
        required: true,
        immutable: true,
        maxlength: 120,
      },
      createdAt: { type: Date, default: Date.now, immutable: true },
      readAt: { type: Date, default: null },
    },
    { collection: 'notifications', strict: 'throw', versionKey: false },
  );
  notice.index({ recipientId: 1, eventKey: 1 }, { unique: true });
  notice.index({ recipientId: 1, createdAt: -1, _id: -1 });
  notice.index({ recipientId: 1, readAt: 1, createdAt: -1, _id: -1 });
  return {
    Follow: connection.models.Follow || connection.model('Follow', follow),
    Notification:
      connection.models.Notification ||
      connection.model('Notification', notice),
  };
}
