import { TEXT_VALIDATION_ERROR } from './validation';

export type ClassifierModel = 'bert' | 'tfidf';
export const DEFAULT_MODEL: ClassifierModel = 'bert';

export interface Prediction {
  intent: string;
  queue: string;
  confidence: number;
  needs_review: boolean;
}

function isPrediction(value: unknown): value is Prediction {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.intent === 'string' &&
    item.intent.length > 0 &&
    typeof item.queue === 'string' &&
    item.queue.length > 0 &&
    typeof item.confidence === 'number' &&
    Number.isFinite(item.confidence) &&
    item.confidence >= 0 &&
    item.confidence <= 1 &&
    typeof item.needs_review === 'boolean'
  );
}

export async function predict(
  text: string,
  signal: AbortSignal,
  model: ClassifierModel = DEFAULT_MODEL,
): Promise<Prediction> {
  let response: Response;
  try {
    response = await fetch(`${import.meta.env.BASE_URL}predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model }),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error('Не удалось связаться с сервером. Повторите попытку.');
  }
  if (!response.ok) {
    if (response.status === 503) {
      throw new Error('Модель пока недоступна. Попробуйте позже.');
    }
    if (response.status === 422) {
      throw new Error(TEXT_VALIDATION_ERROR);
    }
    throw new Error('Не удалось обработать обращение. Повторите попытку.');
  }
  const data: unknown = await response.json().catch(() => null);
  if (!isPrediction(data)) {
    throw new Error('Сервис вернул некорректный результат. Повторите попытку.');
  }
  return data;
}
