import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { TEXT_CHARACTER_ERROR, TEXT_VALIDATION_ERROR } from './validation';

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
    expect(screen.queryByText('На английском')).toBeNull();
    expect(
      screen
        .getByRole('link', { name: 'Support Router – главная' })
        .getAttribute('href'),
    ).toBe('/support-router/');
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

  it.each([
    'Моя карта украдена',
    'My cаrd was stolen',
    'Mon café',
    'Help 😊',
    '中文文本',
    '123٤',
    'Question\u200b',
    'help\x00',
    'Help\u2028',
  ])('blocks unsupported characters in %j', (value) => {
    render(<App />);
    const text = screen.getByRole('textbox');
    fireEvent.change(text, { target: { value } });
    expect(screen.getByRole('alert').textContent).toBe(TEXT_CHARACTER_ERROR);
    expect(text.getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Определить очередь' })
        .disabled,
    ).toBe(true);
    fireEvent.submit(text.closest('form')!);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts English text, digits, punctuation and line breaks', () => {
    render(<App />);
    const text = screen.getByRole('textbox');
    const submit = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Определить очередь',
    });
    for (const value of [
      'Can I transfer $125.50 (fee: 1%)? Reference #42.',
      'My card isn’t working – can you help?',
      'Hello,\nMy transfer #12 is pending.\r\nThanks!\t',
      '123',
    ]) {
      fireEvent.change(text, { target: { value } });
      expect(submit.disabled).toBe(false);
      expect(text.getAttribute('aria-invalid')).toBe('false');
      expect(screen.queryByRole('alert')).toBeNull();
    }
  });

  it('keeps invalid text blocked across model changes and allows correcting it', async () => {
    render(<App />);
    const text = screen.getByRole<HTMLTextAreaElement>('textbox');
    fireEvent.change(text, { target: { value: 'Моя карта' } });
    await userEvent.click(screen.getByRole('button', { name: 'TF-IDF + логрег' }));
    expect(text.value).toBe('Моя карта');
    expect(screen.getByRole('alert').textContent).toBe(TEXT_CHARACTER_ERROR);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Определить очередь' })
        .disabled,
    ).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(text, { target: { value: 'My card was stolen' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(text.getAttribute('aria-invalid')).toBe('false');
    await userEvent.click(screen.getByRole('button', { name: 'Определить очередь' }));
    expect(await screen.findByRole('heading', { name: 'Безопасность' })).toBeTruthy();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      text: 'My card was stolen',
      model: 'tfidf',
    });
  });

  it('displays the validation error returned by the API', async () => {
    fetchMock.mockResolvedValueOnce(response({ detail: 'Invalid text' }, 422));
    render(<App />);
    await submitExample();
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      TEXT_VALIDATION_ERROR,
    );
    expect(screen.queryByRole('heading', { name: 'Безопасность' })).toBeNull();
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
    expect(url).toBe('/support-router/predict');
    expect(options?.method).toBe('POST');
    expect(JSON.parse(String(options?.body))).toEqual({
      text: 'My card was stolen. How can I block it?',
      model: 'bert',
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
    for (const name of ['MiniLM + логрег', 'TF-IDF + логрег']) {
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(
        true,
      );
    }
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

  it('switches models without changing the text or reusing the previous result', async () => {
    fetchMock
      .mockResolvedValueOnce(response(automatic))
      .mockResolvedValueOnce(response({ ...automatic, confidence: 0.62 }));
    render(<App />);
    const neural = screen.getByRole('button', { name: 'MiniLM + логрег' });
    const classical = screen.getByRole('button', { name: 'TF-IDF + логрег' });
    expect(neural.getAttribute('aria-pressed')).toBe('true');
    await submitExample();
    await screen.findByRole('heading', { name: 'Безопасность' });
    await userEvent.click(neural);
    expect(screen.getByRole('heading', { name: 'Безопасность' })).toBeTruthy();
    await userEvent.click(classical);
    expect(classical.getAttribute('aria-pressed')).toBe('true');
    expect(neural.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('heading', { name: 'Безопасность' })).toBeNull();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe(
      'My card was stolen. How can I block it?',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Определить очередь' }));
    await screen.findByRole('heading', { name: 'Безопасность' });
    expect(screen.getByText(/62\s*%/)).toBeTruthy();
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      text: 'My card was stolen. How can I block it?',
      model: 'tfidf',
    });
    await userEvent.click(neural);
    expect(neural.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('heading', { name: 'Безопасность' })).toBeNull();
  });

  it('clears a model error when selecting the other classifier', async () => {
    fetchMock.mockResolvedValueOnce(response({ detail: 'Artifacts missing' }, 503));
    render(<App />);
    await submitExample();
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'TF-IDF + логрег' }));
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Определить очередь' }));
    await screen.findByRole('heading', { name: 'Безопасность' });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).model).toBe('tfidf');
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
