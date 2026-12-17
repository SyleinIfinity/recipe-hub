import { expect, it } from 'vitest';
import { monday, localDate } from '../../../shared/calendar-week.js';
import { week } from '../../src/modules/cooking/cooking.validation.js';
import {
  resyncItems,
  fingerprint,
  generateItems,
} from '../../src/modules/cooking/shopping-snapshot.js';
it('assigns local Mondays across year boundaries and DST', () => {
  const instant = new Date('2027-01-03T17:30:00Z');
  expect(monday(localDate('Asia/Ho_Chi_Minh', instant))).toBe('2027-01-04');
  expect(monday(localDate('America/New_York', instant))).toBe('2026-12-28');
  expect(
    monday(localDate('America/New_York', new Date('2026-03-09T03:30:00Z'))),
  ).toBe('2026-03-02');
  expect(week.safeParse('2027-02-31').success).toBe(false);
});
it('retains purchased items detached from source and only merges compatible quantities', () => {
  const generated = generateItems(
    [{ mealId: 'one', recipeId: 'r', servings: 2 }],
    new Map([
      [
        'r',
        {
          servings: 2,
          ingredients: [
            { name: 'Nước', quantity: 0.2, unit: 'l', order: 1 },
            { name: 'Nước', quantity: 100, unit: 'ml', order: 2 },
            { name: 'Nước', quantity: 100, unit: 'g', order: 3 },
            { name: 'Muối', quantityText: 'ít', order: 4 },
            { name: 'Muối', quantityText: 'ít', order: 5 },
          ],
        },
      ],
    ]),
    new Map(),
  );
  expect(generated.map((i) => i.quantity)).toEqual([300, 100, null, null]);
  const prior = {
    ...generated[0],
    itemId: 'stable',
    purchased: true,
    purchasedAt: new Date(),
  };
  const result = resyncItems([prior], []);
  expect(result.items[0]).toMatchObject({
    itemId: 'stable',
    sourceType: 'retained',
    purchased: true,
    mergeKey: null,
  });
  expect(
    resyncItems([prior], [{ ...generated[0], quantity: 100 }]).items[0],
  ).toMatchObject({ itemId: 'stable', purchased: true });
});

import { localExplainer } from '../../src/modules/recommendations/explanation.js';
it('never sends identity or recipe text to the local explainer and falls back if disabled, malformed or unavailable', async () => {
  const recipe = {
    title: 'PRIVATE TEXT',
    totalMinutes: 10,
    difficulty: 'easy',
    ratingSummary: { ratingCount: 0, averageRating: null },
  };
  const first = 'Tổng thời gian theo tác giả là 10 phút.';
  const broken = () => {
    throw new Error('offline');
  };
  expect(
    await localExplainer('', () => {
      throw new Error('disabled');
    })(recipe),
  ).toBe(first);
  expect(await localExplainer('test', broken)(recipe)).toBe(first);
  const stub = (value) => async (url, options) => {
    expect(url).toBe('http://127.0.0.1:11434/api/generate');
    expect(options.body).not.toContain(recipe.title);
    return Response.json({
      done: true,
      response: JSON.stringify({ choice: value }),
    });
  };
  expect(await localExplainer('test', stub(1))(recipe)).toBe(
    'Tác giả xếp món ở mức dễ.',
  );
  expect(await localExplainer('test', stub('invented answer'))(recipe)).toBe(
    first,
  );
});

it('uses deterministic explanations while the local model is busy or its minute quota is spent', async () => {
  const recipe = {
    totalMinutes: 10,
    difficulty: 'easy',
    ratingSummary: { ratingCount: 0, averageRating: null },
  };
  const fallback = 'Tổng thời gian theo tác giả là 10 phút.';
  const selected = 'Tác giả xếp món ở mức dễ.';
  let release;
  let calls = 0;
  const explain = localExplainer('test', async () => {
    if (++calls === 1)
      await new Promise((resolve) => {
        release = resolve;
      });
    return Response.json({
      done: true,
      response: JSON.stringify({ choice: 1 }),
    });
  });
  const pending = explain(recipe);
  expect(await explain(recipe)).toBe(fallback);
  release();
  expect(await pending).toBe(selected);
  for (let i = 1; i < 8; i++) expect(await explain(recipe)).toBe(selected);
  expect(await explain(recipe)).toBe(fallback);
  expect(calls).toBe(8);
});

