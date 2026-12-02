import { Schema } from 'mongoose';

export const itemLimit = 100;
export function collectionModel(connection) {
  const schema = new Schema(
    {
      ownerId: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        immutable: true,
      },
      creationKey: {
        type: String,
        required: true,
        immutable: true,
        select: false,
      },
      creationFingerprint: {
        type: String,
        required: true,
        immutable: true,
        select: false,
      },
      name: { type: String, required: true, maxlength: 100 },
      description: { type: String, default: '', maxlength: 1000 },
      visibility: {
        type: String,
        enum: ['private', 'public'],
        default: 'private',
      },
      recipeIds: {
        type: [{ type: Schema.Types.ObjectId, ref: 'Recipe' }],
        validate: (ids) =>
          ids.length <= itemLimit &&
          new Set(ids.map(String)).size === ids.length,
      },
      version: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger,
      },
      deletedAt: { type: Date, default: null },
    },
    {
      collection: 'recipe_collections',
      strict: 'throw',
      versionKey: false,
      timestamps: true,
    },
  );
  schema.index({ ownerId: 1, creationKey: 1 }, { unique: true });
  schema.index({ ownerId: 1, deletedAt: 1, createdAt: -1, _id: -1 });
  schema.index({
    ownerId: 1,
    visibility: 1,
    deletedAt: 1,
    createdAt: -1,
    _id: -1,
  });
  return (
    connection.models.RecipeCollection ||
    connection.model('RecipeCollection', schema)
  );
}
