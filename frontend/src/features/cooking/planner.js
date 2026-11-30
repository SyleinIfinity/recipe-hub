import { createElement as h, useState } from 'react';
import { Link, navigate } from '../../app/router.js';
import { useRead } from '../../services/api.js';
import {
  monday,
  shiftDate,
  validWeek,
} from '../../../../shared/calendar-week.js';
import {
  button,
  field,
  option,
  readState,
  useRefresh,
  useOperation,
} from './controls.js';
import { DecisionDialog } from '../community/report.js';
import './workspace.css';

const slots = {
  breakfast: 'Bữa sáng',
  lunch: 'Bữa trưa',
  dinner: 'Bữa tối',
  snack: 'Bữa phụ',
};
const days = [
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
  'Chủ nhật',
];
const plans = '/me/meal-plans',
  planner = '/my/meal-plans';
const queryWeek = (w) => planner + '?week=' + w;
const shortDate = (value) => value.split('-').reverse().slice(0, 2).join('/');
function Picker({ session, onPick, onClose }) {
  const [source, setSource] = useState('public'),
    [page, setPage] = useState(1),
    [q, setQ] = useState(''),
    [term, search] = useState(''),
    [collection, setCollection] = useState(null);
  const [rev, refresh] = useRefresh();
  const paths = {
    public: '/recipes',
    saved: '/me/bookmarks',
    liked: '/me/favorites',
    own: '/me/recipes',
    collections: '/me/collections',
  };
  const path = collection
    ? '/me/collections/' + collection
    : paths[source] +
      '?page=' +
      page +
      '&limit=12' +
      (source === 'own' ? '&status=all' : '') +
      (source === 'public' && term ? '&q=' + encodeURIComponent(term) : '');
  const read = useRead(path, rev, {
    privateRequest: source !== 'public',
    revision: session.revision,
  });
  const data = read.body?.data,
    rows = collection ? data?.items : data;
  return h(
    DecisionDialog,
    { title: 'Chọn công thức', onClose, locked: false },
    field(
      'Nguồn công thức',
      h(
        'select',
        {
          'aria-label': 'Nguồn công thức',
          value: source,
          onChange: (e) => {
            setSource(e.target.value);
            setPage(1);
            setCollection(null);
          },
        },
        ...[
          ['public', 'Cộng đồng'],
          ['own', 'Của tôi'],
          ['saved', 'Đã lưu'],
          ['liked', 'Yêu thích'],
          ['collections', 'Bộ sưu tập'],
        ].map(([v, t]) => option(v, t)),
      ),
    ),
    source === 'public' &&
      h(
        'form',
        {
          onSubmit: (e) => {
            e.preventDefault();
            setPage(1);
            search(q.trim());
          },
        },
        field(
          'Tên món',
          h('input', {
            value: q,
            maxLength: 120,
            onChange: (e) => setQ(e.target.value),
          }),
        ),
        h('button', { className: 'button' }, 'Tìm món'),
      ),
    collection && button('Đổi bộ sưu tập', () => setCollection(null)),
    !rows
      ? readState(read, refresh)
      : rows.length
        ? h(
            'ul',
            { className: 'kitchen-picks' },
            rows.map((r) =>
              h(
                'li',
                { key: r.recipeId ?? r.collectionId },
                button(r.title || r.name || 'Công thức chưa đặt tên', () =>
                  r.collectionId ? setCollection(r.collectionId) : onPick(r),
                ),
              ),
            ),
          )
        : h('p', null, 'Chưa có món hoặc bộ sưu tập ở trang này.'),
    read.body?.meta &&
      h(
        'div',
        { className: 'review-buttons' },
        page > 1 && button('Trang trước', () => setPage(page - 1)),
        page * 12 < read.body.meta.total &&
          button('Trang sau', () => setPage(page + 1)),
      ),
  );
}
export function MealPlanner({ session, search }) {
  const week = new URLSearchParams(search).get('week');
  const [rev, refresh] = useRefresh(),
    read = useRead(
      plans + '/by-week' + (week ? '?week=' + encodeURIComponent(week) : ''),
      rev,
      { privateRequest: true, revision: session.revision },
    );
  return h(
    'section',
    { className: 'drafts-page cooking-workspace' },
    h(Link, { href: '/my/recipes' }, 'Thư viện công thức'),
    h('h1', null, 'Thực đơn tuần'),
    read.body
      ? h(WeekEditor, {
          row: read.body.data,
          session,
          refresh,
          key: read.body.data.week,
        })
      : readState(read, refresh),
  );
}
function WeekEditor({ row, session, refresh }) {
  const [entries, set] = useState(row.entries),
    [picker, pick] = useState(null),
    [copyOpen, setCopyOpen] = useState(false),
    [shoppingName, setName] = useState('Đi chợ tuần ' + shortDate(row.week));
  const job = useOperation(refresh),
    dirty = entries !== row.entries;
  function go(url) {
    if (!dirty || window.confirm('Rời tuần này và bỏ các thay đổi chưa lưu?'))
      navigate(url);
  }
  const setEntry = (id, patch) =>
    set(entries.map((e) => (e.mealId === id ? { ...e, ...patch } : e)));
  function save() {
    const clean = entries.map(({ mealId, day, slot, recipeId, servings }) => ({
      mealId,
      day,
      slot,
      recipeId,
      servings,
    }));
    job.run(
      plans + '/' + row.week,
      'PUT',
      { version: row.version, entries: clean },
      refresh,
      { key: crypto.randomUUID() },
    );
  }
  const previous = shiftDate(row.week, -7);
  const source = useRead(
    copyOpen ? plans + '/by-week?week=' + previous : null,
    0,
    { privateRequest: true, revision: session.revision },
  );
  const known = entries.filter((e) => e.totalMinutes != null);
  return h(
    'div',
    null,
    h(
      'fieldset',
      { className: 'cook-fields', disabled: job.locked },
      h(
        'div',
        { className: 'cook-toolbar' },
        button(
          'Tuần trước',
          () => go(queryWeek(previous)),
          !validWeek(previous),
        ),
        field(
          'Tuần bắt đầu',
          h('input', {
            type: 'date',
            min: '1900-01-01',
            max: '2199-12-31',
            value: row.week,
            onChange: (e) =>
              e.target.validity.valid &&
              e.target.value &&
              go(queryWeek(monday(e.target.value))),
          }),
        ),
        button(
          'Tuần sau',
          () => go(queryWeek(shiftDate(row.week, 7))),
          !validWeek(shiftDate(row.week, 7)),
        ),
        button('Tuần hiện tại', () => go(planner)),
      ),
      h(
        'p',
        null,
        row.timezone +
          ' · ' +
          entries.length +
          ' bữa · ' +
          new Set(entries.map((e) => e.recipeId)).size +
          ' món · ' +
          entries.reduce((n, e) => n + Number(e.servings), 0) +
          ' khẩu phần',
      ),
      entries.length > 0 &&
        h(
          'p',
          null,
          known.length
            ? `Tổng thời gian ghi trên công thức: ${known.reduce((n, e) => n + e.totalMinutes, 0)} phút cho ${known.length}/${entries.length} bữa.`
            : 'Các công thức trong tuần chưa có thời gian ước lượng.',
        ),
      h(
        'div',
        { className: 'week-days' },
        days.map((label, day) =>
          h(
            'section',
            { key: label, className: 'week-day' },
            h('h2', null, label + ' · ' + shortDate(shiftDate(row.week, day))),
            entries
              .filter((e) => e.day === day)
              .map((e) =>
                h(
                  'div',
                  { className: 'meal-entry', key: e.mealId },
                  h('strong', null, e.title ?? 'Món không còn khả dụng'),
                  h(
                    'div',
                    { className: 'cook-toolbar' },
                    field(
                      'Bữa',
                      h(
                        'select',
                        {
                          'aria-label': 'Bữa',
                          value: e.slot,
                          onChange: (ev) =>
                            setEntry(e.mealId, { slot: ev.target.value }),
                        },
                        ...Object.entries(slots).map(([v, t]) => option(v, t)),
                      ),
                    ),
                    field(
                      'Ngày',
                      h(
                        'select',
                        {
                          'aria-label': 'Ngày',
                          value: e.day,
                          onChange: (ev) =>
                            setEntry(e.mealId, {
                              day: Number(ev.target.value),
                            }),
                        },
                        ...days.map((t, i) => option(i, t)),
                      ),
                    ),
                    field(
                      'Khẩu phần',
                      h('input', {
                        type: 'number',
                        min: 1,
                        max: 100,
                        value: e.servings,
                        onChange: (ev) =>
                          setEntry(e.mealId, {
                            servings:
                              ev.target.value === ''
                                ? ''
                                : Number(ev.target.value),
                          }),
                      }),
                    ),
                    button('Bỏ bữa', () =>
                      set(entries.filter((x) => x.mealId !== e.mealId)),
                    ),
                  ),
                ),
              ),
            button(
              'Thêm món · ' + label,
              () => pick(day),
              entries.length >= 56,
            ),
          ),
        ),
      ),
      h(
        'div',
        { className: 'cook-toolbar' },
        button(
          'Lưu thực đơn',
          save,
          (!dirty && row.version !== null) ||
            entries.some(
              (e) =>
                !Number.isInteger(e.servings) ||
                e.servings < 1 ||
                e.servings > 100,
            ),
          true,
        ),
        row.version === null &&
          !dirty &&
          button(
            'Sao chép tuần trước',
            () => setCopyOpen(true),
            !validWeek(previous),
          ),
        h(Link, { href: '/my/shopping-lists' }, 'Danh sách đi chợ'),
      ),
    ),
    copyOpen &&
      h(
        DecisionDialog,
        {
          title: 'Sao chép tuần trước',
          locked: job.locked,
          onClose: () => setCopyOpen(false),
        },
        source.body
          ? source.body.data.version !== null
            ? h(
                'div',
                null,
                h(
                  'p',
                  null,
                  source.body.data.entries.length + ' bữa từ tuần ' + previous,
                ),
                button(
                  'Xác nhận sao chép',
                  () => {
                    setCopyOpen(false);
                    job.run(
                      plans + '/' + row.week + '/copy',
                      'POST',
                      {
                        sourceWeek: previous,
                        sourceVersion: source.body.data.version,
                      },
                      refresh,
                      { status: 201, key: crypto.randomUUID() },
                    );
                  },
                  job.locked,
                  true,
                ),
              )
            : h('p', null, 'Tuần trước chưa có thực đơn đã lưu.')
          : readState(source, () => setCopyOpen(false)),
      ),
    job.feedback,
    row.version !== null &&
      h(
        'form',
        {
          className: 'cook-toolbar',
          onSubmit: (e) => {
            e.preventDefault();
            job.run(
              '/me/shopping-lists',
              'POST',
              { week: row.week, planVersion: row.version, name: shoppingName },
              (r) => navigate('/my/shopping-lists/' + r.listId),
              { key: crypto.randomUUID(), status: 201 },
            );
          },
        },
        field(
          'Tên danh sách đi chợ',
          h('input', {
            value: shoppingName,
            onChange: (e) => setName(e.target.value),
            required: true,
            maxLength: 100,
            disabled: job.locked,
          }),
        ),
        h(
          'button',
          {
            className: 'button',
            disabled: job.locked || dirty || !entries.length,
          },
          'Tạo danh sách đi chợ',
        ),
      ),
    picker !== null &&
      h(Picker, {
        session,
        onClose: () => pick(null),
        onPick: (r) => {
          set([
            ...entries,
            {
              mealId: crypto.randomUUID(),
              day: picker,
              slot: 'dinner',
              recipeId: r.recipeId,
              servings: r.servings ?? 1,
              title: r.title,
              totalMinutes: r.totalMinutes,
            },
          ]);
          pick(null);
        },
      }),
  );
}
