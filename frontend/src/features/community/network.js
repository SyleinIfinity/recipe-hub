import {
  createContext,
  createElement as h,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Link } from '../../app/router.js';
import { requestApi, useRead } from '../../services/api.js';
import { ErrorState, Icon } from '../../components/ui/primitives.js';
import { RecipePost } from './post.js';
import { InteractionScope } from './interactions.js';
import {
  WorkspaceEmpty,
  WorkspaceHeader,
} from '../../components/kitchen/PersonalWorkspace.js';
import '../../styles/notification-center.css';
import { RecipePagination } from '../../components/ui/RecipePagination.js';

const events = {
  follow: 'Có người bắt đầu theo dõi bạn.',
  publication: 'Tác giả bạn theo dõi đã đăng công thức.',
  comment: 'Có bình luận mới trên công thức của bạn.',
  reply: 'Có người trả lời bình luận của bạn.',
  report: 'Báo cáo của bạn đã được xử lý.',
};
const changed = 'recipe-hub:notification-read';
const date = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});
function useRefresh() {
  const [revision, setRevision] = useState(0);
  return [revision, () => setRevision((v) => v + 1)];
}
function useMutation(after) {
  const [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    lock = useRef(false),
    alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function submit(path, method, body) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError('');
    try {
      await requestApi(path, { method, body, contextSensitive: true });
    } catch (e) {
      if (alive.current)
        setError(
          e.mutationOutcomeUncertain
            ? 'Chưa xác nhận thao tác. Hãy kiểm tra trạng thái vừa tải lại.'
            : 'Thao tác chưa được xác nhận. Hãy kiểm tra lại quyền và trạng thái hiện tại.',
        );
    } finally {
      lock.current = false;
      if (alive.current) {
        setPending(false);
        after();
      }
    }
  }
  return { pending, error, submit };
}
function state(read, retry) {
  if (read.status === 'loading') return h('p', { role: 'status' }, 'Đang tải…');
  if (read.status === 'error')
    return h(ErrorState, { error: read.error, onRetry: retry });
  return null;
}
export function FollowProfile({ userId, session }) {
  const self = session?.body?.data?.id,
    canFollow = session?.status === 'authenticated' && self !== userId;
  const [rev, refresh] = useRefresh(),
    [direction, select] = useState(null),
    [page, setPage] = useState(1);
  const prefix = '/users/' + userId + '/';
  const summary = useRead(prefix + 'follow-summary', rev);
  const membership = useRead(
    canFollow ? '/me/following/' + userId : null,
    rev,
    { privateRequest: true, revision: session?.revision },
  );
  const people = useRead(
    direction ? prefix + direction + '?page=' + page + '&limit=12' : null,
    rev,
  );
  const action = useMutation(refresh),
    active = membership.body?.data?.following;
  function open(tab) {
    select(direction === tab ? null : tab);
    setPage(1);
  }
  return h(
    'section',
    { className: 'follow-profile', 'aria-label': 'Theo dõi tác giả' },
    h(
      'div',
      { className: 'review-buttons' },
      canFollow &&
        typeof active === 'boolean' &&
        h(
          'button',
          {
            className: 'button button-secondary',
            'aria-pressed': active,
            disabled: action.pending,
            onClick: () =>
              action.submit(
                '/me/following/' + userId,
                active ? 'DELETE' : 'PUT',
              ),
          },
          active ? 'Bỏ theo dõi' : 'Theo dõi tác giả',
        ),
      canFollow && state(membership, refresh),
      state(summary, refresh),
      summary.body?.data &&
        ['followers', 'following'].map((d) =>
          h(
            'button',
            {
              key: d,
              className: 'button button-secondary',
              'aria-expanded': direction === d,
              onClick: () => open(d),
            },
            summary.body.data[d] +
              (d === 'followers' ? ' người theo dõi' : ' đang theo dõi'),
          ),
        ),
    ),
    action.error && h('p', { role: 'alert' }, action.error),
    direction &&
      h(
        'div',
        null,
        state(people, refresh),
        people.body?.data?.length === 0 &&
          h('p', null, 'Chưa có tài khoản trong danh sách này.'),
        people.body?.data?.map((u) =>
          h(
            'p',
            { key: u.id },
            h(Link, { href: '/users/' + u.id }, u.displayName),
          ),
        ),
        people.body?.meta &&
          h(
            'div',
            { className: 'review-buttons' },
            page > 1 &&
              h('button', { onClick: () => setPage(page - 1) }, 'Trang trước'),
            page * 12 < people.body.meta.total &&
              h('button', { onClick: () => setPage(page + 1) }, 'Trang sau'),
          ),
      ),
  );
}
export const UnreadCount = createContext(null);
export function useUnreadCount(authenticated, revision) {
  const [rev, refresh] = useRefresh();
  useEffect(() => {
    if (!authenticated) return;
    const check = () => {
      if (!document.hidden && navigator.onLine) refresh();
    };
    const id = setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    window.addEventListener(changed, check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      window.removeEventListener(changed, check);
    };
  }, [authenticated, revision]);
  const read = useRead(
    authenticated ? '/me/notifications/unread-count' : null,
    rev,
    {
      privateRequest: true,
      revision,
    },
  );
  return read.body?.data?.unreadCount ?? null;
}
export function NotificationBell({ count: n }) {
  return h(
    Link,
    {
      href: '/notifications',
      className: 'notification-bell',
      'aria-label': Number.isInteger(n)
        ? 'Thông báo, ' + n + ' chưa đọc'
        : 'Thông báo',
    },
    h(Icon, { name: 'bell', size: 22 }),
    n > 0 && h('span', null, n),
  );
}
export function NetworkWorkspace({ page: screen, session, search }) {
  const inbox = screen === 'notifications',
    path = inbox ? '/notifications' : '/following';
  const params = new URLSearchParams(search),
    page = Number(params.get('page') || 1);
  const unread = inbox && params.get('status') === 'unread';
  const [rev, refresh] = useRefresh(),
    action = useMutation(() => {
      refresh();
      window.dispatchEvent(new Event(changed));
    });
  const valid = Number.isInteger(page) && page >= 1 && page <= 1000;
  const read = useRead(
    valid
      ? (inbox ? '/me/notifications' : '/me/feed') +
          '?page=' +
          page +
          '&limit=12' +
          (unread ? '&status=unread' : '')
      : null,
    rev,
    { privateRequest: true, revision: session.revision },
  );
  const rows = read.body?.data,
    meta = read.body?.meta;
  const href = (n) => path + '?page=' + n + (unread ? '&status=unread' : '');
  if (inbox)
    return h(NotificationCenter, {
      refresh,
      read,
      action,
      valid,
      unread,
      href,
    });
  return h(
    'section',
    { className: 'page-panel network-workspace' },
    h(WorkspaceHeader, {
      title: 'Đang theo dõi',
      description: 'Công thức mới nhất từ các tác giả bạn đã theo dõi.',
      actions: h(
        'div',
        { className: 'following-actions' },
        h(
          Link,
          { href: '/recipes?view=posts', className: 'button button-secondary' },
          h(Icon, { name: 'book', size: 17 }),
          'Cộng đồng',
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'button button-secondary',
            onClick: refresh,
          },
          'Tải lại',
        ),
      ),
    }),
    !valid && h(Link, { href: path }, 'Về trang đầu'),
    state(read, refresh),
    Array.isArray(rows) &&
      rows.length > 0 &&
      h(
        InteractionScope,
        { session, recipes: rows, onUnavailable: refresh },
        h(
          'div',
          { className: 'community-feed' },
          rows.map((recipe) =>
            h(RecipePost, { key: recipe.recipeId, recipe, session }),
          ),
        ),
      ),
    rows?.length === 0 &&
      h(
        WorkspaceEmpty,
        {
          icon: 'users',
          title: 'Chưa có công thức từ tác giả đang theo dõi',
          actions: [
            h(
              Link,
              {
                key: 'posts',
                href: '/recipes?view=posts',
                className: 'button',
              },
              'Khám phá cộng đồng',
            ),
            h(
              Link,
              {
                key: 'reco',
                href: '/recommendations',
                className: 'button button-secondary',
              },
              'Gợi ý món ăn',
            ),
          ],
        },
        'Theo dõi các đầu bếp bạn yêu thích trên trang hồ sơ để cập nhật những món mới nhất của họ tại đây.',
      ),
    meta && h(RecipePagination, { meta, href, label: 'Phân trang bảng tin' }),
  );
}

