import {
  validRecipeQuery,
  recipeQueryLimit,
} from '../../../../shared/recipe-search.js';
import { createElement as h, useState } from 'react';
import { useRead } from '../../services/api.js';
import { Icon, RecipeImage } from '../../components/ui/primitives.js';
import { DecisionDialog } from '../community/report.js';
import { button, field, option, readState, useRefresh } from './controls.js';

const sources = {
  public: ['/recipes', 'Cộng đồng'],
  saved: ['/me/bookmarks', 'Đã lưu'],
  liked: ['/me/favorites', 'Yêu thích'],
  own: ['/me/recipes', 'Công thức của tôi'],
  collections: ['/me/collections', 'Bộ sưu tập'],
};
const limit = 12;
export function MealPicker({ session, context, onPick, onClose, onDirty }) {
  const [source, setSource] = useState('public'),
    [page, setPage] = useState(1),
    [q, setQ] = useState(''),
    [term, search] = useState(''),
    [collection, setCollection] = useState(null),
    [chosen, choose] = useState(null),
    [servings, setServings] = useState(1);
  const [invalid, setInvalid] = useState(false);
  const [rev, refresh] = useRefresh();
  const params = new URLSearchParams({ page, limit });
  if (source === 'own') params.set('status', 'all');
  if (source === 'public' && term) params.set('q', term);
  const path = collection
    ? '/me/collections/' + collection.collectionId
    : sources[source][0] + '?' + params;
  const read = useRead(path, rev, {
    privateRequest: source !== 'public',
    revision: session.revision,
  });
  const data = read.body?.data;
  const rows = collection
    ? data?.items?.slice((page - 1) * limit, page * limit)
    : data;
  const total = collection ? data?.items?.length : read.body?.meta?.total;
  const pages = Math.min(1000, Math.ceil(total / limit));
  const select = (recipe) => {
    choose(recipe);
    setServings(recipe?.servings ?? 1);
    onDirty(Boolean(recipe || q));
  };
  function close() {
    if (
      (!chosen && !q) ||
      window.confirm('Đóng bộ chọn và bỏ lựa chọn đang nhập?')
    )
      onClose();
  }
  return h(
    DecisionDialog,
    { title: 'Thêm món', onClose: close },
    h('p', { className: 'picker-context' }, context),
    chosen
      ? h(
          'form',
          {
            className: 'pick-confirm',
            onSubmit: (e) => {
              e.preventDefault();
              onPick(chosen, Number(servings));
            },
          },
          h('h3', null, chosen.title || 'Công thức chưa đặt tên'),
          field(
            'Khẩu phần',
            h('input', {
              type: 'number',
              min: 1,
              max: 100,
              step: 1,
              required: true,
              value: servings,
              onChange: (e) => setServings(e.target.value),
            }),
          ),
          button('Đổi món', () => select(null)),
          h(
            'button',
            { className: 'button', type: 'submit' },
            'Thêm vào thực đơn',
          ),
        )
      : h(
          'div',
          { className: 'meal-picker' },
          field(
            'Nguồn công thức',
            h(
              'select',
              {
                value: source,
                onChange: (e) => {
                  setSource(e.target.value);
                  setPage(1);
                  setCollection(null);
                },
              },
              ...Object.entries(sources).map(([v, [, title]]) =>
                option(v, title),
              ),
            ),
          ),
          source === 'public' &&
            h(
              'form',
              {
                className: 'pick-search',
                onSubmit: (e) => {
                  e.preventDefault();
                  const value = q.normalize('NFC').trim();
                  if (value && !validRecipeQuery(value))
                    return setInvalid(true);
                  setInvalid(false);
                  setPage(1);
                  search(value);
                },
              },
              field(
                'Tên món',
                h('input', {
                  type: 'search',
                  value: q,
                  'aria-invalid': invalid,
                  'aria-describedby': invalid ? 'meal-search-error' : undefined,
                  onChange: (e) => {
                    setInvalid(false);
                    setQ(e.target.value);
                    onDirty(Boolean(e.target.value));
                  },
                }),
              ),
              h('button', { className: 'button button-secondary' }, 'Tìm món'),
              invalid &&
                h(
                  'p',
                  {
                    role: 'alert',
                    id: 'meal-search-error',
                    className: 'form-error',
                  },
                  `Hãy nhập từ khóa hợp lệ, tối đa ${recipeQueryLimit} ký tự.`,
                ),
            ),
          collection &&
            h(
              'div',
              null,
              h('p', null, collection.name),
              button('Đổi bộ sưu tập', () => {
                setPage(1);
                setCollection(null);
              }),
            ),
          !rows
            ? readState(read, refresh)
            : rows.length
              ? h(
                  'ul',
                  { className: 'pick-rows' },
                  rows.map((row) =>
                    h(
                      'li',
                      { key: row.recipeId ?? row.collectionId },
                      row.coverImageUrl &&
                        h(
                          'div',
                          { className: 'pick-photo' },
                          h(RecipeImage, { url: row.coverImageUrl }),
                        ),
                      h(
                        'button',
                        {
                          type: 'button',
                          onClick: () => {
                            if (row.collectionId) {
                              setCollection(row);
                              setPage(1);
                            } else select(row);
                          },
                        },
                        h(
                          'span',
                          null,
                          row.title || row.name || 'Công thức chưa đặt tên',
                          row.totalMinutes != null &&
                            h('small', null, row.totalMinutes + ' phút'),
                        ),
                        h(Icon, { name: 'arrow', size: 16 }),
                      ),
                    ),
                  ),
                )
              : h('p', null, 'Chưa có kết quả ở nguồn đã chọn.'),
          pages > 1 &&
            h(
              'nav',
              {
                className: 'pick-pages',
                'aria-label': 'Trang công thức để chọn',
              },
              button('Trang trước', () => setPage(page - 1), page === 1),
              h('span', null, page + ' / ' + pages),
              button('Trang sau', () => setPage(page + 1), page >= pages),
            ),
        ),
  );
}
