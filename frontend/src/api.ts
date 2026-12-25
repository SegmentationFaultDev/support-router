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

export async function predict(text: string, signal: AbortSignal): Promise<Prediction> {
  let response: Response;
  try {
    response = await fetch('/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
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
      throw new Error('Введите обращение длиной от 3 до 4000 символов.');
    }
    throw new Error('Не удалось обработать обращение. Повторите попытку.');
  }
  const data: unknown = await response.json().catch(() => null);
  if (!isPrediction(data)) {
    throw new Error('Сервис вернул некорректный результат. Повторите попытку.');
  }
  return data;
}
