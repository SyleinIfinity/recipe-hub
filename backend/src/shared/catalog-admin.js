import { z } from 'zod';
import { boundedAggregate } from './aggregate.js';
import { AppError } from './errors.js';
import { catalogTextPattern, lookupName } from './catalog-normalization.js';
import { requireCatalogAdmin } from './catalog-policy.js';

export const adminCatalogQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  active: z.enum(['true', 'false']).optional(),
  q: z
    .string()
    .max(100)
    .regex(catalogTextPattern)
    .transform(lookupName)
    .default(''),
});

export const catalogVersion = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER - 1);

export function checkCatalogVersion(row, expected) {
  if (expected !== undefined && (row.__v ?? 0) !== expected)
    throw new AppError(
      409,
      'VERSION_CONFLICT',
      'Catalog changed; reload before editing',
    );
  // Fence the first concurrent write to older records without a Mongoose version.
  if (row.__v === undefined) row.$where = { __v: { $exists: false } };
}

export async function listAdminCatalog(actor, Model, query, search, sort) {
  requireCatalogAdmin(actor);
  const { page, limit, active } = query;
  const filter = { ...search };
  if (active !== undefined) filter.isActive = active === 'true';
  const [result] = await boundedAggregate(Model, [
    { $match: filter },
    { $sort: sort },
    {
      $facet: {
        rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        count: [{ $count: 'total' }],
      },
    },
  ]);
  return {
    rows: result.rows,
    meta: { page, limit, total: result.count[0]?.total ?? 0 },
  };
}
