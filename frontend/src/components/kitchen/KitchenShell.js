import { createElement as h, useEffect, useRef, useState } from 'react';
import { Link } from '../../app/router.js';
import {
  NotificationBell,
  UnreadCount,
  useUnreadCount,
} from '../../features/community/network.js';
import { KitchenScene } from './KitchenScene.js';
import { useRead } from '../../services/api.js';
import { Icon, IconButton } from '../ui/primitives.js';

function Brand({ compact = false }) {
  return h(
    Link,
    {
      href: '/',
      className: 'brand' + (compact ? ' compact' : ''),
      'aria-label': 'Recipe Hub — Trang chủ',
    },
    h('img', {
      src: '/assets/brand/chef-cap.svg',
      alt: '',
      width: 48,
      height: 48,
    }),
    h('span', null, 'Recipe Hub'),
  );
}
function Navigation({ pathname, authenticated, onNavigate }) {
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const isPosts =
    pathname === '/recipes' &&
    new URLSearchParams(search).get('view') === 'posts';
  const items = [
    { href: '/', label: 'Trang chủ', icon: 'home', active: pathname === '/' },
    {
      href: '/recipes',
      label: 'Khám phá',
      icon: 'search',
      active:
        (pathname === '/recipes' && !isPosts) ||
        pathname.startsWith('/recipes/'),
    },
    {
      href: '/recipes?view=posts',
      label: 'Cộng đồng',
      icon: 'book',
      active: isPosts || pathname.startsWith('/posts/'),
    },
    {
      href: '/recommendations',
      label: 'Gợi ý',
      icon: 'spark',
      active: pathname === '/recommendations',
    },
  ];
  if (authenticated) {
    items.push({
      href: '/following',
      label: 'Theo dõi',
      icon: 'users',
      active: pathname === '/following',
    });
  }
  return h(
    'nav',
    { 'aria-label': 'Chính', className: 'main-nav' },
    items.map(({ href, label, icon, active }) =>
      h(
        Link,
        {
          key: href,
          href,
          onClick: onNavigate,
          'aria-current': active ? 'page' : undefined,
        },
        h(Icon, { name: icon }),
        label,
      ),
    ),
  );
}
export function MobileDrawer({
  open,
  onClose,
  triggerRef,
  pathname,
  authenticated,
  adminEntry,
}) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    if (!open) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (node.showModal) node.showModal();
    else node.setAttribute('open', '');
    node.querySelector('button')?.focus();
    const resized = () => {
      if (window.innerWidth > 1024) onClose();
    };
    window.addEventListener('resize', resized);
    return () => {
      if (node.close) node.close();
      else node.removeAttribute('open');
      document.body.style.overflow = old;
      window.removeEventListener('resize', resized);
      const trigger = triggerRef.current;
      if (window.innerWidth <= 1024) trigger?.focus();
      else document.getElementById('main')?.focus({ preventScroll: true });
    };
  }, [open, onClose, triggerRef]);
  return h(
    'dialog',
    {
      ref: dialog,
      id: 'mobile-navigation',
      className: 'mobile-drawer',
      'aria-label': 'Điều hướng',
      onCancel(event) {
        event.preventDefault();
        onClose();
      },
      onClick(event) {
        if (event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            onClose();
        }
      },
    },
    h(
      'div',
      { className: 'drawer-header' },
      h(Brand, { compact: true }),
      h(IconButton, { label: 'Đóng menu', icon: 'close', onClick: onClose }),
    ),
    h(Navigation, { pathname, authenticated, onNavigate: onClose }),
    authenticated &&
      h(
        'div',
        { className: 'drawer-group' },
        h('p', { className: 'drawer-heading' }, 'Không gian bếp'),
        h(
          Link,
          { href: '/my/recipes', className: 'drawer-link', onClick: onClose },
          h(Icon, { name: 'book', size: 18 }),
          'Công thức của tôi',
        ),
        h(
          Link,
          {
            href: '/my/collections',
            className: 'drawer-link',
            onClick: onClose,
          },
          h(Icon, { name: 'grid', size: 18 }),
          'Bộ sưu tập',
        ),
        h(
          Link,
          {
            href: '/my/meal-plans',
            className: 'drawer-link',
            onClick: onClose,
          },
          h(Icon, { name: 'calendar', size: 18 }),
          'Thực đơn tuần',
        ),
        h(
          Link,
          {
            href: '/my/shopping-lists',
            className: 'drawer-link',
            onClick: onClose,
          },
          h(Icon, { name: 'basket', size: 18 }),
          'Danh sách đi chợ',
        ),
        h(
          Link,
          { href: '/account', className: 'drawer-link', onClick: onClose },
          h(Icon, { name: 'user', size: 18 }),
          'Tài khoản',
        ),
      ),
    adminEntry &&
      h(
        Link,
        { href: adminEntry, className: 'drawer-link', onClick: onClose },
        h(Icon, { name: 'lock', size: 18 }),
        'Quản trị hệ thống',
      ),
  );
}
function AccountDisplay({ auth, logout, logoutPending, adminEntry }) {
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const hoverTimer = useRef(null);
  const group = useRef(null);
  const trigger = useRef(null);
  const id = 'account-navigation';
  function clearHover() {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  }
  function close() {
    clearHover();
    pinned.current = false;
    setOpen(false);
  }
  useEffect(() => {
    const outside = (event) => {
      if (!group.current?.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      clearHover();
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const escape = (event) => {
      if (event.key !== 'Escape') return;
      close();
      trigger.current?.focus();
    };
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  if (auth.status !== 'ready')
    return h(
      Link,
      { href: '/auth/login', className: 'account-entry' },
      h(Icon, { name: 'user', size: 18 }),
      h('span', null, 'Đăng nhập'),
    );
  const name = auth.body.data.displayName;
  const initial = (name || 'U').trim().charAt(0).toUpperCase();
  return h(
    'div',
    {
      ref: group,
      className: 'account-disclosure',
      onPointerEnter(event) {
        if (
          event.pointerType === 'mouse' &&
          window.matchMedia?.('(hover: hover)').matches
        ) {
          clearHover();
          hoverTimer.current = setTimeout(() => setOpen(true), 120);
        }
      },
      onPointerLeave() {
        clearHover();
        if (
          !pinned.current &&
          !group.current?.querySelector('nav')?.contains(document.activeElement)
        )
          close();
      },
      onBlur(event) {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      },
    },
    h(
      'button',
      {
        type: 'button',
        ref: trigger,
        className: 'account-entry',
        'aria-label': name,
        'aria-expanded': open,
        'aria-controls': id,
        onClick() {
          if (pinned.current) close();
          else {
            pinned.current = true;
            setOpen(true);
          }
        },
      },
      h('span', { className: 'account-initial', 'aria-hidden': true }, initial),
      h('span', { className: 'account-name' }, name),
      h(
        'span',
        { className: 'disclosure-chevron', 'aria-hidden': true },
        h(Icon, { name: 'chevronDown', size: 15 }),
      ),
    ),
    h(
      'nav',
      {
        id,
        hidden: !open,
        'aria-label': 'Điều hướng tài khoản',
        className: 'account-popover',
      },
      h(
        Link,
        { href: '/account', onClick: close },
        h(Icon, { name: 'user', size: 18 }),
        'Tài khoản',
      ),
      h(
        Link,
        { href: '/my/recipes', onClick: close },
        h(Icon, { name: 'book', size: 18 }),
        'Công thức của tôi',
      ),
      auth.body.data.role === 'admin' &&
        h(
          Link,
          { href: adminEntry || '/admin', onClick: close },
          h(Icon, { name: 'grid', size: 18 }),
          'Quản trị hệ thống',
        ),
      h(
        Link,
        { href: '/my/recipes/new', onClick: close },
        h(Icon, { name: 'plus', size: 18 }),
        'Tạo công thức',
      ),
      h(
        Link,
        { href: '/my/collections', onClick: close },
        h(Icon, { name: 'grid', size: 18 }),
        'Bộ sưu tập',
      ),
      h(
        Link,
        { href: '/my/meal-plans', onClick: close },
        h(Icon, { name: 'calendar', size: 18 }),
        'Thực đơn tuần',
      ),
      h(
        Link,
        { href: '/my/shopping-lists', onClick: close },
        h(Icon, { name: 'basket', size: 18 }),
        'Danh sách đi chợ',
      ),
      auth.body.data.role === 'admin' &&
        h(
          Link,
          { href: adminEntry || '/admin', onClick: close },
          h(Icon, { name: 'lock', size: 18 }),
          'Quản trị hệ thống',
        ),
      h(
        'button',
        { type: 'button', disabled: logoutPending, onClick: logout },
        h(Icon, { name: 'logout', size: 18 }),
        logoutPending ? 'Đang đăng xuất…' : 'Đăng xuất',
      ),
    ),
  );
}
export function AdminLoginShell({ children }) {
  return h(
    'div',
    { className: 'admin-auth-shell' },
    h('a', { className: 'skip-link', href: '#main' }, 'Đến biểu mẫu'),
    h(
      'header',
      { className: 'auth-header' },
      h(Brand),
      h(
        Link,
        { href: '/', className: 'back-link' },
        h(Icon, { name: 'back', size: 17 }),
        'Quay về Recipe Hub',
      ),
    ),
    h(
      'main',
      { id: 'main', tabIndex: -1, className: 'admin-auth-main' },
      h(
        'div',
        { className: 'admin-auth-card' },
        h(Icon, { name: 'lock', size: 28 }),
        children,
      ),
    ),
  );
}
export function AuthShell({ children }) {
  return h(
    'div',
    { className: 'auth-shell' },
    h('a', { className: 'skip-link', href: '#main' }, 'Đến biểu mẫu'),
    h(
      'header',
      { className: 'auth-header' },
      h(Brand),
      h(
        Link,
        { href: '/', className: 'back-link' },
        h(Icon, { name: 'back', size: 17 }),
        'Về trang chủ',
      ),
    ),
    h(
      'main',
      { id: 'main', tabIndex: -1, className: 'auth-main' },
      h('div', { className: 'auth-art', 'aria-hidden': true }, h(KitchenScene)),
      h('div', { className: 'auth-column' }, children),
    ),
  );
}
function SiteFooter({ authenticated }) {
  return h(
    'footer',
    { className: 'site-footer', 'aria-label': 'Thông tin trang' },
    h(
      'div',
      { className: 'footer-inner' },
      h(
        'div',
        { className: 'footer-brand' },
        h(Brand, { compact: true }),
        h(
          'p',
          { className: 'footer-tagline' },
          'Gian bếp Việt — Khám phá công thức, chia sẻ món ngon và lên thực đơn mỗi tuần.',
        ),
      ),
      h(
        'div',
        { className: 'footer-col' },
        h('h2', { className: 'footer-heading' }, 'Khám phá'),
        h(
          'ul',
          null,
          h('li', null, h(Link, { href: '/' }, 'Trang chủ')),
          h('li', null, h(Link, { href: '/recipes' }, 'Khám phá công thức')),
          h(
            'li',
            null,
            h(Link, { href: '/recipes?view=posts' }, 'Cộng đồng công thức'),
          ),
          h(
            'li',
            null,
            h(Link, { href: '/recommendations' }, 'Gợi ý theo nguyên liệu'),
          ),
        ),
      ),
      h(
        'div',
        { className: 'footer-col' },
        h('h2', { className: 'footer-heading' }, 'Không gian bếp'),
        h(
          'ul',
          null,
          h(
            'li',
            null,
            h(
              Link,
              { href: authenticated ? '/my/recipes' : '/auth/login' },
              authenticated ? 'Công thức của tôi' : 'Vào gian bếp cá nhân',
            ),
          ),
          h(
            'li',
            null,
            h(
              Link,
              { href: authenticated ? '/my/collections' : '/auth/register' },
              authenticated ? 'Bộ sưu tập' : 'Đăng ký thành viên',
            ),
          ),
          h('li', null, h(Link, { href: '/my/meal-plans' }, 'Thực đơn tuần')),
          h(
            'li',
            null,
            h(Link, { href: '/my/shopping-lists' }, 'Danh sách đi chợ'),
          ),
        ),
      ),
    ),
    h(
      'div',
      { className: 'footer-bottom' },
      h('p', null, 'Recipe Hub · Dự án cộng đồng ẩm thực tiếng Việt.'),
    ),
  );
}
export function KitchenShell({
  adminEntry,
  children,
  pathname,
  locationKey,
  auth,
  sessionRevision,
  logout,
  logoutPending,
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const close = useRef(() => setOpen(false)).current;
  const health = useRead(import.meta.env.DEV ? '/health' : null);
  const unread = useUnreadCount(auth.status === 'ready', sessionRevision);
  const isEditorRoute =
    pathname === '/my/recipes/new' ||
    /^\/my\/recipes\/[^/]+\/edit$/.test(pathname);
  return h(
    'div',
    { className: 'kitchen-shell' },
    h('a', { className: 'skip-link', href: '#main' }, 'Bỏ qua điều hướng'),
    h(
      'header',
      { className: 'site-header' },
      h(
        'div',
        { className: 'header-inner' },
        h(IconButton, {
          ref: trigger,
          label: 'Mở menu',
          icon: 'menu',
          'aria-expanded': open,
          'aria-controls': 'mobile-navigation',
          onClick: () => setOpen(true),
        }),
        h(Brand),
        h(Navigation, { pathname, authenticated: auth.status === 'ready' }),
        h(
          'div',
          { className: 'header-end' },
          auth.status === 'ready' &&
            h(NotificationBell, {
              count: unread,
              authenticated: true,
              sessionRevision,
            }),
          h(AccountDisplay, {
            adminEntry,
            key: locationKey + sessionRevision,
            auth,
            logout,
            logoutPending,
          }),
        ),
        import.meta.env.DEV &&
          h(
            'p',
            { className: 'sr-only', role: 'status' },
            health.status === 'ready' && health.body?.data?.status === 'ready'
              ? 'Kết nối thành công'
              : health.status === 'loading'
                ? 'Đang kết nối…'
                : 'Chưa thể kết nối dịch vụ',
          ),
      ),
    ),
    h(MobileDrawer, {
      adminEntry: auth.body?.data?.role === 'admin' ? adminEntry : null,
      authenticated: auth.status === 'ready',
      open,
      onClose: close,
      triggerRef: trigger,
      pathname,
    }),
    h(
      'main',
      { id: 'main', tabIndex: -1, className: 'main-content' },
      h(UnreadCount.Provider, { value: unread }, children),
    ),
    !isEditorRoute && h(SiteFooter, { authenticated: auth.status === 'ready' }),
  );
}
