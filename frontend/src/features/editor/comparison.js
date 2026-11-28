import { createElement as h, useMemo, useState } from 'react';
import { Button } from '../../components/ui/primitives.js';
import { RecipeContent } from '../recipes.js';
import {
  editValues,
  serializeRecipe,
  toPreviewModel,
  validateRecipe,
} from './model.js';

const labels = {
  title: 'Tên công thức',
  description: 'Mô tả',
  categoryId: 'Danh mục',
  difficulty: 'Độ khó',
  prepMinutes: 'Phút chuẩn bị',
  cookMinutes: 'Phút nấu',
  servings: 'Khẩu phần',
  tags: 'Nhãn',
  ingredients: 'Nguyên liệu',
  steps: 'Cách làm',
  coverImageAssetId: 'Ảnh bìa',
};
const difficulties = { easy: 'Dễ', medium: 'Trung bình', hard: 'Khó' };
function comparable(values) {
  const row = serializeRecipe(values);
  row.tags = [
    ...new Set(
      row.tags.map((tag) => tag.normalize('NFC').trim().toLowerCase()),
    ),
  ];
  row.coverImageAssetId ??= null;
  for (const step of row.steps) step.imageAssetId ??= null;
  return row;
}
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function compareRecipe(base, local, remote) {
  const start = comparable(base),
    mine = comparable(local),
    latest = comparable(remote);
  const knownSteps = new Set(latest.steps.map((s) => s.stepId));
  const slots = (steps) =>
    steps
      .filter((s) => s.imageAssetId)
      .map((s) => s.stepId + '/' + s.imageAssetId)
      .sort();
  return Object.keys(labels)
    .filter(
      (key) => !same(start[key], mine[key]) || !same(start[key], latest[key]),
    )
    .map((key) => {
      const localChanged = !same(start[key], mine[key]);
      const remoteChanged = !same(start[key], latest[key]);
      const restricted =
        (key === 'coverImageAssetId' && mine[key] !== latest[key]) ||
        (key === 'steps' &&
          (!same(slots(mine.steps), slots(latest.steps)) ||
            mine.steps.some((s) => s.stepId && !knownSteps.has(s.stepId))));
      const differs = !same(mine[key], latest[key]);
      const suggested =
        restricted || (localChanged && remoteChanged && differs)
          ? ''
          : localChanged
            ? 'local'
            : 'remote';
      return { key, restricted, suggested, differs };
    });
}
function display(key, value, categories) {
  if (key === 'ingredients' || key === 'steps')
    return value.length
      ? h(
          'ol',
          null,
          value.map((r, i) =>
            h(
              'li',
              { key: r.key || r.stepId || i },
              key === 'ingredients'
                ? [
                    r.name,
                    r.quantityText ||
                      [r.quantity, r.unit]
                        .filter((v) => v != null && v !== '')
                        .join(' '),
                    r.note,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : [
                    r.instruction,
                    r.durationMinutes !== '' && r.durationMinutes != null
                      ? r.durationMinutes + ' phút'
                      : null,
                    r.imageAssetId ? 'Có ảnh' : null,
                  ]
                    .filter(Boolean)
                    .join(' · '),
            ),
          ),
        )
      : 'Chưa có';
  if (key === 'categoryId')
    return (
      categories.find((c) => c.id === value)?.name ||
      (value ? 'Danh mục ngoài danh sách' : 'Chưa chọn')
    );
  if (key === 'difficulty') return difficulties[value] || 'Chưa chọn';
  if (key === 'tags') return value.join(', ') || 'Chưa có';
  if (key === 'coverImageAssetId') return value ? 'Có ảnh bìa' : 'Chưa có ảnh';
  return value == null || value === '' ? 'Chưa nhập' : String(value);
}
export function ConflictReview({
  base,
  local,
  remote,
  categories,
  author,
  onApply,
  onDiscard,
  onClose,
}) {
  const baseline = useMemo(() => editValues(base), [base]);
  const latest = useMemo(() => editValues(remote), [remote]);
  const rows = compareRecipe(baseline, local, latest);
  const [choices, setChoices] = useState({});
  const proposal = { ...latest };
  let complete = true;
  for (const row of rows) {
    const side = choices[row.key] ?? row.suggested;
    if (!side) complete = false;
    if (side === 'local' && !row.restricted) proposal[row.key] = local[row.key];
  }
  const issues = validateRecipe(proposal, remote.status === 'published');
  const compatible =
    base.status === remote.status && remote.moderationStatus === 'normal';
  return h(
    'section',
    { className: 'editor-review conflict-review' },
    h('h2', null, 'Bản trên máy chủ'),
    h(
      'p',
      null,
      'Phiên bản ' +
        remote.version +
        ' · Đối chiếu với bản ' +
        base.version +
        ' lúc bắt đầu soạn.',
    ),
    !compatible &&
      h(
        'p',
        { role: 'status' },
        'Trạng thái công thức đã thay đổi. Bạn có thể sao chép nội dung đang soạn trước khi nạp bản máy chủ.',
      ),
    rows.map(({ key, restricted, suggested, differs }) =>
      h(
        'section',
        { key, className: 'conflict-field' },
        h('h3', null, labels[key]),
        h(
          'div',
          { className: 'conflict-columns' },
          [
            ['remote', 'Máy chủ', latest],
            ['local', 'Đang soạn', local],
          ].map(([side, title, v]) =>
            h(
              'div',
              { key: side },
              h('strong', null, title),
              h('div', null, display(key, v[key], categories)),
            ),
          ),
        ),
        h(
          'details',
          null,
          h('summary', null, 'Lúc bắt đầu soạn'),
          display(key, baseline[key], categories),
        ),
        restricted &&
          h(
            'p',
            null,
            'Giữ ảnh và bước hiện hành của máy chủ. Bạn có thể chỉnh lại sau khi đối chiếu.',
          ),
        compatible &&
          differs &&
          h(
            'label',
            null,
            'Chọn ' + labels[key].toLocaleLowerCase('vi'),
            h(
              'select',
              {
                value: choices[key] ?? suggested,
                onChange: (e) =>
                  setChoices({ ...choices, [key]: e.target.value }),
              },
              h('option', { value: '' }, 'Chọn phiên bản'),
              h('option', { value: 'remote' }, 'Bản máy chủ'),
              !restricted && h('option', { value: 'local' }, 'Bản đang soạn'),
            ),
          ),
      ),
    ),
    rows.length === 0 && h('p', null, 'Nội dung hai bản giống nhau.'),
    complete &&
      compatible &&
      h(
        'details',
        null,
        h('summary', null, 'Xem trước kết quả đối chiếu'),
        h(RecipeContent, {
          preview: true,
          recipe: toPreviewModel(proposal, author),
          categoryName: categories.find((c) => c.id === proposal.categoryId)
            ?.name,
        }),
      ),
    complete &&
      compatible &&
      Object.keys(issues).length > 0 &&
      h(
        'p',
        { role: 'status' },
        'Cần kiểm tra ' +
          Object.keys(issues).length +
          ' trường trong bản soạn trước khi lưu.',
      ),
    h(
      'div',
      { className: 'conflict-actions' },
      compatible &&
        h(
          Button,
          { disabled: !complete, onClick: () => onApply(proposal, issues) },
          'Áp dụng vào bản soạn',
        ),
      h(
        Button,
        { className: 'button-secondary', onClick: onDiscard },
        'Dùng bản máy chủ',
      ),
      h(
        Button,
        { className: 'button-secondary', onClick: onClose },
        'Đóng đối chiếu',
      ),
    ),
  );
}
