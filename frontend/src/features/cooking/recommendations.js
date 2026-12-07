import { createElement as h, useState } from 'react';
import { Link } from '../../app/router.js';
import { useRead } from '../../services/api.js';
import {
  WorkspaceEmpty,
  WorkspaceHeader,
} from '../../components/kitchen/PersonalWorkspace.js';
import {
  RecipeCard,
  difficulties,
} from '../../components/kitchen/RecipeCard.js';
import { useCategoryOptions } from '../category-options.js';
import {
  button,
  field,
  option,
  readState,
  useOperation,
  useRefresh,
} from './controls.js';

import { dietLabels } from './account.js';
function Filters({ apply, signed }) {
  const { options, controls } = useCategoryOptions();
  const [exclude, setExclude] = useState(''),
    [prefix, search] = useState(''),
    [excluded, choose] = useState(null);
  const [revision, refresh] = useRefresh();
  const catalog = useRead(
    prefix
      ? '/ingredients?q=' + encodeURIComponent(prefix) + '&limit=20'
      : null,
    revision,
  );
  return h(
    'form',
    {
      className: 'recommend-filters',
      onSubmit: (e) => {
        e.preventDefault();
        const params = new URLSearchParams();
        for (const [key, value] of new FormData(e.currentTarget)) {
          if (value.trim()) params.set(key, value.trim());
        }
        if (excluded) params.set('excluded', excluded.id);
        apply(params.toString());
      },
    },
    field(
      'Nguyên liệu đang có',
      h('input', {
        name: 'pantry',
        placeholder: 'Ví dụ: gừng, thịt gà',
        maxLength: 1500,
      }),
    ),
    field(
      'Thời gian chuẩn bị tối đa (phút)',
      h('input', { name: 'maxPrepMinutes', type: 'number', min: 0, max: 1440 }),
    ),
    field(
      'Tổng thời gian tối đa (phút)',
      h('input', {
        name: 'maxTotalMinutes',
        type: 'number',
        min: 0,
        max: 2880,
      }),
    ),
    field(
      'Độ khó',
      h(
        'select',
        { name: 'difficulty', 'aria-label': 'Độ khó' },
        option('', 'Tất cả'),
        ...Object.entries(difficulties).map(([v, t]) => option(v, t)),
      ),
    ),
    field(
      'Danh mục',
      h(
        'select',
        { name: 'categoryId', 'aria-label': 'Danh mục' },
        option('', 'Tất cả'),
        ...options.map((c) => option(c.id, c.name)),
      ),
    ),
    controls,
    field(
      'Nhãn ăn uống',
      h(
        'select',
        { name: 'dietary', 'aria-label': 'Nhãn ăn uống' },
        option('', 'Tất cả'),
        ...Object.entries(dietLabels).map(([v, t]) => option(v, t)),
      ),
    ),
    h(
      'div',
      null,
      field(
        'Nguyên liệu muốn loại trừ',
        h('input', {
          value: exclude,
          maxLength: 100,
          onChange: (e) => setExclude(e.target.value),
        }),
      ),
      button('Tìm nguyên liệu', () => search(exclude.trim()), !exclude.trim()),
      prefix &&
        (!catalog.body
          ? readState(catalog, refresh)
          : h(
              'div',
              null,
              catalog.body.data.length
                ? field(
                    'Chọn nguyên liệu loại trừ',
                    h(
                      'select',
                      {
                        'aria-label': 'Chọn nguyên liệu loại trừ',
                        value: excluded?.id ?? '',
                        onChange: (e) =>
                          choose(
                            catalog.body.data.find(
                              (i) => i.id === e.target.value,
                            ) ?? null,
                          ),
                      },
                      option('', 'Chọn nguyên liệu'),
                      ...catalog.body.data.map((i) => option(i.id, i.name)),
                    ),
                  )
                : h('p', null, 'Chưa tìm thấy nguyên liệu.'),
            )),
      excluded && button('Bỏ loại trừ ' + excluded.name, () => choose(null)),
    ),
    h(
      'div',
      { className: 'recommend-actions' },
      signed &&
        h(
          'label',
          { className: 'recommend-checkbox' },
          h('input', { type: 'checkbox', name: 'explain', value: '1' }),
          h('span', null, 'Diễn giải ngắn cho món đầu tiên'),
        ),
      h('button', { type: 'submit', className: 'button' }, 'Tìm món phù hợp'),
    ),
  );
}
function FeedbackHistory({ session, revision, changed }) {
  const [page, setPage] = useState(1),
    read = useRead(
      '/me/recommendation-feedback?page=' + page + '&limit=12',
      revision,
      { privateRequest: true, revision: session.revision },
    );
  const job = useOperation(changed);
  return h(
    'section',
    null,
    h('h2', null, 'Phản hồi của tôi'),
    !read.body
      ? readState(read, changed)
      : h(
          'div',
          null,
          read.body.data.length
            ? h(
                'ul',
                { className: 'collection-list' },
                read.body.data.map((f) =>
                  h(
                    'li',
                    { key: f.recipeId },
                    h(
                      'span',
                      null,
                      (f.title ?? 'Món không còn công khai') +
                        ' · ' +
                        (f.feedback === 'positive'
                          ? 'Phù hợp'
                          : 'Không quan tâm'),
                    ),
                    button(
                      'Xóa phản hồi',
                      () =>
                        job.run(
                          '/me/recommendation-feedback/' + f.recipeId,
                          'DELETE',
                          undefined,
                          changed,
                          { status: 204 },
                        ),
                      job.locked,
                    ),
                  ),
                ),
              )
            : h('p', null, 'Chưa có phản hồi.'),
          page > 1 && button('Trang trước', () => setPage(page - 1)),
          page * 12 < read.body.meta.total &&
            button('Trang sau', () => setPage(page + 1)),
        ),
    job.feedback,
  );
}
export function Recommendations({ session }) {
  const [query, apply] = useState(''),
    [revision, refresh] = useRefresh(),
    [history, show] = useState(false);
  const signed = session.status === 'authenticated',
    ready = signed || ['guest', 'expired'].includes(session.status);
  const read = useRead(
    ready
      ? (signed ? '/me/recommendations' : '/discovery/recommendations') +
          (query ? '?' + query : '')
      : null,
    revision,
    { privateRequest: signed, revision: session.revision },
  );
  const job = useOperation(refresh);
  return h(
    'section',
    { className: 'drafts-page cooking-workspace recommendations-page' },
    h(WorkspaceHeader, {
      title: 'Gợi ý món ăn',
      description:
        'Chọn nguyên liệu sẵn có, thời gian nấu và chế độ ăn để tìm công thức phù hợp nhất.',
      actions:
        signed &&
        h(
          'div',
          { className: 'cook-toolbar' },
          h(
            Link,
            { href: '/account/settings', className: 'button button-secondary' },
            'Cài đặt cá nhân hóa',
          ),
          button(history ? 'Ẩn phản hồi' : 'Quản lý phản hồi', () =>
            show(!history),
          ),
        ),
    }),
    h('div', { className: 'recommend-panel' }, h(Filters, { apply, signed })),
    signed &&
      history &&
      h(FeedbackHistory, { session, revision, changed: refresh }),
    job.feedback,
    session.status === 'error'
      ? h(
          'p',
          { role: 'alert' },
          'Chưa xác minh được phiên. ',
          button('Thử lại', session.refresh),
        )
      : !read.body
        ? readState(read, refresh)
        : h(
            'section',
            { className: 'recommend-results' },
            h(
              'div',
              { className: 'recommend-results-head' },
              h(
                'h2',
                null,
                read.body.data.personalized ? 'Món gợi ý cho bạn' : 'Món gợi ý',
              ),
              h(
                'p',
                { className: 'muted' },
                'Đối chiếu theo loại nguyên liệu. Kiểm tra lượng cần dùng và thành phần trong công thức.',
              ),
            ),
            read.body.data.items.length === 0 &&
              h(
                WorkspaceEmpty,
                {
                  icon: 'spark',
                  title: 'Chưa có món đáp ứng bộ lọc',
                },
                'Hãy bỏ bớt điều kiện loại trừ, mở rộng thời gian nấu hoặc thử nhóm nguyên liệu khác.',
              ),
            h(
              'div',
              { className: 'recipe-grid' },
              read.body.data.items.map((r) =>
                h(
                  'article',
                  { key: r.recipe.recipeId, className: 'recommendation-row' },
                  h(RecipeCard, { recipe: r.recipe }),
                  h('p', null, r.reasons.join(' ')),
                  r.matchedIngredients.length > 0 &&
                    h('p', null, 'Đang có: ' + r.matchedIngredients.join(', ')),
                  r.missingIngredients.length > 0 &&
                    h(
                      'p',
                      null,
                      'Cần thêm: ' + r.missingIngredients.join(', '),
                    ),
                  signed &&
                    read.body.data.personalized &&
                    h(
                      'div',
                      { className: 'review-buttons' },
                      ...['positive', 'not_interested'].map((value) =>
                        h(
                          'button',
                          {
                            type: 'button',
                            key: value,
                            className: 'button button-secondary',
                            disabled: job.locked,
                            'aria-pressed': r.feedback === value,
                            onClick: () =>
                              job.run(
                                '/me/recommendation-feedback/' +
                                  r.recipe.recipeId,
                                'PUT',
                                { feedback: value },
                                refresh,
                              ),
                          },
                          value === 'positive' ? 'Phù hợp' : 'Không quan tâm',
                        ),
                      ),
                    ),
                ),
              ),
            ),
          ),
  );
}
