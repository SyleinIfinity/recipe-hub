import { createHash, randomUUID } from 'node:crypto';
import { AppError, unauthenticated } from '../../shared/errors.js';

const fail = (code, message) => {
  throw new AppError(409, code, message);
};
const same = (a, b) => String(a) === String(b);
const kind = 'user_status_change';

export function createStatusDecisions({ User, AuditLog, logger }) {
  async function finish(row) {
    await AuditLog.updateOne(
      { _id: row._id, outcome: 'pending' },
      { $set: { outcome: 'applied' } },
    );
    await User.updateOne(
      { _id: row.targetId, statusIntent: row._id },
      { $unset: { statusIntent: 1 } },
      { timestamps: false },
    );
    await AuditLog.updateOne(
      { _id: row._id, outcome: 'applied' },
      { $set: { reconciledAt: new Date() } },
    );
  }
  async function execute(row) {
    if (row.outcome === 'conflict')
      fail('VERSION_CONFLICT', 'Account decision is stale');
    if (row.outcome === 'applied') {
      if (!row.reconciledAt) await finish(row);
      const current = await User.findById(row.targetId);
      if (!current || current.statusVersion !== row.after.version)
        fail('VERSION_CONFLICT', 'A later decision applies');
      return current;
    }
    const expected = row.before.version;
    // Legacy users omit statusVersion. Password changes increment authVersion independently.
    const versionFilter =
      expected === 0
        ? { $or: [{ statusVersion: 0 }, { statusVersion: { $exists: false } }] }
        : { statusVersion: expected };
    let user = await User.findOneAndUpdate(
      {
        _id: row.targetId,
        role: 'user',
        status: row.before.status,
        statusIntent: null,
        ...versionFilter,
      },
      {
        $set: { status: row.after.status, statusIntent: row._id },
        $inc: { statusVersion: 1, authVersion: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    );
    if (!user) {
      user = await User.findById(row.targetId).select('+statusIntent');
      if (!same(user?.statusIntent, row._id)) {
        // Another executor may already have completed and released this marker.
        const fresh = await AuditLog.findById(row._id);
        if (fresh.outcome === 'applied') return execute(fresh);
        if (user?.statusIntent && user.statusVersion === expected)
          fail('STATUS_PROCESSING', 'A previous decision needs reconciliation');
        await AuditLog.updateOne(
          { _id: row._id, outcome: 'pending' },
          { $set: { outcome: 'conflict', reconciledAt: new Date() } },
        );
        fail('VERSION_CONFLICT', 'Account decision is stale');
      }
    }
    // Canonical CAS has committed. Keep the marker if audit finalization fails.
    try {
      await finish(row);
    } catch {
      logger?.error(
        { event: 'audit_outcome_pending', auditId: String(row._id) },
        'Status decision needs reconciliation',
      );
    }
    return user;
  }
  async function change(actor, id, input, requestId, key) {
    if (actor.user.role !== 'admin')
      throw new AppError(403, 'FORBIDDEN', 'Administrator required');
    if (same(actor.user._id, id))
      fail('SELF_STATUS_CHANGE', 'Cannot change your own account status');
    if (
      !(await User.exists({
        _id: actor.user._id,
        role: 'admin',
        status: 'active',
        authVersion: actor.session.authVersion,
      }))
    )
      throw unauthenticated();
    const operationKey =
      'user-status:' + actor.user._id + ':' + (key ?? randomUUID());
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify([id, input.version ?? null, input.status, input.reason]),
      )
      .digest('hex');
    const prior = () =>
      AuditLog.findOne({ operationKey }).select('+fingerprint');
    let row = key && (await prior());
    if (!row) {
      const target = await User.findById(id).select('+statusIntent');
      if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
      if (target.role !== 'user')
        throw new AppError(
          403,
          'FORBIDDEN',
          'Administrator account is protected',
        );
      const version = target.statusVersion ?? 0;
      if (
        (input.version !== undefined && version !== input.version) ||
        target.statusIntent
      ) {
        const replay = key && (await prior());
        if (replay && replay.fingerprint === fingerprint)
          return execute(replay);
        if (replay)
          fail('IDEMPOTENCY_CONFLICT', 'Key belongs to another decision');
        if (target.statusIntent)
          fail('STATUS_PROCESSING', 'Recover the existing decision first');
        fail('VERSION_CONFLICT', 'Account has changed');
      }
      try {
        row = await AuditLog.create({
          action: kind,
          targetType: 'user',
          targetId: id,
          actorId: actor.user._id,
          operationKey,
          fingerprint,
          requestId,
          reason: input.reason,
          before: { version, status: target.status },
          after: { version: version + 1, status: input.status },
        });
      } catch (err) {
        if (err.code !== 11000) throw err;
        row = await prior();
      }
    }
    if (
      !row ||
      row.fingerprint !== fingerprint ||
      !same(row.targetId, id) ||
      row.reason !== input.reason ||
      row.after.status !== input.status ||
      (input.version !== undefined && row.before.version !== input.version)
    )
      fail('IDEMPOTENCY_CONFLICT', 'Key already belongs to another decision');
    return execute(row);
  }
  async function reconcile({ limit = 20, dryRun = true } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new Error('Invalid batch size');
    const rows = await AuditLog.find({
      action: kind,
      reconciledAt: null,
      'before.version': { $exists: true },
    })
      .sort({ _id: 1 })
      .limit(limit);
    const result = { selected: rows.length, uncertain: 0 };
    if (!dryRun)
      for (const row of rows) {
        try {
          await execute(row);
        } catch (err) {
          if (err.code !== 'VERSION_CONFLICT') {
            result.uncertain++;
            continue;
          }
        }
        if (
          !(await AuditLog.exists({
            _id: row._id,
            reconciledAt: { $ne: null },
          }))
        )
          result.uncertain++;
      }
    return result;
  }
  return { change, reconcile };
}
