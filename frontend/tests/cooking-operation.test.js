import { createElement as h } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { requestApi } from '../src/services/api.js';
import { useOperation } from '../src/features/cooking/controls.js';

vi.mock('../src/services/api.js', async (importOriginal) => ({
  ...(await importOriginal()),
  requestApi: vi.fn(),
}));

const path = '/me/shopping-lists';
const payload = { week: '2026-11-30', planVersion: 2, name: 'Bữa tối' };
const lost = Object.assign(new Error('lost response'), {
  mutationOutcomeUncertain: true,
});
const receipt = { http: { status: 201 }, data: { listId: 'example' } };
function Screen({ session, recovered, first }) {
  const job = useOperation(() => {}, {
    session,
    scope: 'planner/' + payload.week,
    onRecovered: recovered,
  });
  return h(
    'section',
    null,
    h(
      'button',
      {
        disabled: job.locked,
        onClick: () =>
          job.run(path, 'POST', payload, first, {
            status: 201,
            key: crypto.randomUUID(),
          }),
      },
      'Generate',
    ),
    job.feedback,
  );
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
it('retains the precise shopping generation intent across unmount and isolates new sessions', async () => {
  const session = {},
    first = vi.fn(),
    recovered = vi.fn();
  requestApi.mockRejectedValueOnce(lost).mockResolvedValueOnce(receipt);
  const initial = render(h(Screen, { session, first }));
  fireEvent.click(screen.getByText('Generate'));
  await screen.findByText('Kiểm tra yêu cầu');
  initial.unmount();
  const other = render(h(Screen, { session: {} }));
  expect(screen.queryByText('Kiểm tra yêu cầu')).toBeNull();
  other.unmount();
  render(h(Screen, { session, recovered }));
  expect(screen.getByText('Generate').disabled).toBe(true);
  fireEvent.click(screen.getByText('Kiểm tra yêu cầu'));
  await vi.waitFor(() => expect(recovered).toHaveBeenCalledOnce());
  expect(requestApi.mock.calls[1]).toEqual(requestApi.mock.calls[0]);
  expect(first).not.toHaveBeenCalled();
});
it('recovers an in-flight operation after remount without allowing a second creation', async () => {
  let finish;
  requestApi
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce(receipt);
  const session = {},
    first = vi.fn(),
    recovered = vi.fn();
  const initial = render(h(Screen, { session, first }));
  fireEvent.click(screen.getByText('Generate'));
  initial.unmount();
  render(h(Screen, { session, recovered }));
  expect(screen.getByText('Generate').disabled).toBe(true);
  finish(receipt);
  fireEvent.click(await screen.findByText('Kiểm tra yêu cầu'));
  await vi.waitFor(() => expect(recovered).toHaveBeenCalledOnce());
  expect(requestApi.mock.calls[1]).toEqual(requestApi.mock.calls[0]);
  expect(first).not.toHaveBeenCalled();
});
