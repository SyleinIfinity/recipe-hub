import { z } from 'zod';
import { validWeek } from '../../../../shared/calendar-week.js';
import { socialId, version, plainText } from '../social/social.validation.js';
export const slots = ['breakfast', 'lunch', 'dinner', 'snack'];
export const entryLimit = 56,
  itemLimit = 400;
export const week = z.iso.date().refine(validWeek, 'Expected Monday');
export const entry = z.strictObject({
  mealId: z.uuidv4(),
  day: z.number().int().min(0).max(6),
  slot: z.enum(slots),
  recipeId: socialId,
  servings: z.number().int().min(1).max(100),
});
export const saveWeek = z.strictObject({
  version: version.nullable(),
  entries: z
    .array(entry)
    .max(entryLimit)
    .refine((rows) => new Set(rows.map((r) => r.mealId)).size === rows.length),
});
export const copyWeek = z.strictObject({
  sourceWeek: week,
  sourceVersion: version,
});
export const generate = z.strictObject({
  name: plainText(100),
  week,
  planVersion: version,
});
export const manualItem = z.strictObject({
  name: plainText(100),
  quantity: z.number().finite().min(0).max(1e12).nullable(),
  unit: plainText(32, 0),
  quantityText: plainText(100, 0),
  group: plainText(80, 0),
});
export const editList = z
  .strictObject({
    version,
    name: plainText(100).optional(),
    status: z.enum(['active', 'archived']).optional(),
  })
  .refine((x) => Object.keys(x).length > 1);
export const editItem = z
  .strictObject({
    version,
    purchased: z.boolean().optional(),
    manual: manualItem.optional(),
  })
  .refine((x) => Object.keys(x).length > 1);
export const previewBody = z.strictObject({ version });
export const applyBody = z.strictObject({
  version,
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});
