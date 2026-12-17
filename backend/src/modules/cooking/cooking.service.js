import { shoppingGroup } from '../../../../shared/shopping-group.js';
import { randomUUID } from 'node:crypto';
import { localDate, monday } from '../../../../shared/calendar-week.js';
import { publicRecipePipeline } from '../recipes/recipe-visibility.js';
import { boundedAggregate } from '../../shared/aggregate.js';
import { fail, oid, pageFacet, pageResult } from '../social/social.policy.js';
import {
  fingerprint,
  generateItems,
  resyncItems,
} from './shopping-snapshot.js';
import { itemLimit } from './cooking.validation.js';

const conflict = () =>
  fail(409, 'VERSION_CONFLICT', 'Reload the current version');
const missing = () => fail(404, 'RESOURCE_NOT_FOUND', 'Resource unavailable');
const timezone = (actor) =>
  actor.user.preferences?.timezone ?? 'Asia/Ho_Chi_Minh';
function listDto(row, detail = false) {
  const dto = {
    listId: String(row._id),
    name: row.name,
    sourceWeek: row.sourceWeek,
    sourcePlanVersion: row.sourcePlanVersion,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt,
  };
  if (detail)
    dto.items = row.items.map(({ mergeKey, ...item }) => {
      void mergeKey;
      return item;
    });
  else {
    dto.itemCount = row.itemCount;
    dto.purchasedCount = row.purchasedCount;
  }
  return dto;
}
export function cookingService({
  MealPlan,
  ShoppingList,
  User,
  Recipe,
  Ingredient,
}) {
  async function readRecipes(ownerId, entries) {
    const ids = [...new Set(entries.map((e) => String(e.recipeId)))].map(oid);
    const projection = {
      title: 1,
      ingredients: 1,
      servings: 1,
      totalMinutes: 1,
      version: 1,
    };
    const [publicRows, owned] = await Promise.all([
      boundedAggregate(Recipe, [
        ...publicRecipePipeline(User, { _id: { $in: ids } }),
        { $project: projection },
      ]),
      Recipe.find({
        _id: { $in: ids },
        authorId: ownerId,
        creationState: 'complete',
        deletedAt: null,
      })
        .select(projection)
        .lean(),
    ]);
    return new Map([...publicRows, ...owned].map((r) => [String(r._id), r]));
  }
  async function checkEntries(ownerId, entries, prior = []) {
    const recipes = await readRecipes(ownerId, entries);
    const existing = new Map(prior.map((e) => [e.mealId, String(e.recipeId)]));
    if (
      entries.some(
        (e) =>
          !recipes.has(String(e.recipeId)) &&
          existing.get(e.mealId) !== String(e.recipeId),
      )
    )
      fail(422, 'RECIPE_UNAVAILABLE', 'Recipe unavailable');
  }
  async function planDto(row) {
    const recipes = await readRecipes(row.ownerId, row.entries);
    const entries = row.entries.map((e) => {
      const recipe = recipes.get(String(e.recipeId));
      return {
        ...e,
        recipeId: String(e.recipeId),
        title: recipe?.title ?? null,
        baseServings: recipe?.servings ?? null,
        totalMinutes: recipe?.totalMinutes ?? null,
      };
    });
    return {
      week: row.week,
      timezone: row.timezone,
      version: row.version,
      entries,
    };
  }
  async function replay(Model, ownerId, key, hash) {
    const row = await Model.findOne({ ownerId, creationKey: key })
      .select('+creationFingerprint')
      .lean();
    if (row && row.creationFingerprint !== hash)
      fail(409, 'IDEMPOTENCY_CONFLICT', 'Key belongs to another request');
    return row;
  }
  async function create(Model, ownerId, key, hash, fields) {
    try {
      return (
        await Model.create({
          ...fields,
          ownerId,
          creationKey: key,
          creationFingerprint: hash,
        })
      ).toObject();
    } catch (error) {
      if (error.code !== 11000) throw error;
      return (await replay(Model, ownerId, key, hash)) ?? conflict();
    }
  }
  async function loadList(ownerId, id) {
    const row = await ShoppingList.findOne({ _id: id, ownerId }).lean();
    if (!row) missing();
    return row;
  }
  async function snapshot(ownerId, week, version, previous) {
    const plan = await MealPlan.findOne({ ownerId, week }).lean();
    if (!plan) missing();
    if (version !== undefined && plan.version !== version) conflict();
    const recipes = await readRecipes(ownerId, plan.entries);
    const ids = [...recipes.values()].flatMap((r) =>
      r.ingredients.map((i) => i.ingredientId).filter(Boolean),
    );
    const catalog = await Ingredient.find({ _id: { $in: ids } })
      .select('name group')
      .lean();
    const groups = new Map(
      catalog.map((i) => [String(i._id), shoppingGroup(i.name, i.group)]),
    );
    return {
      planVersion: plan.version,
      items: generateItems(plan.entries, recipes, groups, previous),
      revisions: [...recipes]
        .map(([id, r]) => [id, r.version])
        .sort(([a], [b]) => a.localeCompare(b)),
    };
  }
  async function changeList(row, version, fields) {
    if (row.version !== version) conflict();
    const updated = await ShoppingList.findOneAndUpdate(
      { _id: row._id, ownerId: row.ownerId, version },
      { $set: fields, $inc: { version: 1 } },
      { returnDocument: 'after', runValidators: true },
    ).lean();
    if (!updated) conflict();
    return listDto(updated, true);
  }
  function editable(row, version) {
    if (row.version !== version) conflict();
    if (row.status !== 'active')
      fail(409, 'LIST_ARCHIVED', 'Reopen list before editing items');
  }
  return {
    async week(actor, week) {
      const zone = timezone(actor),
        key = week ?? monday(localDate(zone));
      const row = await MealPlan.findOne({
        ownerId: actor.user._id,
        week: key,
      }).lean();
      return row
        ? planDto(row)
        : { week: key, timezone: zone, version: null, entries: [] };
    },
    async save(actor, week, input, key) {
      const ownerId = actor.user._id,
        query = { ownerId, week };
      if (input.version === null) {
        const hash = fingerprint(['create', week, input.entries]);
        const prior = await replay(MealPlan, ownerId, key, hash);
        if (prior) return planDto(prior);
        await checkEntries(ownerId, input.entries);
        return planDto(
          await create(MealPlan, ownerId, key, hash, {
            week,
            timezone: timezone(actor),
            entries: input.entries,
          }),
        );
      }
      const prior = await MealPlan.findOne(query).lean();
      if (!prior) missing();
      if (prior.version !== input.version) conflict();
      await checkEntries(ownerId, input.entries, prior.entries);
      const row = await MealPlan.findOneAndUpdate(
        { ...query, version: input.version },
        { $set: { entries: input.entries }, $inc: { version: 1 } },
        { returnDocument: 'after', runValidators: true },
      ).lean();
      if (!row) conflict();
      return planDto(row);
    },
    async copy(actor, week, input, key) {
      const ownerId = actor.user._id,
        hash = fingerprint([
          'copy',
          week,
          input.sourceWeek,
          input.sourceVersion,
        ]);
      const prior = await replay(MealPlan, ownerId, key, hash);
      if (prior) return planDto(prior);
      if (await MealPlan.exists({ ownerId, week })) conflict();
      const source = await MealPlan.findOne({
        ownerId,
        week: input.sourceWeek,
      }).lean();
      if (!source) missing();
      if (source.version !== input.sourceVersion) conflict();
      await checkEntries(ownerId, source.entries);
      const entries = source.entries.map((e) => ({
        ...e,
        mealId: randomUUID(),
      }));
      return planDto(
        await create(MealPlan, ownerId, key, hash, {
          week,
          timezone: timezone(actor),
          entries,
        }),
      );
    },
    async lists(actor, query) {
      const filter = { ownerId: actor.user._id };
      if (query.status) filter.status = query.status;
      const [page] = await boundedAggregate(ShoppingList, [
        { $match: filter },
        ...pageFacet({ ...query, sort: '-createdAt' }, {}, [
          {
            $project: {
              name: 1,
              sourceWeek: 1,
              sourcePlanVersion: 1,
              version: 1,
              createdAt: 1,
              status: 1,
              itemCount: { $size: '$items' },
              purchasedCount: {
                $size: {
                  $filter: {
                    input: '$items',
                    as: 'item',
                    cond: '$$item.purchased',
                  },
                },
              },
            },
          },
        ]),
      ]);
      return {
        ...pageResult(page, query),
        rows: page.rows.map((r) => listDto(r)),
      };
    },
    async generate(actor, input, key) {
      const ownerId = actor.user._id,
        hash = fingerprint(input);
      const prior = await replay(ShoppingList, ownerId, key, hash);
      if (prior) return listDto(prior, true);
      const source = await snapshot(ownerId, input.week, input.planVersion);
      const items = source.items.map((i) => ({ ...i, itemId: randomUUID() }));
      return listDto(
        await create(ShoppingList, ownerId, key, hash, {
          name: input.name,
          sourceWeek: input.week,
          sourcePlanVersion: input.planVersion,
          items,
        }),
        true,
      );
    },
    async list(actor, id) {
      return listDto(await loadList(actor.user._id, id), true);
    },
    async edit(actor, id, { version, ...fields }) {
      return changeList(await loadList(actor.user._id, id), version, fields);
    },
    async item(actor, id, itemId, input, method) {
      const row = await loadList(actor.user._id, id);
      editable(row, input.version);
      let items = row.items;
      if (method === 'post') {
        if (items.length >= itemLimit)
          fail(422, 'ITEM_LIMIT', 'Shopping list is full');
        items = [
          ...items,
          {
            ...input.manual,
            itemId: randomUUID(),
            sourceType: 'manual',
            ingredientId: null,
            mergeKey: null,
            note: '',
            purchased: false,
            purchasedAt: null,
          },
        ];
      } else {
        const item = items.find((i) => i.itemId === itemId);
        if (!item) missing();
        if (
          (input.manual || method === 'delete') &&
          item.sourceType === 'generated'
        )
          fail(422, 'GENERATED_ITEM', 'Change its source meal plan');
        if (method === 'delete') items = items.filter((i) => i !== item);
        else {
          Object.assign(item, input.manual);
          if (
            input.purchased !== undefined &&
            input.purchased !== item.purchased
          ) {
            item.purchased = input.purchased;
            item.purchasedAt = item.purchased ? new Date() : null;
          }
        }
      }
      return changeList(row, input.version, { items });
    },
    async resync(actor, id, input, apply) {
      const row = await loadList(actor.user._id, id);
      editable(row, input.version);
      const source = await snapshot(
        actor.user._id,
        row.sourceWeek,
        undefined,
        row.items,
      );
      const hash = fingerprint([id, row.version, source]);
      if (apply && hash !== input.fingerprint) conflict();
      const { items, changes } = resyncItems(row.items, source.items);
      if (apply)
        return changeList(row, input.version, {
          items,
          sourcePlanVersion: source.planVersion,
        });
      return {
        version: row.version,
        planVersion: source.planVersion,
        fingerprint: hash,
        changes,
        manualCount: row.items.filter((i) => i.sourceType !== 'generated')
          .length,
      };
    },
  };
}
