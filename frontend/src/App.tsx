import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { predict } from './api';
import type { Prediction } from './api';

const MAX_LENGTH = 4000;
const EXAMPLES = [
  { title: 'Украденная карта', text: 'My card was stolen. How can I block it?' },
  { title: 'Задержка перевода', text: 'My bank transfer has not arrived yet' },
  { title: 'Личные данные', text: 'How do I change my personal details?' },
];
const QUEUES: Record<string, string> = {
  security: 'Безопасность',
  transfers: 'Переводы',
  cards: 'Банковские карты',
  account: 'Аккаунт',
  manual_review: 'Ручной разбор',
};
const percent = new Intl.NumberFormat('ru-RU', {
  style: 'percent',
  maximumFractionDigits: 1,
});

function readableIntent(intent: string): string {
  const text = intent.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Result({ prediction }: { prediction: Prediction | null }): ReactElement {
  if (!prediction) {
    return (
      <div className="empty-result">
        <span className="empty-symbol" aria-hidden="true">
          ↗
        </span>
        <h3>Здесь появится результат</h3>
        <p>
          Введите обращение или выберите пример, затем нажмите «Определить очередь».
        </p>
      </div>
    );
  }
  return (
    <div className="prediction">
      <span className={`decision ${prediction.needs_review ? 'review' : 'automatic'}`}>
        <span className="decision-dot" aria-hidden="true" />
        {prediction.needs_review
          ? 'Нужна ручная проверка'
          : 'Можно направить автоматически'}
      </span>
      <div className="queue-block">
        <p className="result-label">Очередь поддержки</p>
        <h3>{QUEUES[prediction.queue] ?? readableIntent(prediction.queue)}</h3>
      </div>
      <dl className="result-details">
        <div>
          <dt>Тема обращения</dt>
          <dd>{readableIntent(prediction.intent)}</dd>
        </div>
        <div>
          <dt>Уверенность классификатора</dt>
          <dd className="confidence">{percent.format(prediction.confidence)}</dd>
        </div>
      </dl>
      <div className="confidence-track" aria-hidden="true">
        <span style={{ width: `${prediction.confidence * 100}%` }} />
      </div>
      {prediction.needs_review && (
        <p className="review-note">
          Уверенности недостаточно для автоматической маршрутизации. Для обращения
          выбрана очередь ручного разбора.
        </p>
      )}
    </div>
  );
}

export function App(): ReactElement {
  const [text, setText] = useState('');
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const valid = text.trim().length >= 3 && text.length <= MAX_LENGTH;

  useEffect(() => () => request.current?.abort(), []);

  function changeText(value: string): void {
    setText(value);
    setPrediction(null);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!valid || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setPrediction(null);
    setError('');
    try {
      setPrediction(await predict(text.trim(), controller.signal));
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(
          failure instanceof Error
            ? failure.message
            : 'Не удалось обработать обращение.',
        );
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current = null;
    }
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="/" aria-label="Support Router – главная">
          <span className="brand-mark" aria-hidden="true">
            sr
          </span>
          <span>Support Router</span>
        </a>
        <span className="header-note">Классификация обращений</span>
      </header>
      <main>
        <div className="intro">
          <p className="eyebrow">Банковская поддержка</p>
          <h1>Каждому обращению – своя очередь</h1>
          <p className="intro-description">
            Определите тему обращения и подходящую очередь поддержки. Неоднозначные
            случаи помечаются для ручного разбора.
          </p>
        </div>
        <div className="workspace">
          <section className="panel input-panel" aria-labelledby="input-title">
            <div className="panel-heading">
              <h2 id="input-title">Обращение</h2>
              <span className="language-badge">На английском</span>
            </div>
            <form onSubmit={submit}>
              <label htmlFor="ticket">Текст обращения</label>
              <p className="field-description" id="ticket-description">
                Введите банковское обращение на английском языке.
              </p>
              <textarea
                id="ticket"
                lang="en"
                aria-describedby="ticket-description character-count"
                placeholder="Например: My card was stolen. How can I block it?"
                value={text}
                onChange={(event) => changeText(event.currentTarget.value)}
                maxLength={MAX_LENGTH}
                disabled={busy}
                spellCheck={false}
              />
              <div className="field-footer">
                <span>От 3 до 4000 символов</span>
                <output id="character-count">
                  {text.length} / {MAX_LENGTH}
                </output>
              </div>
              <button className="submit-button" type="submit" disabled={!valid || busy}>
                <span>{busy ? 'Определяем очередь…' : 'Определить очередь'}</span>
                <span aria-hidden="true">{busy ? '…' : '↗'}</span>
              </button>
              {error && (
                <p className="error-message" role="alert">
                  {error}
                </p>
              )}
            </form>
            <div className="examples">
              <p>Попробуйте на примерах</p>
              <div className="example-buttons">
                {EXAMPLES.map((example) => (
                  <button
                    type="button"
                    key={example.title}
                    disabled={busy}
                    onClick={() => changeText(example.text)}
                  >
                    {example.title}
                  </button>
                ))}
              </div>
            </div>
          </section>
          <section
            className="panel result-panel"
            aria-labelledby="result-title"
            aria-busy={busy}
          >
            <div className="panel-heading">
              <h2 id="result-title">Результат маршрутизации</h2>
            </div>
            <div role="status" aria-live="polite" aria-atomic="true">
              {busy ? (
                <div className="empty-result pending">
                  <span className="loading-ring" aria-hidden="true" />
                  <h3>Анализируем обращение</h3>
                  <p>
                    Первый запрос может занять больше времени: модель загружается в
                    память.
                  </p>
                </div>
              ) : (
                <Result prediction={prediction} />
              )}
            </div>
          </section>
        </div>
      </main>
      <footer className="site-footer">Support Router</footer>
    </div>
  );
}