it('QA-007 groups exact identities in base units, separating notes, units and distinct IDs', () => {
  const row = { ingredientId: 'a', name: 'Sữa tươi', quantity: 1, unit: 'lít' };
  const ingredients = [
    row,
    { ...row, name: 'Sữa', quantity: 250, unit: 'ml' },
    { ...row, ingredientId: 'b' },
    { ...row, unit: 'g', quantity: 500 },
    { ...row, unit: 'kg' },
    ...['củ', 'quả', 'tép', 'muỗng'].map((unit) => ({ ...row, unit })),
    { ...row, note: 'để riêng' },
    { ...row, ingredientId: null },
    { ...row, ingredientId: null, name: 'Sữa tươi A' },
    { name: 'Nước mắm', quantityText: 'vừa đủ' },
    { name: 'Lạ', quantity: 1 },
  ];
  const result = generateItems(
    [{ recipeId: 'r', servings: 2 }],
    new Map([['r', { servings: 2, ingredients }]]),
    new Map([['b', 'Hàng lạnh']]),
  );
  expect(result.map((i) => [i.quantity, i.unit])).toEqual([
    [1250, 'ml'],
    [1000, 'ml'],
    [1500, 'g'],
    [1, 'củ'],
    [1, 'quả'],
    [1, 'tép'],
    [1, 'muỗng'],
    [1000, 'ml'],
    [1000, 'ml'],
    [1000, 'ml'],
    [null, ''],
    [1, ''],
  ]);
  expect(result[0].group).toBe('Trứng & sữa');
  expect(result[1].group).toBe('Hàng lạnh');
  expect(result.at(-2).group).toBe('Gia vị & nước sốt');
  expect(result.at(-1).group).toBe('Khác');
});

it('QA-007 preserves a purchased legacy litre bucket and manual items through explicit resync', () => {
  const old = {
    itemId: 'litres',
    sourceType: 'generated',
    quantity: 1,
    unit: 'lít',
    name: 'Sữa',
    mergeKey: fingerprint(['sữa', false, 'lít', '', '', null]),
    purchased: true,
    purchasedAt: new Date(),
  };
  const manual = {
    ...old,
    sourceType: 'manual',
    mergeKey: null,
    itemId: 'manual',
  };
  const existing = [old, manual];
  const generated = generateItems(
    [{ recipeId: 'recipe', servings: 1 }],
    new Map([
      [
        'recipe',
        {
          servings: 1,
          ingredients: [{ name: 'Sữa', quantity: 1, unit: 'LÍT' }],
        },
      ],
    ]),
    new Map(),
    existing,
  );
  const result = resyncItems(existing, generated);
  expect(result.changes.map((i) => i.change)).toEqual(['unchanged']);
  expect(result.items).toHaveLength(2);
  expect(result.items[0]).toMatchObject({
    itemId: old.itemId,
    purchased: true,
    purchasedAt: old.purchasedAt,
  });
  expect(result.items[1]).toEqual(manual);
});
it('QA-006 sums three fractional servings before presentation', () => {
  const items = generateItems(
    Array.from({ length: 3 }, () => ({ recipeId: 'r', servings: 1 })),
    new Map([
      [
        'r',
        {
          servings: 3,
          ingredients: [{ name: 'Cà chua', quantity: 400, unit: 'g' }],
        },
      ],
    ]),
    new Map(),
  );
  expect(items[0].quantity).toBe(400);
});
