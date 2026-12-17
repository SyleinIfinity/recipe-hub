import { shoppingGroup } from '../../../../shared/shopping-group.js';
import { createHash, randomUUID } from 'node:crypto';
import { scaleQuantity, validServings } from '../../../../shared/servings.js';
import { fail } from '../social/social.policy.js';
import { itemLimit } from './cooking.validation.js';
export const fingerprint = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normalize = (v) =>
  v.trim().normalize('NFC').replace(/\s+/gu, ' ').toLowerCase();
const units = new Map([
  ['kg', ['g', 1000]],
  ['g', ['g', 1]],
  ['ml', ['ml', 1]],
  ['l', ['ml', 1000]],
  ['lít', ['ml', 1000]],
]);
export function generateItems(entries, recipes, groups, previous = []) {
  // Old snapshots used literal lít keys. Preserve that exact bucket on explicit
  // resync so an existing purchase never becomes a removed + newly added pair.
  const legacyLitres = new Set(
    previous
      .filter(
        (i) =>
          i.sourceType === 'generated' && normalize(i.unit ?? '') === 'lít',
      )
      .map((i) => i.mergeKey),
  );

  const buckets = new Map();
  for (const meal of entries) {
    const recipe = recipes.get(String(meal.recipeId));
    if (
      !recipe ||
      !validServings(recipe.servings) ||
      !recipe.ingredients.length
    )
      fail(
        422,
        'PLAN_INCOMPLETE',
        'A meal is unavailable or lacks ingredients or base servings',
      );
    for (const row of recipe.ingredients) {
      const ingredientId = row.ingredientId ? String(row.ingredientId) : null;
      const unit = row.unit ?? '',
        quantityText = row.quantityText ?? '',
        note = row.note ?? '';
      const ambiguous = row.quantity == null || Boolean(quantityText);
      const keyFor = (base) =>
        fingerprint([
          ingredientId ?? normalize(row.name),
          Boolean(ingredientId),
          normalize(base),
          note,
          quantityText,
          ambiguous ? [meal.mealId, row.order] : null,
        ]);
      const normalized = normalize(unit);
      const keepLegacy = normalized === 'lít' && legacyLitres.has(keyFor(unit));
      const [base, multiplier] = (!ambiguous &&
        !keepLegacy &&
        units.get(normalized)) || [unit, 1];
      const key = keyFor(base);
      const quantity = scaleQuantity(
        row.quantity,
        recipe.servings,
        meal.servings,
      );
      const prior = buckets.get(key);
      if (prior) prior.quantity += quantity * multiplier;
      else
        buckets.set(key, {
          mergeKey: key,
          sourceType: 'generated',
          ingredientId,
          name: row.name,
          quantity: quantity == null ? null : quantity * multiplier,
          unit: base,
          quantityText,
          note,
          group: groups.get(ingredientId) || shoppingGroup(row.name),
          purchased: false,
          purchasedAt: null,
        });
    }
  }
  const rows = [...buckets.values()];
  if (rows.length > itemLimit)
    fail(422, 'ITEM_LIMIT', 'Too many shopping items');
  return rows.map((row) => ({
    ...row,
    quantity:
      row.quantity === null ? null : Number(row.quantity.toPrecision(15)),
  }));
}
export function resyncItems(current, generated) {
  const old = new Map(
    current
      .filter((i) => i.sourceType === 'generated')
      .map((i) => [i.mergeKey, i]),
  );
  const changes = [];
  const items = generated.map((row) => {
    const prior = old.get(row.mergeKey);
    old.delete(row.mergeKey);
    const change = !prior
      ? 'added'
      : prior.quantity < row.quantity
        ? 'increased'
        : prior.quantity > row.quantity
          ? 'decreased'
          : 'unchanged';
    changes.push({
      change,
      name: row.name,
      unit: row.unit,
      before: prior?.quantity ?? null,
      after: row.quantity,
      purchased: prior?.purchased ?? false,
      quantityText: row.quantityText,
      note: row.note,
    });
    const purchased = Boolean(prior?.purchased && change !== 'increased');
    return {
      ...row,
      itemId: prior?.itemId ?? randomUUID(),
      purchased,
      purchasedAt: purchased ? prior.purchasedAt : null,
    };
  });
  for (const prior of current) {
    if (prior.sourceType !== 'generated') {
      items.push(prior);
      continue;
    }
    if (!old.has(prior.mergeKey)) continue;
    changes.push({
      change: 'removed',
      name: prior.name,
      unit: prior.unit,
      before: prior.quantity,
      after: null,
      purchased: prior.purchased,
      quantityText: prior.quantityText,
      note: prior.note,
    });
    if (prior.purchased)
      items.push({ ...prior, sourceType: 'retained', mergeKey: null });
  }
  if (items.length > itemLimit)
    fail(422, 'ITEM_LIMIT', 'Too many shopping items');
  return { changes, items };
}
