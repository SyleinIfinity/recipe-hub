import { createElement as h, useEffect, useId, useRef, useState } from 'react';
import { requestApi, useRead } from '../../services/api.js';
import { ErrorState, Icon } from '../../components/ui/primitives.js';
import { Link } from '../../app/router.js';
import { confirmResponse } from '../account/forms.js';
import '../../styles/reviews.css';

const levels = [1, 2, 3, 4, 5];
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
export function RatingLabel({ summary }) {
  if (!summary?.ratingCount || !Number.isFinite(summary.averageRating))
    return null;
  return h(
    'span',
    { className: 'review-score' },
    h(
      'span',
      { className: 'review-star-icon', 'aria-hidden': true },
      h(Icon, { name: 'star', size: 15, filled: true }),
    ),
    number.format(summary.averageRating) +
      '/5 · ' +
      summary.ratingCount +
      ' đánh giá',
  );
}

function validOwnState(data) {
  return (
    ['none', 'restricted', 'deleted'].includes(data?.state) ||
    (data?.state === 'active' &&
      levels.includes(data.rating) &&
      typeof data.content === 'string')
  );
}
function ReviewForm({ initial, path, changed, unavailable }) {
  const group = useId();
  const [stored, setStored] = useState(initial);
  const [rating, setRating] = useState(initial.rating ?? null);
  const [content, setContent] = useState(initial.content ?? '');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [uncertain, setUncertain] = useState(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function reconcile(intent) {
    const { data } = await requestApi(path, { contextSensitive: true });
    if (!mounted.current) return;
    if (!validOwnState(data)) throw new Error('Invalid review state');
    setStored(data);
    setUncertain(null);
    const matches =
      intent.method === 'DELETE'
        ? data.state === 'deleted'
        : data.state === 'active' &&
          data.rating === intent.rating &&
          data.content === intent.content;
    if (matches) {
      setRating(data.rating ?? null);
      setContent(data.content ?? '');
    }
    setNotice(
      matches
        ? intent.method === 'DELETE'
          ? 'Đã xóa đánh giá.'
          : 'Đã lưu đánh giá.'
        : 'Đã đọc lại đánh giá. Nội dung trên máy chủ khác với yêu cầu vừa gửi. Bạn có thể kiểm tra lại trước khi gửi.',
    );
    changed();
  }

  async function submit(method) {
    if (busy.current) return;
    if (
      method === 'DELETE' &&
      !window.confirm('Xóa đánh giá của bạn về món này?')
    )
      return;
    busy.current = true;
    setPending(true);
    setNotice('');
    const intent = uncertain ?? {
      method,
      rating,
      content: content.trim().normalize('NFC'),
    };
    try {
      if (!uncertain) {
        try {
          const result = await requestApi(path, {
            method,
            body:
              method === 'PUT'
                ? { rating, content: intent.content }
                : undefined,
          });
          if (!mounted.current) return;
          confirmResponse(
            result,
            method === 'DELETE'
              ? 204
              : result?.http?.status === 201
                ? 201
                : 200,
          );
        } catch (error) {
          if (!error.mutationOutcomeUncertain && error.code !== 'REVIEW_HIDDEN')
            throw error;
        }
      }
      if (!mounted.current) return;
      setUncertain(intent);
      await reconcile(intent);
    } catch (error) {
      if (!mounted.current) return;
      if (error.status === 404) unavailable();
      setNotice(
        error.status === 422
          ? 'Kiểm tra số sao và nhận xét. Nhập một dòng, tối đa 1.000 ký tự và tránh ký tự điều khiển hoặc dấu < >.'
          : error.status === 429
            ? 'Bạn vừa thao tác nhiều lần. Vui lòng đợi rồi thử lại.'
            : 'Chưa xác nhận được đánh giá. Nội dung bạn nhập vẫn được giữ.',
      );
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  }
  if (stored.state === 'restricted')
    return h(
      'p',
      { role: 'status' },
      'Đánh giá của bạn đang bị hạn chế theo quyết định kiểm duyệt.',
    );
  return h(
    'form',
    {
      className: 'review-form',
      onSubmit: (e) => {
        e.preventDefault();
        submit('PUT');
      },
    },
    stored.state === 'deleted' &&
      h(
        'p',
        null,
        'Bạn đã xóa đánh giá trước đây. Bạn có thể đánh giá lại món này.',
      ),
    h(
      'fieldset',
      { disabled: pending || Boolean(uncertain) },
      h('legend', null, 'Đánh giá của bạn'),
      h(
        'div',
        { className: 'review-stars' },
        levels.map((n) =>
          h(
            'label',
            { key: n },
            h('input', {
              type: 'radio',
              name: group,
              'aria-label': n + ' sao',
              value: n,
              required: true,
              checked: rating === n,
              onChange: () => setRating(n),
            }),
            h(
              'span',
              { className: 'review-star-icon', 'aria-hidden': true },
              h(Icon, { name: 'star', size: 18, filled: n <= rating }),
            ),
          ),
        ),
      ),
      h(
        'label',
        null,
        'Nhận xét (không bắt buộc)',
        h('input', {
          type: 'text',
          maxLength: 1000,
          value: content,
          onChange: (e) => setContent(e.target.value),
        }),
      ),
      h(
        'div',
        { className: 'review-buttons' },
        h(
          'button',
          { type: 'submit', className: 'button' },
          pending ? 'Đang kiểm tra…' : 'Lưu đánh giá',
        ),
        stored.state === 'active' &&
          h(
            'button',
            {
              type: 'button',
              className: 'button button-secondary',
              onClick: () => submit('DELETE'),
            },
            'Xóa đánh giá',
          ),
      ),
    ),
    notice && h('p', { role: 'status' }, notice),
    uncertain &&
      !pending &&
      h(
        'button',
        {
          type: 'button',
          className: 'button button-secondary',
          onClick: () => submit('CHECK'),
        },
        'Kiểm tra trên máy chủ',
      ),
  );
}

export function Reviews({ recipe, session, unavailable }) {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [ownReload, setOwnReload] = useState(0);
  const base = '/recipes/' + recipe.recipeId;
  const signed = session?.status === 'authenticated';
  const owner = signed && session.body.data.id === recipe.author?.id;
  const list = useRead(base + '/reviews?page=' + page + '&limit=5', reload);
  const path = base + '/my-review';
  const own = useRead(signed && !owner ? path : null, ownReload, {
    privateRequest: true,
    revision: session?.revision,
  });
  const { data: rows, distribution, summary, meta } = list.body ?? {};
  const denied = list.error?.status === 404 || own.error?.status === 404;
  useEffect(() => {
    if (denied) unavailable();
  }, [denied, unavailable]);
  if (denied) return null;
  return h(
    'section',
    { className: 'recipe-reviews', 'aria-label': 'Đánh giá công thức' },
    h('h2', null, 'Đánh giá công thức'),
    list.status === 'loading' &&
      h('p', { role: 'status' }, 'Đang tải đánh giá…'),
    list.status === 'error' &&
      h(ErrorState, {
        title: 'Chưa tải được đánh giá',
        onRetry: () => setReload((v) => v + 1),
      }),
    summary &&
      distribution &&
      h(
        'div',
        { className: 'review-overview' },
        h(
          'div',
          null,
          h(
            'strong',
            null,
            summary.ratingCount
              ? number.format(summary.averageRating) + '/5'
              : 'Chưa có đánh giá',
          ),
          summary.ratingCount > 0 &&
            h('p', null, summary.ratingCount + ' lượt đánh giá'),
        ),
        h(
          'ul',
          {
            className: 'review-distribution',
            'aria-label': 'Phân phối số sao',
          },
          levels.toReversed().map((n) =>
            h(
              'li',
              { key: n },
              h('span', null, n + ' sao'),
              h('meter', {
                'aria-hidden': true,
                min: 0,
                max: Math.max(1, summary.ratingCount),
                value: distribution[n],
              }),
              h('span', null, distribution[n]),
            ),
          ),
        ),
      ),
    own.status === 'loading' &&
      h('p', { role: 'status' }, 'Đang tải đánh giá của bạn…'),
    (own.status === 'error' ||
      (own.status === 'ready' && !validOwnState(own.body?.data))) &&
      h(ErrorState, {
        title: 'Chưa tải được đánh giá của bạn',
        onRetry: () => setOwnReload((v) => v + 1),
      }),
    own.status === 'ready' &&
      validOwnState(own.body?.data) &&
      h(ReviewForm, {
        initial: own.body.data,
        path,
        unavailable,
        changed: () => {
          setPage(1);
          setReload((v) => v + 1);
        },
      }),
    session?.status === 'guest' &&
      h(
        Link,
        {
          className: 'text-link',
          href:
            '/auth/login?returnTo=' +
            encodeURIComponent('/recipes/' + recipe.slug),
        },
        'Đăng nhập để đánh giá',
      ),
    owner && h('p', null, 'Người đọc có thể đánh giá công thức của bạn.'),
    rows?.length > 0 &&
      h(
        'ul',
        { className: 'review-list' },
        rows.map((row) =>
          h(
            'li',
            { key: row.reviewId },
            h('strong', null, row.author.displayName),
            h('span', { className: 'review-score' }, row.rating + ' / 5 sao'),
            row.content && h('p', null, row.content),
          ),
        ),
      ),
    meta &&
      (page > 1 || page * meta.limit < meta.total) &&
      h(
        'nav',
        { 'aria-label': 'Các trang đánh giá', className: 'pagination' },
        page > 1 &&
          h('button', { onClick: () => setPage(page - 1) }, 'Trang trước'),
        h('span', null, 'Trang ' + page),
        page * meta.limit < meta.total &&
          h('button', { onClick: () => setPage(page + 1) }, 'Trang sau'),
      ),
  );
}
