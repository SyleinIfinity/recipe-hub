import { ReportAction } from './report.js';
import { CommentDrafts, useCommentDraft } from './comment-drafts.js';
import {
  createElement as h,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Link } from '../../app/router.js';
import {
  ApiError,
  profileHref,
  recipeHref,
  requestApi,
} from '../../services/api.js';
import { Button, ErrorState } from '../../components/ui/primitives.js';
import { confirmResponse } from '../account/forms.js';
import '../../styles/comments.css';

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const pageSize = 8;
const objectId = /^[a-f0-9]{24}$/i;

export function AuthorAvatar({ author, className = 'comment-avatar' }) {
  const [failed, setFailed] = useState(null);
  const src = author?.avatarUrl;
  const initials = (author?.displayName || '')
    .trim()
    .split(/\s+/u)
    .slice(-2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toLocaleUpperCase('vi');
  const eligible =
    objectId.test(author?.id) &&
    typeof src === 'string' &&
    src.startsWith('/api/v1/users/' + author.id + '/avatar/') &&
    objectId.test(src.split('/').at(-1)) &&
    src === '/api/v1/users/' + author.id + '/avatar/' + src.split('/').at(-1);
  return h(
    'span',
    { className, 'aria-hidden': true },
    eligible && failed !== src
      ? h('img', {
          src,
          alt: '',
          loading: 'lazy',
          onError: () => setFailed(src),
        })
      : initials,
  );
}

function pagePath(recipeId, parentId, page) {
  const params = new URLSearchParams({
    scope: parentId ? 'replies' : 'roots',
    sort: '-createdAt',
    page,
    limit: pageSize,
  });
  if (parentId) params.set('parentId', parentId);
  return '/recipes/' + recipeId + '/comments?' + params;
}
function textError(text) {
  if (!text.trim()) return 'Nhập nội dung trước khi gửi.';
  if (text.length > 1500) return 'Nội dung tối đa 1.500 ký tự.';
  if (/[<>\p{Cc}\p{Cf}]/u.test(text))
    return 'Viết nội dung trên một dòng, bỏ dấu <, > và ký tự điều khiển.';
  return '';
}

function Composer({
  recipeId,
  parentId,
  comment,
  onDone,
  onCancel,
  onUnavailable,
}) {
  const id = useId();
  const [entry, state] = useCommentDraft(recipeId, parentId, comment);
  const { text, version, snapshot } = state;
  const patch = entry.set;
  const [errorText, setErrorText] = useState('');
  const input = useRef(null);
  useEffect(() => entry.onConfirmed(onDone), [entry, onDone]);
  useEffect(() => {
    if (parentId || comment) input.current?.focus();
  }, [parentId, comment?.commentId]);
  const editing = Boolean(comment);
  const label = editing
    ? 'Nội dung chỉnh sửa'
    : parentId
      ? 'Nội dung phản hồi'
      : 'Nội dung bình luận';
  const submitLabel = editing
    ? 'Lưu thay đổi'
    : parentId
      ? 'Gửi phản hồi'
      : 'Gửi bình luận';
  const pending = state.status === 'pending';
  const uncertain =
    state.error?.mutationOutcomeUncertain === true ||
    Boolean(state.intent?.uncertain);

  async function checkVersion(signal) {
    try {
      const latest = await requestApi('/comments/' + comment.commentId, {
        signal,
        contextSensitive: true,
      });
      if (signal.aborted) return;
      const row = latest?.data;
      if (
        row?.commentId !== comment.commentId ||
        row.recipeId !== recipeId ||
        !Number.isSafeInteger(row.version)
      )
        throw new Error('Invalid comment');
      patch({ snapshot: { row } });
    } catch (error) {
      if (!signal.aborted) {
        const missing = [401, 403, 404].includes(error.status);
        patch({ snapshot: missing ? { missing: true } : { error: true } });
        if (missing) onUnavailable?.('Bình luận không còn khả dụng.');
      }
    }
  }
  async function submit(e) {
    e.preventDefault();
    if (entry.controller || ['conflict', 'unavailable'].includes(state.status))
      return;
    const invalid = textError(text);
    setErrorText(invalid);
    if (invalid) {
      input.current?.focus();
      return;
    }
    const content = text.normalize('NFC').trim();
    const controller = new AbortController();
    entry.controller = controller;
    patch({ status: 'pending', error: null });
    try {
      if (!editing && !entry.get().intent)
        patch({
          intent: {
            key: crypto.randomUUID(),
            body: { content, parentId: parentId || null },
          },
        });
      const result = await requestApi(
        editing
          ? '/comments/' + comment.commentId
          : '/recipes/' + recipeId + '/comments',
        {
          method: editing ? 'PATCH' : 'POST',
          body: editing ? { content, version } : entry.get().intent.body,
          idempotencyKey: editing ? undefined : entry.get().intent.key,
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted) return;
      confirmResponse(result, editing ? 200 : 201);
      if (
        result?.data?.recipeId !== recipeId ||
        !objectId.test(result?.data?.commentId) ||
        result.data.parentId !==
          (editing ? comment.parentId : parentId || null) ||
        (editing && result.data.commentId !== comment.commentId)
      ) {
        throw new ApiError(0, 'INVALID_RESPONSE', {
          mutationOutcomeUncertain: true,
        });
      }
      patch({
        intent: null,
        text: '',
        modified: false,
        status: 'idle',
        error: null,
        snapshot: null,
      });
      entry.confirm(recipeId);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (
        error.status === 404 ||
        ['INVALID_PARENT', 'COMMENT_CREATE_UNAVAILABLE'].includes(error.code)
      ) {
        patch({ status: 'unavailable', error, snapshot: null });
        onUnavailable?.('Nội dung thảo luận đã thay đổi.');
      } else if (
        editing &&
        (error.status === 409 || error.mutationOutcomeUncertain)
      ) {
        patch({ status: 'conflict', error });
        await checkVersion(controller.signal);
      } else {
        const frozen = entry.get().intent;
        patch({
          status: 'error',
          error,
          intent:
            frozen && (error.mutationOutcomeUncertain || frozen.uncertain)
              ? { ...frozen, uncertain: true }
              : null,
        });
      }
    } finally {
      entry.controller = null;
      entry.release();
    }
  }
  function retryVersion() {
    if (entry.controller) return;
    const controller = new AbortController();
    entry.controller = controller;
    patch({ snapshot: null });
    checkVersion(controller.signal).finally(() => {
      entry.controller = null;
    });
  }
  return h(
    'form',
    { className: 'comment-composer', onSubmit: submit, noValidate: true },
    h('label', { htmlFor: id }, label),
    h('textarea', {
      id,
      ref: input,
      value: text,
      rows: 2,
      maxLength: 1500,
      placeholder: 'Viết trên một dòng…',
      readOnly: pending || (uncertain && !editing),
      required: true,
      'aria-invalid': Boolean(errorText),
      'aria-describedby': errorText ? id + '-error' : undefined,
      onChange: (e) => {
        patch({
          text: e.target.value,
          modified: e.target.value !== (comment?.content || ''),
        });
        setErrorText('');
      },
    }),
    errorText &&
      h(
        'p',
        { id: id + '-error', role: 'alert', className: 'form-error' },
        errorText,
      ),
    state.status === 'unavailable' &&
      h(
        'div',
        { className: 'comment-conflict', role: 'alert' },
        h(
          'p',
          null,
          'Bình luận hoặc công thức không còn khả dụng. Bạn có thể sao chép phần đang soạn.',
        ),
        !editing &&
          !parentId &&
          state.error?.code !== 'RECIPE_NOT_FOUND' &&
          h(
            Button,
            {
              className: 'button-secondary',
              onClick: () =>
                patch({
                  intent: null,
                  status: 'idle',
                  text: '',
                  modified: false,
                  error: null,
                }),
            },
            'Bắt đầu bình luận khác',
          ),
      ),
    state.status === 'error' &&
      (uncertain
        ? h(
            'p',
            { role: 'alert' },
            'Chưa xác nhận được lần gửi. Gửi lại cùng nội dung để kiểm tra kết quả.',
          )
        : h(ErrorState, {
            error: state.error,
            title: 'Không gửi được bình luận. Kiểm tra nội dung rồi thử lại.',
          })),
    state.status === 'conflict' &&
      h(
        'div',
        { className: 'comment-conflict', role: 'alert' },
        h(
          'p',
          null,
          uncertain
            ? 'Chưa xác nhận được lần sửa. Đối chiếu nội dung hiện tại trước khi lưu tiếp.'
            : 'Bình luận đã thay đổi. Bản bạn đang sửa vẫn được giữ.',
        ),
        snapshot?.row
          ? h(
              'div',
              null,
              h('strong', null, 'Nội dung hiện tại'),
              h('p', null, snapshot.row.content),
              h(
                Button,
                {
                  className: 'button-secondary',
                  onClick: () => {
                    patch({
                      version: snapshot.row.version,
                      snapshot: null,
                      status: 'idle',
                      error: null,
                    });
                    input.current?.focus();
                  },
                },
                'Tiếp tục sửa từ phiên bản này',
              ),
            )
          : snapshot?.missing
            ? h(
                'p',
                null,
                'Bình luận không còn khả dụng. Bạn có thể sao chép phần đang soạn.',
              )
            : snapshot?.error
              ? h(
                  Button,
                  { className: 'button-secondary', onClick: retryVersion },
                  'Đọc lại phiên bản hiện tại',
                )
              : h('p', null, 'Đang đọc phiên bản hiện tại…'),
      ),
    h(
      'div',
      { className: 'comment-form-actions' },
      onCancel &&
        h(
          Button,
          {
            className: 'button-secondary',
            disabled: pending,
            onClick: onCancel,
          },
          'Đóng',
        ),
      h(
        Button,
        {
          type: 'submit',
          disabled:
            pending || ['conflict', 'unavailable'].includes(state.status),
        },
        pending ? 'Đang gửi…' : submitLabel,
      ),
    ),
  );
}

function CommentRow({
  row,
  recipe,
  session,
  revision,
  changed,
  openThreads,
  toggleThread,
}) {
  const [mode, setMode] = useState(null),
    [error, setError] = useState(null);
  const controller = useRef(null),
    trigger = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  const own =
    session?.status === 'authenticated' &&
    session.body?.data?.id === row.author.id;
  const canReply = session?.status === 'authenticated' && row.parentId === null;
  const opened = openThreads.has(row.commentId);
  const link = profileHref(row.author);
  async function remove() {
    if (
      controller.current ||
      !window.confirm(
        'Xóa bình luận này? Các phản hồi bên dưới cũng sẽ ẩn khỏi cuộc thảo luận.',
      )
    )
      return;
    const abort = new AbortController();
    controller.current = abort;
    setMode('removing');
    setError(null);
    try {
      const response = await requestApi('/comments/' + row.commentId, {
        method: 'DELETE',
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      confirmResponse(response, 204);
      changed('Đã xóa bình luận.');
    } catch (err) {
      if (!abort.signal.aborted) {
        setError(err);
        setMode(null);
      }
    } finally {
      controller.current = null;
    }
  }
  function start(next, e) {
    trigger.current = e.currentTarget;
    setMode(next);
    setError(null);
  }
  function cancel() {
    setMode(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  return h(
    'li',
    { className: 'comment-row' },
    h(AuthorAvatar, { author: row.author }),
    h(
      'div',
      { className: 'comment-copy' },
      h(
        'div',
        { className: 'comment-byline' },
        link
          ? h(Link, { href: link }, row.author.displayName)
          : h('strong', null, row.author.displayName),
        Number.isFinite(Date.parse(row.createdAt)) &&
          h(
            'time',
            { dateTime: row.createdAt },
            dateFormat.format(new Date(row.createdAt)),
          ),
      ),
      h('p', { className: 'comment-text' }, row.content),
      h(
        'div',
        { className: 'comment-links' },
        canReply &&
          h(
            'button',
            {
              type: 'button',
              disabled: mode !== null,
              onClick: (e) => start('reply', e),
            },
            'Trả lời',
          ),
        own &&
          h(
            'button',
            {
              type: 'button',
              disabled: mode !== null,
              onClick: (e) => start('edit', e),
            },
            'Sửa',
          ),
        own &&
          h(
            'button',
            { type: 'button', disabled: mode !== null, onClick: remove },
            mode === 'removing' ? 'Đang xóa…' : 'Xóa',
          ),
        !own &&
          h(ReportAction, {
            targetType: 'comment',
            targetId: row.commentId,
            session,
          }),
        row.replyCount > 0 &&
          h(
            'button',
            {
              type: 'button',
              'aria-expanded': opened,
              onClick: () => toggleThread(row.commentId, !opened),
            },
            opened ? 'Thu gọn phản hồi' : `Xem ${row.replyCount} phản hồi`,
          ),
      ),
      error &&
        h(ErrorState, {
          error,
          title: 'Chưa xóa được bình luận. Hãy thử lại.',
        }),
      (mode === 'edit' || mode === 'reply') &&
        h(Composer, {
          recipeId: recipe.recipeId,
          comment: mode === 'edit' ? row : null,
          parentId: mode === 'reply' ? row.commentId : row.parentId,
          onCancel: cancel,
          onUnavailable: changed,
          onDone: () => {
            if (mode === 'reply') toggleThread(row.commentId, true);
            cancel();
            changed(
              mode === 'reply' ? 'Đã gửi phản hồi.' : 'Đã lưu bình luận.',
            );
          },
        }),
      opened &&
        row.parentId === null &&
        h(CommentPages, {
          parentId: row.commentId,
          recipe,
          session,
          revision,
          changed,
          openThreads,
          toggleThread,
        }),
    ),
  );
}

function CommentPages({
  parentId,
  recipe,
  session,
  revision,
  changed,
  openThreads,
  toggleThread,
  onAvailability,
}) {
  const [count, setCount] = useState(1);
  const [retry, setRetry] = useState(0);
  const previousPages = useRef(null);
  const [result, setResult] = useState({ rows: null, status: 'loading' });
  useEffect(() => {
    const reader = new AbortController();
    async function read() {
      const previous = previousPages.current;
      const append =
        previous &&
        previous.revision === revision &&
        previous.retry === retry &&
        count === previous.count + 1;
      setResult((old) => ({
        ...old,
        status: append ? 'loading_more' : old.rows ? 'refreshing' : 'loading',
        error: null,
      }));
      try {
        const rows = new Map(append ? previous.rows : []);
        let total = 0;
        let page = append ? count : 1;
        do {
          const body = await requestApi(
            pagePath(recipe.recipeId, parentId, page),
            { signal: reader.signal, contextSensitive: true },
          );
          if (reader.signal.aborted) return;
          if (
            !Array.isArray(body?.data) ||
            !Number.isSafeInteger(body.meta?.total)
          )
            throw new ApiError(0, 'INVALID_RESPONSE');
          total = body.meta.total;
          for (const row of body.data) rows.set(row.commentId, row);
          page++;
        } while (page <= count && (page - 1) * pageSize < total);
        previousPages.current = { rows, count, revision, retry };
        setResult({ rows: [...rows.values()], total, status: 'ready' });
        onAvailability?.(true);
      } catch (error) {
        if (reader.signal.aborted) return;
        const denied = [401, 403, 404].includes(error.status);
        if (denied) {
          previousPages.current = null;
          onAvailability?.(false);
        }
        setResult((old) => ({
          ...old,
          rows: denied ? null : old.rows,
          status: 'error',
          error,
        }));
      }
    }
    read();
    return () => reader.abort();
  }, [recipe.recipeId, parentId, count, retry, revision, onAvailability]);
  const props = {
    recipe,
    session,
    revision,
    changed,
    openThreads,
    toggleThread,
  };
  return h(
    'div',
    { className: parentId ? 'comment-replies' : 'comment-roots' },
    result.status === 'loading' &&
      h(
        'p',
        { role: 'status' },
        parentId ? 'Đang tải phản hồi…' : 'Đang tải bình luận…',
      ),
    result.status === 'refreshing' &&
      h(
        'p',
        { role: 'status', className: 'comment-status' },
        'Đang cập nhật thảo luận…',
      ),
    result.status === 'error' &&
      h(ErrorState, {
        error: result.error,
        title: result.rows
          ? 'Danh sách đang hiển thị chưa được cập nhật.'
          : 'Không tải được bình luận.',
        onRetry: () => setRetry((v) => v + 1),
      }),
    result.rows?.length > 0 &&
      h(
        'ul',
        { className: 'comment-list' },
        result.rows.map((row) =>
          h(CommentRow, { ...props, key: row.commentId, row }),
        ),
      ),
    result.rows?.length === 0 &&
      !parentId &&
      h('p', { className: 'comment-status' }, 'Chưa có bình luận nào.'),
    count * pageSize < result.total &&
      result.rows &&
      h(
        Button,
        {
          className: 'button-secondary',
          disabled: result.status !== 'ready',
          onClick: () => setCount((v) => v + 1),
        },
        result.status === 'loading_more'
          ? 'Đang tải thêm…'
          : parentId
            ? 'Tải thêm phản hồi'
            : 'Tải thêm bình luận',
      ),
  );
}

function Discussion({ recipe, session, onChanged }) {
  const [revision, setRevision] = useState(0),
    [notice, setNotice] = useState('');
  const [openThreads, setOpenThreads] = useState(() => new Set());
  const [available, setAvailable] = useState(true);
  const drafts = useContext(CommentDrafts);
  useEffect(
    () =>
      drafts?.onDetachedConfirmation((id) => {
        if (id === recipe.recipeId) setRevision((n) => n + 1);
      }),
    [drafts, recipe.recipeId],
  );
  const availability = useCallback(
    (allowed) => {
      if (!allowed) drafts?.forgetRecipe(recipe.recipeId);
      setAvailable(allowed);
    },
    [drafts, recipe.recipeId],
  );
  const heading = useId();
  const guest = session?.status === 'guest' || session?.status === 'expired';
  function toggleThread(id, open) {
    setOpenThreads((previous) => {
      const next = new Set(previous);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  function changed(message) {
    setNotice(message);
    setRevision((v) => v + 1);
    onChanged?.(recipe);
  }
  return h(
    'section',
    { className: 'comment-section', 'aria-labelledby': heading },
    h('h2', { id: heading }, 'Bình luận'),
    available &&
      session?.status === 'authenticated' &&
      h(Composer, {
        recipeId: recipe.recipeId,
        onDone: () => changed('Đã gửi bình luận.'),
        onUnavailable: changed,
      }),
    guest &&
      h(
        'p',
        { className: 'comment-signin' },
        h(
          Link,
          {
            href:
              '/auth/login?' +
              new URLSearchParams({
                returnTo: recipeHref(recipe) || '/recipes',
              }),
          },
          'Đăng nhập',
        ),
        ' để tham gia bình luận.',
      ),
    h('p', { role: 'status', className: 'comment-notice' }, notice),
    h(CommentPages, {
      parentId: null,
      onAvailability: availability,
      recipe,
      session,
      revision,
      changed,
      openThreads,
      toggleThread,
    }),
  );
}

export function CommentSection({ recipe, session, onChanged }) {
  if (!objectId.test(recipe?.recipeId)) return null;
  return h(Discussion, {
    key: [recipe.recipeId, session?.revision, session?.body?.data?.id].join(
      '/',
    ),
    recipe,
    session,
    onChanged,
  });
}