const eventIcons = {
  follow: 'user',
  publication: 'book',
  comment: 'comment',
  reply: 'comment',
  report: 'eye',
};
function noticeText(n) {
  if (n.outcome === 'resolved') return 'Báo cáo của bạn đã được chấp nhận.';
  if (n.outcome === 'rejected') return 'Báo cáo của bạn đã được bác bỏ.';
  return n.href || n.type === 'report'
    ? events[n.type]
    : 'Nội dung của thông báo hiện không khả dụng.';
}
function NotificationCenter({ refresh, read, action, valid, unread, href }) {
  const total = useContext(UnreadCount);
  const rows = read.body?.data,
    meta = read.body?.meta;
  return h(
    'section',
    { className: 'notification-center' },
    h(WorkspaceHeader, {
      title: 'Thông báo',
      actions: h(
        Link,
        { href: '/account/settings', className: 'button button-secondary' },
        h(Icon, { name: 'settings', size: 17 }),
        'Cài đặt thông báo',
      ),
    }),
    h(
      'div',
      { className: 'inbox-toolbar' },
      h(
        'nav',
        { 'aria-label': 'Trạng thái thông báo' },
        h(
          Link,
          {
            href: '/notifications',
            'aria-current': unread ? undefined : 'page',
          },
          'Tất cả',
        ),
        h(
          Link,
          {
            href: '/notifications?status=unread',
            'aria-current': unread ? 'page' : undefined,
          },
          'Chưa đọc',
          Number.isInteger(total) && h('span', null, total),
        ),
      ),
      meta?.cutoff &&
        (total > 0 || rows.some((n) => !n.readAt)) &&
        h(
          'button',
          {
            type: 'button',
            className: 'text-link',
            disabled: action.pending,
            onClick: () =>
              action.submit('/me/notifications/read-all', 'POST', {
                cutoff: meta.cutoff,
              }),
          },
          'Đánh dấu tất cả đã đọc',
        ),
    ),
    !valid && h(Link, { href: '/notifications' }, 'Về trang đầu'),
    state(read, refresh),
    action.error && h('p', { role: 'alert' }, action.error),
    rows?.length > 0 &&
      h(
        'ul',
        { className: 'inbox-list' },
        rows.map((n) =>
          h(
            'li',
            {
              key: n.notificationId,
              className: n.readAt ? 'is-read' : 'is-unread',
            },
            h(
              'span',
              { className: 'inbox-icon' },
              h(Icon, { name: eventIcons[n.type], size: 20 }),
            ),
            h(
              'div',
              { className: 'inbox-detail' },
              h('p', null, noticeText(n)),
              h(
                'div',
                { className: 'inbox-meta' },
                h('span', null, n.readAt ? 'Đã đọc' : 'Chưa đọc'),
                h(
                  'time',
                  { dateTime: n.createdAt },
                  date.format(new Date(n.createdAt)),
                ),
                n.href &&
                  h(
                    Link,
                    { href: n.href },
                    n.type === 'follow' ? 'Xem tác giả' : 'Xem công thức',
                  ),
              ),
            ),
            !n.readAt &&
              h(
                'button',
                {
                  type: 'button',
                  className: 'button button-secondary',
                  disabled: action.pending,
                  onClick: () =>
                    action.submit(
                      '/me/notifications/' + n.notificationId + '/read',
                      'PATCH',
                    ),
                },
                'Đánh dấu đã đọc',
              ),
          ),
        ),
      ),
    rows?.length === 0 &&
      h(
        WorkspaceEmpty,
        {
          icon: 'bell',
          title: unread ? 'Bạn đã đọc hết thông báo' : 'Bạn chưa có thông báo',
        },
        unread
          ? 'Thông báo mới sẽ xuất hiện tại đây.'
          : 'Hoạt động theo dõi, bình luận, phản hồi và kết quả báo cáo sẽ xuất hiện tại đây.',
      ),
    meta && h(RecipePagination, { meta, href, label: 'Phân trang thông báo' }),
  );
}
