import { createElement as h, useEffect, useRef, useState } from 'react';
import { requestApi } from '../../services/api.js';
import { confirmResponse } from '../account/forms.js';
import { ErrorState } from '../../components/ui/primitives.js';

export const button = (text, action, disabled = false, primary = false) =>
  h(
    'button',
    {
      type: 'button',
      className: primary ? 'button' : 'button button-secondary',
      onClick: action,
      disabled,
    },
    text,
  );
export const field = (text, control) => h('label', null, text, control);
export const option = (value, label) =>
  h('option', { value, key: value }, label);
export function readState(read, refresh) {
  return read.status === 'error'
    ? h(ErrorState, { error: read.error, onRetry: refresh })
    : h('p', { role: 'status' }, 'Đang tải…');
}
export function useRefresh() {
  const [v, set] = useState(0);
  return [v, () => set((n) => n + 1)];
}
const messages = {
  PLAN_INCOMPLETE:
    'Một bữa có món không còn khả dụng, thiếu nguyên liệu hoặc thiếu khẩu phần gốc. Kiểm tra thực đơn trước khi tạo danh sách.',
  RECIPE_UNAVAILABLE: 'Có món không còn khả dụng. Vui lòng thay hoặc bỏ món.',
  ITEM_LIMIT: 'Danh sách đã đạt giới hạn 400 mục.',
  LIST_ARCHIVED: 'Hãy mở lại danh sách trước khi chỉnh sửa.',
  RESOURCE_NOT_FOUND: 'Dữ liệu không còn khả dụng.',
  VALIDATION_ERROR: 'Kiểm tra lại các trường và giới hạn đã nhập.',
};
export function useOperation(refresh) {
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [stale, setStale] = useState(false);
  const lock = useRef(false),
    alive = useRef(false),
    repeat = useRef(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function run(
    path,
    method,
    body,
    onSuccess,
    { status = 200, key } = {},
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('');
    try {
      const result = await requestApi(path, {
        method,
        body,
        idempotencyKey: key,
        contextSensitive: true,
      });
      confirmResponse(result, status);
      if (!alive.current) return;
      repeat.current = null;
      onSuccess(result?.data);
    } catch (error) {
      if (!alive.current) return;
      repeat.current = null;
      if (error.mutationOutcomeUncertain && key) {
        repeat.current = () =>
          run(path, method, body, onSuccess, { status, key });
        setNotice('Chưa nhận được kết quả. Kiểm tra lại bằng cùng yêu cầu.');
      } else if (error.status === 409 || error.mutationOutcomeUncertain) {
        setStale(true);
        setNotice(
          'Cần đọc lại bản trên máy chủ trước khi tiếp tục. Nội dung đang nhập vẫn hiển thị.',
        );
      } else
        setNotice(
          messages[error.code] ??
            (error.status === 401
              ? 'Phiên đăng nhập đã hết hạn.'
              : 'Chưa thực hiện được thao tác. Vui lòng kiểm tra lại.'),
        );
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return {
    run,
    locked: busy || stale || Boolean(repeat.current),
    feedback: h(
      'div',
      { 'aria-live': 'polite' },
      busy && h('p', null, 'Đang xử lý…'),
      notice && h('p', null, notice),
      stale && button('Tải lại bản trên máy chủ', refresh),
      repeat.current && button('Kiểm tra yêu cầu', repeat.current, busy),
    ),
  };
}
