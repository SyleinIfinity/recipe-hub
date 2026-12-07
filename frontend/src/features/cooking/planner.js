import { createElement as h, useRef, useState } from 'react';
import { navigate } from '../../app/router.js';
import { useLeaveWarning } from '../../app/leave-warning.js';
import { useRead } from '../../services/api.js';
import { Icon } from '../../components/ui/primitives.js';
import { WorkspaceHeader } from '../../components/kitchen/PersonalWorkspace.js';
import {
  localDate,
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
import { MealPicker } from './meal-picker.js';
import { WeekCalendar, slots, days, shortDate } from './week-calendar.js';
import './workspace.css';
import './planner.css';

const plans = '/me/meal-plans',
  planner = '/my/meal-plans',
  shopping = '/me/shopping-lists';
const queryWeek = (w) => planner + '?week=' + w;
const entryBody = ({ mealId, day, slot, recipeId, servings }) => ({
  mealId,
  day,
  slot,
  recipeId,
  servings,
});
const defaultName = (week) => 'Đi chợ tuần ' + shortDate(week);
export function MealPlanner({ session, search }) {
  const week = new URLSearchParams(search).get('week');
  const [rev, refresh] = useRefresh();
  const read = useRead(
    plans + '/by-week' + (week ? '?week=' + encodeURIComponent(week) : ''),
    rev,
    { privateRequest: true, revision: session.revision },
  );
  return h(
    'section',
    { className: 'cooking-workspace planner-page' },
    h(WorkspaceHeader, {
      title: 'Thực đơn tuần',
      description: 'Chọn món cho từng bữa và chuẩn bị danh sách đi chợ.',
    }),
    read.body
      ? h(WeekEditor, {
          initial: read.body.data,
          session,
          key: session.revision + '/' + read.body.data.week,
        })
      : readState(read, refresh),
  );
}

function MealEdit({ entry, onChange, onClose, onSave, onRemove }) {
  return h(
    DecisionDialog,
    { title: 'Sửa món trong thực đơn', onClose },
    h('h3', null, entry.title ?? 'Món không còn khả dụng'),
    h(
      'form',
      {
        className: 'meal-edit',
        onSubmit: (e) => {
          e.preventDefault();
          onSave();
        },
      },
      field(
        'Ngày',
        h(
          'select',
          {
            value: entry.day,
            onChange: (e) => onChange({ day: Number(e.target.value) }),
          },
          days.map((name, i) => option(i, name)),
        ),
      ),
      field(
        'Bữa',
        h(
          'select',
          {
            value: entry.slot,
            onChange: (e) => onChange({ slot: e.target.value }),
          },
          Object.entries(slots).map(([s, name]) => option(s, name)),
        ),
      ),
      field(
        'Khẩu phần',
        h('input', {
          type: 'number',
          min: 1,
          max: 100,
          step: 1,
          required: true,
          value: entry.servings,
          onChange: (e) =>
            onChange({
              servings: e.target.value ? Number(e.target.value) : '',
            }),
        }),
      ),
      h('button', { className: 'button' }, 'Áp dụng thay đổi món'),
      button('Bỏ món khỏi bữa', onRemove),
    ),
  );
}

function WeekEditor({ initial, session }) {
  const [row, setRow] = useState(initial),
    [entries, setEntries] = useState(initial.entries),
    [picker, setPicker] = useState(null),
    [editing, edit] = useState(null),
    [dialogDirty, setDialogDirty] = useState(false),
    [copyOpen, setCopyOpen] = useState(false),
    [copyRev, retryCopy] = useRefresh(),
    [shoppingName, setName] = useState(defaultName(initial.week)),
    [review, setReview] = useState(0),
    [saved, setSaved] = useState(false);
  const week = row.week,
    today = localDate(row.timezone);
  const [day, selectDay] = useState(() => {
    const index = days.findIndex((_, n) => shiftDate(week, n) === today);
    return index < 0 ? 0 : index;
  });
  const privateRead = { privateRequest: true, revision: session.revision };
  const remote = useRead(
    review ? plans + '/by-week?week=' + week : null,
    review,
    privateRead,
  );
  const previous = shiftDate(week, -7),
    next = shiftDate(week, 7);
  const source = useRead(
    copyOpen ? plans + '/by-week?week=' + previous : null,
    copyRev,
    privateRead,
  );
  const dirty = entries !== row.entries;
  const guard = useRef(false);
  const job = useOperation(() => setReview((n) => n + 1), {
    session: session.body,
    scope: 'planner/' + week,
    onRecovered: success,
  });
  guard.current =
    dirty ||
    dialogDirty ||
    job.busy ||
    job.uncertain ||
    shoppingName !== defaultName(week);
  useLeaveWarning(guard);
  function accept(data) {
    setRow(data);
    setEntries(data.entries);
    setReview(0);
  }
  function success(data, intent) {
    if (intent.path === shopping) {
      guard.current = false;
      navigate('/my/shopping-lists/' + data.listId);
    } else {
      accept(data);
      setSaved(true);
    }
  }
  function run(path, method, body, status = 200) {
    job.run(path, method, body, success, { status, key: crypto.randomUUID() });
  }
  function closeDialog() {
    setPicker(null);
    edit(null);
    setDialogDirty(false);
  }
  const locked = job.locked || Boolean(review);
  const blocked = locked || dirty || !entries.length || row.version === null;
  const stats = [
    new Set(entries.map((e) => e.day + '/' + e.slot)).size + ' bữa',
    new Set(entries.map((e) => e.recipeId)).size + ' món',
    entries.reduce((n, e) => n + e.servings, 0) + ' khẩu phần',
  ];
  const known = entries.filter((e) => e.totalMinutes != null);
  const end = shiftDate(week, 6);
  const firstYear = week.slice(0, 4),
    lastYear = end.slice(0, 4);
  const dateRange =
    shortDate(week) +
    (firstYear === lastYear ? '' : '/' + firstYear) +
    ' – ' +
    shortDate(end) +
    '/' +
    lastYear;
  const dayContext = (d, slot) => days[d] + ' · ' + slots[slot];
  return h(
    'div',
    null,
    h(
      'div',
      { className: 'week-tools' },
      h(
        'div',
        { className: 'week-range' },
        h(
          'button',
          {
            type: 'button',
            'aria-label': 'Tuần trước',
            disabled: !validWeek(previous),
            onClick: () => navigate(queryWeek(previous)),
          },
          h(Icon, { name: 'back', size: 18 }),
        ),
        h('h2', null, dateRange),
        h(
          'button',
          {
            type: 'button',
            'aria-label': 'Tuần sau',
            disabled: !validWeek(next),
            onClick: () => navigate(queryWeek(next)),
          },
          h(Icon, { name: 'forward', size: 18 }),
        ),
      ),
      h(
        'div',
        { className: 'week-jump' },
        button('Tuần hiện tại', () => navigate(planner)),
        h(
          'label',
          null,
          h('span', { className: 'sr-only' }, 'Tuần bắt đầu'),
          h('input', {
            type: 'date',
            min: '1900-01-01',
            max: '2199-12-31',
            value: week,
            onChange: (e) => {
              if (
                e.target.value &&
                e.target.validity.valid &&
                validWeek(monday(e.target.value))
              )
                navigate(queryWeek(monday(e.target.value)));
            },
          }),
        ),
      ),
    ),
    h(
      'div',
      { className: 'week-summary' },
      h('strong', null, stats.join(' · ')),
      h('small', null, 'Múi giờ ' + row.timezone.replaceAll('_', ' ')),
    ),
    h(
      'fieldset',
      {
        className: 'cook-fields week-board',
        disabled: locked,
        'aria-label': 'Chỉnh sửa lịch tuần',
      },
      h(WeekCalendar, {
        week,
        today,
        selected: day,
        selectDay,
        entries,
        add: (d, slot) => setPicker({ day: d, slot }),
        edit,
      }),
    ),
    known.length > 0 &&
      h(
        'p',
        { className: 'week-time' },
        'Tổng thời gian ghi trên công thức: ' +
          known.reduce((n, e) => n + e.totalMinutes, 0) +
          ' phút cho ' +
          known.length +
          '/' +
          entries.length +
          ' lượt món.',
      ),
    h(
      'div',
      { className: 'week-save' },
      h(
        'span',
        { role: 'status' },
        job.uncertain
          ? 'Chưa xác định kết quả'
          : job.stale || review
            ? 'Cần rà soát phiên bản'
            : job.busy
              ? 'Đang xử lý…'
              : dirty
                ? 'Có thay đổi chưa lưu'
                : saved
                  ? 'Đã lưu thực đơn'
                  : 'Chưa có thay đổi',
      ),
      row.version === null &&
        !dirty &&
        button(
          'Sao chép tuần trước',
          () => setCopyOpen(true),
          !validWeek(previous) || locked,
        ),
      button(
        'Lưu thực đơn',
        () =>
          run(plans + '/' + week, 'PUT', {
            version: row.version,
            entries: entries.map(entryBody),
          }),
        locked || (!dirty && (row.version !== null || !entries.length)),
        true,
      ),
    ),
    job.feedback,
    review > 0 &&
      h(
        'section',
        { className: 'week-review', 'aria-label': 'Rà soát bản trên máy chủ' },
        h('h3', null, 'Bản trên máy chủ'),
        remote.body
          ? h(
              'div',
              null,
              h(
                'p',
                null,
                remote.body.data.entries.length + ' lượt món trong tuần.',
              ),
              h(
                'ul',
                null,
                remote.body.data.entries.map((e) =>
                  h(
                    'li',
                    { key: e.mealId },
                    dayContext(e.day, e.slot) +
                      ' · ' +
                      (e.title ?? 'Món không còn khả dụng') +
                      ' · ' +
                      e.servings +
                      ' khẩu phần',
                  ),
                ),
              ),
              button('Dùng bản trên máy chủ', () => {
                accept(remote.body.data);
                setSaved(false);
              }),
              dirty &&
                button('Tiếp tục sửa bản đang soạn', () => {
                  // Keep input. A subsequent save uses the version the owner just reviewed.
                  const latest = new Map(
                    remote.body.data.entries.map((e) => [e.recipeId, e]),
                  );
                  setEntries(
                    entries.map((e) =>
                      latest.has(e.recipeId)
                        ? {
                            ...e,
                            title: latest.get(e.recipeId).title,
                            totalMinutes: latest.get(e.recipeId).totalMinutes,
                          }
                        : e,
                    ),
                  );
                  setRow(remote.body.data);
                  setReview(0);
                }),
            )
          : readState(remote, () => setReview((n) => n + 1)),
      ),
    h(
      'form',
      {
        className: 'week-shopping',
        onSubmit: (e) => {
          e.preventDefault();
          if (!blocked)
            run(
              shopping,
              'POST',
              { week, planVersion: row.version, name: shoppingName.trim() },
              201,
            );
        },
      },
      h(
        'div',
        null,
        h('h3', null, 'Đi chợ theo thực đơn'),
        h(
          'p',
          null,
          !entries.length
            ? 'Thêm món và lưu thực đơn để lập danh sách nguyên liệu.'
            : dirty || row.version === null
              ? 'Lưu thực đơn trước khi lập danh sách nguyên liệu.'
              : 'Tạo danh sách nguyên liệu theo khẩu phần đã lưu.',
        ),
      ),
      field(
        'Tên danh sách đi chợ',
        h('input', {
          value:
            job.intent?.path === shopping ? job.intent.body.name : shoppingName,
          required: true,
          maxLength: 100,
          disabled: blocked,
          onChange: (e) => setName(e.target.value),
        }),
      ),
      h(
        'button',
        {
          className: 'button button-secondary',
          disabled: blocked || !shoppingName.trim(),
        },
        'Tạo danh sách đi chợ',
      ),
    ),
    copyOpen &&
      h(
        DecisionDialog,
        { title: 'Sao chép tuần trước', onClose: () => setCopyOpen(false) },
        source.body
          ? source.body.data.version !== null
            ? h(
                'div',
                null,
                h(
                  'p',
                  null,
                  source.body.data.entries.length +
                    ' lượt món từ tuần ' +
                    shortDate(previous),
                ),
                button(
                  'Xác nhận sao chép',
                  () => {
                    setCopyOpen(false);
                    run(
                      plans + '/' + week + '/copy',
                      'POST',
                      {
                        sourceWeek: previous,
                        sourceVersion: source.body.data.version,
                      },
                      201,
                    );
                  },
                  locked,
                  true,
                ),
              )
            : h('p', null, 'Tuần trước chưa có thực đơn đã lưu.')
          : readState(source, retryCopy),
      ),
    picker &&
      h(MealPicker, {
        session,
        context: dayContext(picker.day, picker.slot),
        onDirty: setDialogDirty,
        onClose: closeDialog,
        onPick: (r, servings) => {
          setEntries([
            ...entries,
            {
              mealId: crypto.randomUUID(),
              ...picker,
              recipeId: r.recipeId,
              servings,
              title: r.title,
              totalMinutes: r.totalMinutes,
            },
          ]);
          selectDay(picker.day);
          closeDialog();
        },
      }),
    editing &&
      h(MealEdit, {
        entry: editing,
        onClose: () => {
          if (!dialogDirty || window.confirm('Bỏ thay đổi của món này?'))
            closeDialog();
        },
        onChange: (patch) => {
          setDialogDirty(true);
          edit({ ...editing, ...patch });
        },
        onSave: () => {
          selectDay(editing.day);
          setEntries(
            entries.map((e) => (e.mealId === editing.mealId ? editing : e)),
          );
          closeDialog();
        },
        onRemove: () => {
          setEntries(entries.filter((e) => e.mealId !== editing.mealId));
          closeDialog();
        },
      }),
  );
}
