import { Schema } from 'mongoose';
import { entryLimit, itemLimit, slots } from './cooking.validation.js';
const oid = Schema.Types.ObjectId;
const ref = (name) => ({
  type: oid,
  ref: name,
  required: true,
  immutable: true,
});
const base = {
  ownerId: ref('User'),
  version: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  creationKey: { type: String, required: true, immutable: true, select: false },
  creationFingerprint: {
    type: String,
    required: true,
    immutable: true,
    select: false,
  },
};
const options = (collection) => ({
  collection,
  strict: 'throw',
  timestamps: true,
  versionKey: false,
});
const sub = (fields) => new Schema(fields, { _id: false, strict: 'throw' });
export function cookingModels(connection) {
  const plan = new Schema(
    {
      ...base,
      week: { type: String, required: true, immutable: true },
      timezone: { type: String, required: true, immutable: true },
      entries: {
        type: [
          sub({
            mealId: { type: String, required: true },
            day: { type: Number, min: 0, max: 6, required: true },
            slot: { type: String, enum: slots, required: true },
            recipeId: { type: oid, ref: 'Recipe', required: true },
            servings: { type: Number, min: 1, max: 100, required: true },
          }),
        ],
        validate: (rows) =>
          rows.length <= entryLimit &&
          new Set(rows.map((r) => r.mealId)).size === rows.length,
      },
    },
    options('meal_plans'),
  );
  plan.index({ ownerId: 1, week: 1 }, { unique: true });
  plan.index({ ownerId: 1, creationKey: 1 }, { unique: true });
  const item = sub({
    itemId: { type: String, required: true },
    sourceType: {
      type: String,
      enum: ['generated', 'manual', 'retained'],
      required: true,
    },
    ingredientId: { type: oid, default: null },
    name: { type: String, required: true, maxlength: 100 },
    quantity: { type: Number, min: 0, default: null },
    unit: String,
    quantityText: String,
    note: String,
    group: String,
    purchased: { type: Boolean, default: false },
    purchasedAt: { type: Date, default: null },
    mergeKey: { type: String, default: null },
  });
  const shopping = new Schema(
    {
      ...base,
      name: { type: String, required: true, maxlength: 100 },
      sourceWeek: { type: String, required: true, immutable: true },
      sourcePlanVersion: { type: Number, required: true },
      status: { type: String, enum: ['active', 'archived'], default: 'active' },
      items: {
        type: [item],
        validate: (rows) =>
          rows.length <= itemLimit &&
          new Set(rows.map((r) => r.itemId)).size === rows.length,
      },
    },
    options('shopping_lists'),
  );
  shopping.index({ ownerId: 1, creationKey: 1 }, { unique: true });
  shopping.index({ ownerId: 1, createdAt: -1, _id: -1 });
  return {
    MealPlan: connection.models.MealPlan || connection.model('MealPlan', plan),
    ShoppingList:
      connection.models.ShoppingList ||
      connection.model('ShoppingList', shopping),
  };
}
