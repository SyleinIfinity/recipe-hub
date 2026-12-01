import { createHash } from 'node:crypto';
import { boundedAggregate } from '../../shared/aggregate.js';
import { publicRecipePipeline } from '../recipes/recipe-visibility.js';
import { imageUrl, publicRecipeCardDTO } from '../recipes/recipe.dto.js';
import { publicCardProjection } from '../recipes/search.service.js';
import { interactionSummaryStages } from '../social/interaction-summary.js';
import {
  activeAuthorPipeline,
  fail,
  oid,
  pageFacet,
  pageResult,
} from '../social/social.policy.js';

const missing = () =>
  fail(404, 'COLLECTION_NOT_FOUND', 'Collection unavailable');
const conflict = () =>
  fail(409, 'VERSION_CONFLICT', 'Reload the current collection');
function metadata(row) {
  return {
    collectionId: String(row._id),
    ownerId: String(row.ownerId),
    name: row.name,
    description: row.description,
    visibility: row.visibility,
    createdAt: row.createdAt,
  };
}
export function collectionService({ Collection, Recipe, User }) {
  const publicOwner = activeAuthorPipeline(User, 'ownerId');
  async function write(ownerId, id, version, fields) {
    const query = { _id: id, ownerId, deletedAt: null };
    const row = await Collection.findOneAndUpdate(
      { ...query, version },
      { $set: fields, $inc: { version: 1 } },
      { returnDocument: 'after', runValidators: true },
    ).lean();
    if (row) return row;
    if (await Collection.exists(query)) conflict();
    missing();
  }
  return {
    async create(ownerId, input, key) {
      const creationFingerprint = createHash('sha256')
        .update(
          JSON.stringify([input.name, input.description, input.visibility]),
        )
        .digest('hex');
      try {
        const row = await Collection.create({
          ...input,
          ownerId,
          creationKey: key,
          creationFingerprint,
        });
        return { ...metadata(row), version: row.version };
      } catch (error) {
        if (error.code !== 11000) throw error;
        const prior = await Collection.findOne({ ownerId, creationKey: key })
          .select('+creationFingerprint')
          .lean();
        if (!prior || prior.creationFingerprint !== creationFingerprint)
          fail(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Key belongs to another collection creation',
          );
        if (prior.deletedAt) missing();
        return { ...metadata(prior), version: prior.version };
      }
    },
    async list(ownerId, query, publicOnly) {
      const [page] = await boundedAggregate(Collection, [
        {
          $match: {
            ownerId: oid(ownerId),
            deletedAt: null,
            ...(publicOnly ? { visibility: 'public' } : {}),
          },
        },
        ...(publicOnly ? publicOwner : []),
        ...pageFacet({ ...query, sort: '-createdAt' }, {}, [
          {
            $lookup: {
              from: Recipe.collection.name,
              localField: 'recipeIds',
              foreignField: '_id',
              pipeline: [
                ...publicRecipePipeline(User),
                { $project: { coverImageAssetId: 1 } },
              ],
              as: 'visible',
            },
          },
          {
            $project: {
              ownerId: 1,
              name: 1,
              description: 1,
              visibility: 1,
              createdAt: 1,
              recipeIds: 1,
              visible: 1,
            },
          },
        ]),
      ]);
      const rows = page.rows.map((row) => {
        const covers = new Map(
          row.visible
            .filter((r) => r.coverImageAssetId)
            .map((r) => [String(r._id), imageUrl(r._id, r.coverImageAssetId)]),
        );
        return {
          ...metadata(row),
          recipeCount: publicOnly ? row.visible.length : row.recipeIds.length,
          coverImageUrl:
            row.recipeIds
              .map(String)
              .map((id) => covers.get(id))
              .find(Boolean) ?? null,
        };
      });
      return { ...pageResult(page, query), rows };
    },
    async detail(id, ownerId) {
      const [row] = await boundedAggregate(Collection, [
        {
          $match: {
            _id: oid(id),
            deletedAt: null,
            ...(ownerId ? { ownerId: oid(ownerId) } : { visibility: 'public' }),
          },
        },
        ...(ownerId ? [] : publicOwner),
        {
          $lookup: {
            from: Recipe.collection.name,
            localField: 'recipeIds',
            foreignField: '_id',
            pipeline: [
              ...publicRecipePipeline(User),
              { $project: publicCardProjection },
              ...interactionSummaryStages(User),
            ],
            as: 'recipes',
          },
        },
        {
          $project: {
            ownerId: 1,
            name: 1,
            description: 1,
            visibility: 1,
            createdAt: 1,
            recipeIds: 1,
            recipes: 1,
            version: 1,
          },
        },
      ]);
      if (!row) missing();
      const byId = new Map(
        row.recipes.map((r) => [String(r._id), publicRecipeCardDTO(r)]),
      );
      const recipeIds = row.recipeIds.map(String);
      const items = recipeIds
        .filter((id) => byId.has(id))
        .map((id) => byId.get(id));
      return {
        ...metadata(row),
        items,
        coverImageUrl:
          items.find((item) => item.coverImageUrl)?.coverImageUrl ?? null,
        ...(ownerId ? { recipeIds, version: row.version } : {}),
      };
    },
    async update(ownerId, id, { version, ...fields }) {
      if (fields.recipeIds) {
        const prior = await Collection.findOne({
          _id: id,
          ownerId,
          deletedAt: null,
        })
          .select('version recipeIds')
          .lean();
        if (!prior) missing();
        if (prior.version !== version) conflict();
        const existing = new Set(prior.recipeIds.map(String));
        const additions = fields.recipeIds.filter((id) => !existing.has(id));
        if (additions.length) {
          const allowed = await boundedAggregate(Recipe, [
            ...publicRecipePipeline(User, { _id: { $in: additions.map(oid) } }),
            { $count: 'total' },
          ]);
          if (allowed[0]?.total !== additions.length)
            fail(422, 'RECIPE_UNAVAILABLE', 'Only public recipes can be added');
        }
      }
      const row = await write(ownerId, id, version, fields);
      return { ...metadata(row), version: row.version };
    },
    async remove(ownerId, id, version) {
      await write(ownerId, id, version, {
        deletedAt: new Date(),
        recipeIds: [],
      });
    },
  };
}
