import { createElement as h, useId, useState } from 'react';
import { Link } from '../../app/router.js';
import { Icon } from '../../components/ui/primitives.js';
import { useRead } from '../../services/api.js';
import { useCategoryOptions } from '../category-options.js';
import { button, option, field, readState, useRefresh } from './controls.js';

export const dietLabels = {
  vegetarian: 'Ăn chay',
  vegan: 'Thuần chay',
  'gluten-free': 'Nhãn không gluten',
  'dairy-free': 'Nhãn không sữa',
  'low-carb': 'Ít carbohydrate',
  halal: 'Halal',
};
export function CookingSummary({ session }) {
  const summaryId = useId();
  const [open, show] = useState(false),
    [rev, refresh] = useRefresh(),
    privateRead = { privateRequest: true, revision: session.revision };
  const recipes = useRead(
      open ? '/me/recipes?status=all&limit=1' : null,
      rev,
      privateRead,
    ),
    collections = useRead(
      open ? '/me/collections?limit=1' : null,
      rev,
      privateRead,
    ),
    plan = useRead(open ? '/me/meal-plans/by-week' : null, rev, privateRead);
  return h(
    'section',
    { className: 'cooking-summary', 'aria-labelledby': summaryId + '-toggle' },
    h(
      'button',
      {
        type: 'button',
        id: summaryId + '-toggle',
        className: 'button button-secondary accordion-toggle',
        'aria-expanded': open,
        'aria-controls': summaryId,
        onClick: () => show(!open),
      },
      'Tổng quan bếp của tôi',
      h(
        'span',
        { className: 'accordion-chevron' },
        h(Icon, { name: 'chevronDown', size: 18 }),
      ),
    ),
    h(
      'ul',
      { id: summaryId, className: 'cooking-summary-list', hidden: !open },
      open &&
        [
          [recipes, 'Công thức', '/my/recipes', 'book'],
          [collections, 'Bộ sưu tập', '/my/collections', 'layers'],
          [plan, 'Bữa trong tuần', '/my/meal-plans', 'calendar'],
        ].map(([r, t, url, icon]) =>
          h(
            'li',
            { key: url },
            h(Icon, { name: icon, size: 24 }),
            h(Link, { href: url }, t),
            r.body
              ? h(
                  'strong',
                  null,
                  url === '/my/meal-plans'
                    ? r.body.data.entries.length
                    : r.body.meta.total,
                )
              : h(
                  'div',
                  { className: 'cooking-summary-state' },
                  readState(r, refresh),
                ),
          ),
        ),
    ),
  );
}
export function FoodPreferences({ value, change }) {
  const { options, controls } = useCategoryOptions(),
    [prefix, setPrefix] = useState(''),
    [term, search] = useState(''),
    [names, remember] = useState({});
  const [rev, refresh] = useRefresh(),
    found = useRead(
      term ? '/ingredients?q=' + encodeURIComponent(term) + '&limit=30' : null,
      rev,
    );
  const update = (key, values) => change({ ...value, [key]: values });
  const tags = value.dietaryTags ?? [],
    cats = value.favoriteCategoryIds ?? [],
    excluded = value.excludedIngredientIds ?? [];
  return h(
    'fieldset',
    { className: 'cook-fields' },
    h('legend', null, 'Khẩu vị và nguyên liệu'),
    Object.entries(dietLabels).map(([id, t]) =>
      h(
        'label',
        { key: id, className: 'account-checkbox' },
        h('input', {
          type: 'checkbox',
          checked: tags.includes(id),
          onChange: (e) =>
            update(
              'dietaryTags',
              e.target.checked ? [...tags, id] : tags.filter((v) => v !== id),
            ),
        }),
        t,
      ),
    ),
    field(
      'Thêm danh mục quan tâm',
      h(
        'select',
        {
          'aria-label': 'Thêm danh mục quan tâm',
          value: '',
          onChange: (e) =>
            e.target.value &&
            update('favoriteCategoryIds', [...cats, e.target.value]),
        },
        option('', 'Chọn danh mục'),
        ...options
          .filter((c) => !cats.includes(c.id))
          .map((c) => option(c.id, c.name)),
      ),
    ),
    controls,
    cats.map((id) =>
      h(
        'button',
        {
          type: 'button',
          key: id,
          onClick: () =>
            update(
              'favoriteCategoryIds',
              cats.filter((v) => v !== id),
            ),
        },
        'Bỏ danh mục ' + (options.find((c) => c.id === id)?.name ?? id),
      ),
    ),
    field(
      'Tìm nguyên liệu cần tránh',
      h('input', {
        value: prefix,
        maxLength: 100,
        onChange: (e) => setPrefix(e.target.value),
      }),
    ),
    button('Tra nguyên liệu', () => search(prefix.trim()), !prefix.trim()),
    term &&
      (!found.body
        ? readState(found, refresh)
        : found.body.data.length
          ? field(
              'Thêm nguyên liệu cần tránh',
              h(
                'select',
                {
                  'aria-label': 'Thêm nguyên liệu cần tránh',
                  value: '',
                  onChange: (e) => {
                    const i = found.body.data.find(
                      (x) => x.id === e.target.value,
                    );
                    if (i) {
                      remember({ ...names, [i.id]: i.name });
                      update('excludedIngredientIds', [...excluded, i.id]);
                    }
                  },
                },
                option('', 'Chọn nguyên liệu'),
                ...found.body.data
                  .filter((i) => !excluded.includes(i.id))
                  .map((i) => option(i.id, i.name)),
              ),
            )
          : h('p', null, 'Chưa tìm thấy nguyên liệu.')),
    excluded.map((id) =>
      h(
        'button',
        {
          type: 'button',
          key: id,
          onClick: () =>
            update(
              'excludedIngredientIds',
              excluded.filter((v) => v !== id),
            ),
        },
        'Bỏ loại trừ ' + (names[id] ?? id),
      ),
    ),
  );
}
