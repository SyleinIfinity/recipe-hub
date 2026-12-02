import mongoose from 'mongoose';
export function createReportModel(connection) {
  if (connection.models.Report) return connection.models.Report;
  const id = mongoose.Schema.Types.ObjectId;
  const schema = new mongoose.Schema(
    {
      reporterId: { type: id, ref: 'User', required: true, immutable: true },
      targetType: {
        type: String,
        enum: ['recipe', 'comment'],
        required: true,
        immutable: true,
      },
      targetId: { type: id, required: true, immutable: true },
      reason: {
        type: String,
        enum: ['spam', 'abuse', 'copyright', 'other'],
        required: true,
        immutable: true,
      },
      submissionKey: { type: String, immutable: true, select: false },
      details: { type: String, default: '', maxlength: 2000, immutable: true },
      status: {
        type: String,
        enum: ['pending', 'resolved', 'rejected'],
        default: 'pending',
      },
      reviewedBy: { type: id, default: null },
      reviewedAt: { type: Date, default: null },
      resolutionNote: { type: String, default: null, maxlength: 500 },
      resolutionAction: {
        type: String,
        enum: ['none', 'hide', null],
        default: null,
      },
      notificationDueAt: { type: Date, select: false },
      version: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger,
      },
      decisionIntent: { type: id, default: null, select: false },
    },
    {
      collection: 'reports',
      timestamps: true,
      strict: 'throw',
      versionKey: false,
    },
  );
  schema.index(
    { notificationDueAt: 1, _id: 1 },
    { partialFilterExpression: { notificationDueAt: { $type: 'date' } } },
  );
  schema.index(
    { reporterId: 1, targetType: 1, targetId: 1 },
    { unique: true, partialFilterExpression: { status: 'pending' } },
  );
  schema.index(
    { reporterId: 1, submissionKey: 1 },
    {
      unique: true,
      partialFilterExpression: { submissionKey: { $type: 'string' } },
    },
  );
  schema.index({ createdAt: 1 });
  schema.index(
    { reviewedAt: 1 },
    { partialFilterExpression: { reviewedAt: { $type: 'date' } } },
  );
  schema.index({ status: 1, createdAt: -1, _id: -1 });
  return connection.model('Report', schema);
}
