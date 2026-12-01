import { createElement as h } from 'react';
import { shiftDate } from '../../../../shared/calendar-week.js';
import { Icon } from '../../components/ui/primitives.js';

export const slots = {
  breakfast: 'Bữa sáng',
  lunch: 'Bữa trưa',
  dinner: 'Bữa tối',
  snack: 'Bữa phụ',
};
export const days = [
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
  'Chủ nhật',
];
export const shortDate = (value) =>
  value.split('-').reverse().slice(0, 2).join('/');
const shortDay = (i) => (i === 6 ? 'CN' : 'T' + (i + 2));

export function WeekCalendar({
  week,
  today,
  selected,
  selectDay,
  entries,
  add,
  edit,
}) {
  const dates = days.map((_, day) => shiftDate(week, day));
  const classes = (day) =>
    [
      selected === day ? 'agenda-day' : 'other-day',
      dates[day] === today ? 'calendar-today' : '',
    ].join(' ');
  return h(
    'div',
    { className: 'week-calendar' },
    h(
      'div',
      {
        role: 'group',
        'aria-label': 'Chọn ngày trong tuần',
        className: 'agenda-selector',
      },
      dates.map((date, day) =>
        h(
          'button',
          {
            key: date,
            type: 'button',
            'aria-label': days[day] + ' ' + shortDate(date),
            'aria-pressed': selected === day,
            onClick: () => selectDay(day),
          },
          shortDay(day),
          h('span', null, date.slice(-2)),
        ),
      ),
    ),
    h(
      'div',
      { className: 'calendar-scroll' },
      h(
        'table',
        null,
        h('caption', { className: 'sr-only' }, 'Lịch thực đơn trong tuần'),
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', { scope: 'col' }, 'Bữa ăn'),
            dates.map((date, day) =>
              h(
                'th',
                { key: date, scope: 'col', className: classes(day) },
                h('span', null, days[day]),
                h('time', { dateTime: date }, shortDate(date)),
                date === today && h('small', null, 'Hôm nay'),
              ),
            ),
          ),
        ),
        h(
          'tbody',
          null,
          Object.entries(slots).map(([slot, label]) =>
            h(
              'tr',
              { key: slot },
              h('th', { scope: 'row' }, label),
              ...days.map((dayName, day) => {
                const meals = entries.filter(
                  (e) => e.slot === slot && e.day === day,
                );
                return h(
                  'td',
                  { key: day, className: classes(day) },
                  meals.map((e) =>
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'calendar-meal',
                        'aria-label':
                          'Sửa ' +
                          (e.title ?? 'món không còn khả dụng') +
                          ' · ' +
                          dayName +
                          ' · ' +
                          label,
                        key: e.mealId,
                        onClick: () => edit(e),
                      },
                      h('strong', null, e.title ?? 'Món không còn khả dụng'),
                      h(
                        'small',
                        null,
                        e.servings + ' khẩu phần',
                        h(Icon, { name: 'edit', size: 13 }),
                      ),
                    ),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'calendar-add',
                      'aria-label': 'Thêm món · ' + dayName + ' · ' + label,
                      onClick: () => add(day, slot),
                      disabled: entries.length >= 56,
                    },
                    h(Icon, { name: 'plus', size: 17 }),
                    h('span', null, 'Thêm món'),
                  ),
                );
              }),
            ),
          ),
        ),
      ),
    ),
  );
}
