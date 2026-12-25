import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const automatic = {
  intent: 'lost_or_stolen_card',
  queue: 'security',
  confidence: 0.981,
  needs_review: false,
};
const fetchMock = vi.fn<typeof fetch>();

function response(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function submitExample(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'Украденная карта' }));
  await userEvent.click(screen.getByRole('button', { name: 'Определить очередь' }));
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(response(automatic));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('Support Router interface', () => {
  it('disables submission for blank, short and oversized requests', () => {
    render(<App />);
    const text = screen.getByRole('textbox', { name: 'Текст обращения' });
    const submit = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Определить очередь',
    });
    for (const value of ['', '   ', 'ab', 'x'.repeat(4001)]) {
      fireEvent.change(text, { target: { value } });
      expect(submit.disabled).toBe(true);
    }
    fireEvent.change(text, { target: { value: 'x'.repeat(4000) } });
    expect(submit.disabled).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('submits the trimmed text and displays the actual routing result', async () => {
    render(<App />);
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '  My card was stolen. How can I block it?  ' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Определить очередь' }));
    expect(await screen.findByRole('heading', { name: 'Безопасность' })).toBeTruthy();
    expect(screen.getByText('Lost or stolen card')).toBeTruthy();
    expect(screen.getByText(/98,1\s*%/)).toBeTruthy();
    expect(screen.getByText('Можно направить автоматически')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/predict');
    expect(options?.method).toBe('POST');
    expect(JSON.parse(String(options?.body))).toEqual({
      text: 'My card was stolen. How can I block it?',
    });
  });

  it('shows manual review for an uncertain prediction', async () => {
    fetchMock.mockResolvedValue(
      response({
        ...automatic,
        queue: 'manual_review',
        confidence: 0.31,
        needs_review: true,
      }),
    );
    render(<App />);
    await submitExample();
    expect(await screen.findByRole('heading', { name: 'Ручной разбор' })).toBeTruthy();
    expect(screen.getByText('Нужна ручная проверка')).toBeTruthy();
    expect(screen.queryByText('Можно направить автоматически')).toBeNull();
    expect(screen.getByText(/31\s*%/)).toBeTruthy();
  });

  it('blocks duplicate requests and editing while the prediction is pending', async () => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
    );
    render(<App />);
    await submitExample();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').disabled).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Определяем очередь…' })
        .disabled,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Личные данные' }).disabled,
    ).toBe(true);
    expect(screen.getByText('Анализируем обращение')).toBeTruthy();
    fireEvent.submit(screen.getByRole('textbox').closest('form')!);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => finish(response(automatic)));
    expect(await screen.findByRole('heading', { name: 'Безопасность' })).toBeTruthy();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').disabled).toBe(false);
  });

  it('clears a stale result when the input or selected example changes', async () => {
    render(<App />);
    await submitExample();
    await screen.findByRole('heading', { name: 'Безопасность' });
    await userEvent.click(screen.getByRole('button', { name: 'Задержка перевода' }));
    expect(screen.queryByRole('heading', { name: 'Безопасность' })).toBeNull();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe(
      'My bank transfer has not arrived yet',
    );
    expect(screen.getByText('Здесь появится результат')).toBeTruthy();
  });

  it('allows retrying after a model availability error', async () => {
    fetchMock.mockResolvedValueOnce(response({ detail: 'Artifacts missing' }, 503));
    render(<App />);
    await submitExample();
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Модель пока недоступна. Попробуйте позже.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Определить очередь' }));
    expect(await screen.findByRole('heading', { name: 'Безопасность' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reports a network failure without leaving the form blocked', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<App />);
    await submitExample();
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Не удалось связаться с сервером. Повторите попытку.',
    );
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Определить очередь' })
        .disabled,
    ).toBe(false);
  });

  it.each([
    { ...automatic, confidence: 10 },
    { ...automatic, needs_review: 'no' },
    { queue: 'security' },
  ])('rejects a malformed prediction', async (value) => {
    fetchMock.mockResolvedValue(response(value));
    render(<App />);
    await submitExample();
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Сервис вернул некорректный результат. Повторите попытку.',
    );
    expect(screen.queryByRole('heading', { name: 'Безопасность' })).toBeNull();
  });

  it('aborts an in-flight request on unmount', async () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => {}));
    const { unmount } = render(<App />);
    await submitExample();
    const signal = fetchMock.mock.calls[0][1]?.signal;
    expect(signal?.aborted).toBe(false);
    unmount();
    await waitFor(() => expect(signal?.aborted).toBe(true));
  });
});
