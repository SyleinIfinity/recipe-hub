import { createElement as h, useEffect, useRef, useState } from 'react';
import { navigationRoutes } from '../../app/registry.js';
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
function Navigation({ pathname, onNavigate }) {
  return h(
    'nav',
    { 'aria-label': 'Chính', className: 'main-nav' },
    navigationRoutes.map(({ pattern: href, label, icon }) => {
      const active =
        href === '/' ? pathname === '/' : pathname.startsWith('/recipes');
      return h(
        Link,
        {
          key: href,
          href: href === '/recipes' ? '/recipes?view=posts' : href,
          onClick: onNavigate,
          'aria-current': active ? 'page' : undefined,
        },
        h(Icon, { name: icon }),
        label,
      );
    }),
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
    h(Navigation, { pathname, onNavigate: onClose }),
    adminEntry &&
      h(
        Link,
        { href: adminEntry, className: 'text-link', onClick: onClose },
        'Quản trị hệ thống',
      ),
    authenticated &&
      h(
        Link,
        { href: '/my/recipes', className: 'text-link', onClick: onClose },
        'Công thức của tôi',
      ),
  );
}
function AccountDisplay({ auth, logout, logoutPending, adminEntry }) {
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const group = useRef(null);
  const trigger = useRef(null);
  const id = 'account-navigation';
  function close() {
    pinned.current = false;
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const outside = (event) => {
      if (!group.current?.contains(event.target)) close();
    };
    const escape = (event) => {
      if (event.key !== 'Escape') return;
      close();
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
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
  return h(
    'div',
    {
      ref: group,
      className: 'account-disclosure',
      onPointerEnter(event) {
        if (
          event.pointerType === 'mouse' &&
          window.matchMedia?.('(hover: hover)').matches
        )
          setOpen(true);
      },
      onPointerLeave() {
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
      h(Icon, { name: 'user', size: 18 }),
      h('span', null, name),
      h(
        'span',
        { className: 'disclosure-chevron', 'aria-hidden': true },
        h(Icon, { name: 'arrow', size: 14 }),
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
        h(Navigation, { pathname }),
        h(
          'div',
          { className: 'header-end' },
          auth.status === 'ready' &&
            h(NotificationBell, {
              count: unread,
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
  );
}
