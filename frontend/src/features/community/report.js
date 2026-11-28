import { createElement as h, useEffect, useId, useRef, useState } from 'react';
import { requestApi } from '../../services/api.js';
import { confirmResponse } from '../account/forms.js';

export const reportReasons = {
  spam: 'Spam hoặc quảng cáo không phù hợp',
  abuse: 'Nội dung xúc phạm hoặc quấy rối',
  copyright: 'Vi phạm bản quyền',
  other: 'Lý do khác',
};

export function DecisionDialog({ title, onClose, locked, children }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const node = ref.current,
      trigger = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      trigger?.focus?.({ preventScroll: true });
    };
  }, []);
  return h(
    'dialog',
    {
      ref,
      className: 'decision-dialog',
      'aria-labelledby': id,
      onCancel: (e) => {
        e.preventDefault();
        if (!locked) onClose();
      },
    },
    h('h2', { id }, title),
    children,
    h(
      'button',
      {
        className: 'button button-secondary',
        disabled: locked,
        onClick: onClose,
      },
      'Đóng',
    ),
  );
}

// Keep one exact request while its receipt is unknown. Every retry is user initiated.
export function useDecision({
  invalidMessage = 'Kiểm tra lại nội dung. Vui lòng nhập văn bản một dòng.',
} = {}) {
  const intent = useRef(null),
    lock = useRef(false),
    alive = useRef(true);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function send(path, method, body, onSuccess, onConflict) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setMessage('');
    const item = intent.current ?? {
      path,
      method,
      body,
      idempotencyKey: crypto.randomUUID(),
    };
    intent.current = item;
    try {
      const result = await requestApi(item.path, item);
      confirmResponse(result, item.method === 'POST' ? 201 : 200);
      if (!alive.current) return;
      intent.current = null;
      onSuccess(result.data);
    } catch (error) {
      if (!alive.current) return;
      if (
        error.mutationOutcomeUncertain ||
        error.code === 'MODERATION_UNCERTAIN'
      ) {
        setMessage(
          'Chưa xác nhận được kết quả. Kiểm tra lại bằng chính yêu cầu vừa gửi.',
        );
        return;
      }
      intent.current = null;
      if (error.status === 409 && onConflict) {
        onConflict();
        return;
      }
      setMessage(
        error.code === 'REPORT_DUPLICATE'
          ? 'Bạn đã có báo cáo đang chờ xử lý cho nội dung này.'
          : error.status === 404
            ? 'Nội dung không còn khả dụng.'
            : error.status === 429
              ? 'Bạn thao tác quá nhanh. Hãy thử lại sau.'
              : error.status === 422
                ? invalidMessage
                : error.status === 401
                  ? 'Phiên đăng nhập đã hết hạn.'
                  : error.status === 403
                    ? 'Bạn không có quyền thực hiện thao tác này.'
                    : 'Yêu cầu chưa được chấp nhận.',
      );
    } finally {
      lock.current = false;
      if (alive.current) setPending(false);
    }
  }
  return {
    pending,
    uncertain: Boolean(intent.current) && !pending,
    message,
    send,
  };
}

export function ReportAction({ targetType, targetId, session }) {
  if (session?.status !== 'authenticated') return null;
  return h(ReportButton, {
    key: [targetId, session.body?.data?.id, session.revision].join('/'),
    targetType,
    targetId,
  });
}
function ReportButton({ targetType, targetId }) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState('spam'),
    [details, setDetails] = useState(''),
    [receipt, setReceipt] = useState(false);
  const action = useDecision();
  return h(
    'div',
    { className: 'report-action' },
    h(
      'button',
      {
        type: 'button',
        className: 'text-link',
        onClick: () => {
          if (receipt) {
            setReceipt(false);
            setDetails('');
          }
          setOpen(true);
        },
      },
      'Báo cáo',
    ),
    open &&
      h(
        DecisionDialog,
        {
          title:
            targetType === 'comment'
              ? 'Báo cáo bình luận'
              : 'Báo cáo công thức',
          locked: action.pending,
          onClose: () => setOpen(false),
        },
        receipt
          ? h('p', { role: 'status' }, 'Đã gửi báo cáo đến quản trị viên.')
          : h(
              'form',
              {
                onSubmit: (e) => {
                  e.preventDefault();
                  action.send(
                    '/reports',
                    'POST',
                    { targetType, targetId, reason, details },
                    () => setReceipt(true),
                  );
                },
              },
              h(
                'fieldset',
                { disabled: action.pending || action.uncertain },
                h(
                  'label',
                  null,
                  'Lý do báo cáo',
                  h(
                    'select',
                    {
                      value: reason,
                      onChange: (e) => setReason(e.target.value),
                    },
                    Object.entries(reportReasons).map(([v, label]) =>
                      h('option', { key: v, value: v }, label),
                    ),
                  ),
                ),
                h(
                  'label',
                  null,
                  'Chi tiết (không bắt buộc)',
                  h('input', {
                    value: details,
                    maxLength: 2000,
                    onChange: (e) => setDetails(e.target.value),
                  }),
                ),
              ),
              action.message && h('p', { role: 'status' }, action.message),
              h(
                'button',
                { className: 'button', disabled: action.pending },
                action.pending
                  ? 'Đang gửi…'
                  : action.uncertain
                    ? 'Kiểm tra lại yêu cầu'
                    : 'Gửi báo cáo',
              ),
            ),
      ),
  );
}
