import { useEffect } from 'react';
import { guardNavigation } from './router.js';

export function useLeaveWarning(dirtyRef) {
  useEffect(() => {
    const check = () =>
      !dirtyRef.current ||
      window.confirm(
        'Có thay đổi chưa lưu hoặc kết quả chưa xác định. Rời trang và bỏ dữ liệu cục bộ?',
      );
    const unregister = guardNavigation(check);
    const before = (e) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const external = (e) => {
      const a = e.target.closest?.('a');
      if (
        a &&
        (a.target ||
          new URL(a.href, location.href).origin !== location.origin) &&
        !check()
      )
        e.preventDefault();
    };
    window.addEventListener('beforeunload', before);
    document.addEventListener('click', external, true);
    return () => {
      unregister();
      window.removeEventListener('beforeunload', before);
      document.removeEventListener('click', external, true);
    };
  }, [dirtyRef]);
}
