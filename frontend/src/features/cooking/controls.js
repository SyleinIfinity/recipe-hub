import {
  createElement as h,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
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
// Only unsettled keyed requests survive navigation. A new confirmed session body
// has a separate ledger, including when the same person signs in again.
const sessionOperations = new WeakMap();
function operation(session, scope) {
  let ledger;
  if (session && scope) {
    ledger = sessionOperations.get(session);
    if (!ledger) sessionOperations.set(session, (ledger = new Map()));
    if (ledger.has(scope)) return ledger.get(scope);
  }
  const listeners = new Set();
  let state = { busy: false, stale: false, notice: '', intent: null };
  const update = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const store = {
    update,
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    remember(intent) {
      if (ledger && intent.key) {
        if (!ledger.has(scope) && ledger.size >= 32) {
          update({
            notice: 'Hãy kiểm tra các yêu cầu đang chờ trước khi tạo thêm.',
          });
          return false;
        }
        ledger.set(scope, store);
      }
      update({ busy: true, intent, notice: '', stale: false });
      return true;
    },
    finish(patch) {
      if (ledger?.get(scope) === store) ledger.delete(scope);
      update({ busy: false, intent: null, ...patch });
    },
  };
  return store;
}
export function useOperation(refresh, { session, scope, onRecovered } = {}) {
  const store = useMemo(() => operation(session, scope), [session, scope]);
  const state = useSyncExternalStore(store.subscribe, store.get);
  const owner = useMemo(() => ({ mounted: false }), [store]);
  useEffect(() => {
    owner.mounted = true;
    return () => {
      owner.mounted = false;
    };
  }, [owner]);
  const uncertainNotice =
    'Chưa nhận được kết quả. Kiểm tra lại bằng cùng yêu cầu.';
  async function send(intent, onSuccess) {
    if (store.get().busy || !store.remember(intent)) return;
    const { path, method, body, status, key } = intent;
    try {
      const result = await requestApi(path, {
        method,
        body,
        idempotencyKey: key,
        contextSensitive: true,
      });
      confirmResponse(result, status);
      if (!owner.mounted && key && session) {
        // Another mount can recover the receipt with the original key.
        store.update({
          busy: false,
          notice: 'Kiểm tra yêu cầu trước để mở kết quả.',
        });
        return;
      }
      store.finish({ notice: '', stale: false });
      if (owner.mounted) onSuccess?.(result?.data, intent);
    } catch (error) {
      if (error.mutationOutcomeUncertain && key) {
        store.update({ busy: false, notice: uncertainNotice });
      } else if (error.status === 409 || error.mutationOutcomeUncertain) {
        store.finish({
          stale: true,
          unconfirmed: Boolean(error.mutationOutcomeUncertain),
          notice:
            error.status === 409
              ? 'Xung đột phiên bản. Đọc lại bản trên máy chủ để rà soát thay đổi.'
              : 'Chưa xác định kết quả. Đọc lại bản trên máy chủ để kiểm tra.',
        });
      } else {
        store.finish({
          notice:
            messages[error.code] ??
            (error.status === 401
              ? 'Phiên đăng nhập đã hết hạn.'
              : error.status === 403
                ? 'Bạn không có quyền thực hiện thao tác này.'
                : 'Chưa thực hiện được thao tác. Vui lòng kiểm tra lại.'),
        });
      }
    }
  }
  const [retry, setRetry] = useState(null);
  function run(path, method, body, onSuccess, { status = 200, key } = {}) {
    if (store.get().intent || store.get().stale) return;
    const intent = { path, method, body, status, key };
    setRetry(() => onSuccess);
    return send(intent, onSuccess);
  }
  const uncertain = Boolean(state.intent) && !state.busy;
  return {
    run,
    busy: state.busy,
    stale: state.stale,
    unconfirmed: state.unconfirmed,
    uncertain,
    intent: state.intent,
    locked: state.busy || state.stale || uncertain,
    feedback: h(
      'div',
      { 'aria-live': 'polite', className: 'operation-feedback' },
      state.busy && h('p', null, 'Đang xử lý…'),
      state.notice && h('p', null, state.notice),
      state.stale &&
        button('Tải lại bản trên máy chủ', () => {
          store.update({ stale: false, unconfirmed: false, notice: '' });
          refresh();
        }),
      uncertain &&
        button('Kiểm tra yêu cầu', () =>
          send(state.intent, onRecovered ?? retry),
        ),
    ),
  };
}
