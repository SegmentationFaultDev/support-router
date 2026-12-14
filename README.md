# Support Router

Распознаёт интент англоязычного банковского обращения и направляет его в очередь;
неуверенные ответы отправляет на ручной разбор.

[Запустить локальное демо](#запуск) · [Результаты](reports/metrics.json) · [Разбор ошибок](docs/errors.md)

![Реальная работа демо](docs/demo.gif)

## Результат

| Модель | Accuracy | Macro-F1 | Доля автоматических решений | Accuracy на этой доле |
| - | - | - | - | - |
| TF-IDF + логрег | 88.02% | 0.8806 | 75.10% | 95.72% |
| MiniLM (BERT) + логрег | 92.79% | 0.9277 | 94.84% | 95.21% |

Измерено на официальном тесте BANKING77: 3080 обращений, 77 интентов.
Из train перед разбиением удалены 10 строк – повторы и совпадения с test.
Оставшийся train разделён стратифицированно, seed=42: 7994 train и 1999 validation.
Тест не используется для выбора порога. Из сетки 0–0,99 выбирается порог с максимальным
покрытием при accuracy ≥95% на validation и хотя бы 30 принятых примерах.
Это эмпирическое условие на validation, гарантия для новых данных из него не следует.
Порог MiniLM – 0.42; TF-IDF – 0.39.

**Основная модель – замороженный `all-MiniLM-L6-v2` и обученная логистическая регрессия.**
Это компактный Transformer семейства BERT, без дообучения энкодера в этом эксперименте.
Бейзлайн использует TF-IDF униграмм/биграмм. Обе головы обучены на одинаковых 7994 примерах.
Очереди `security`, `transfers`, `cards`, `account` задаются явной демонстрационной политикой;
в BANKING77 нет разметки очередей, поэтому цифры выше оценивают интенты, а не реальные SLA маршрутизации.
Cosine-эмбеддинги нормализуются; confidence – вероятность классификатора, без отдельной калибровки.
Вход – английский текст, русский язык и определение неизвестных тем отдельно не оценивались.

## Запуск

Репозиторий и release приватные. Нужен доступ к GitHub-аккаунту, Python 3.12,
[uv](https://docs.astral.sh/uv/getting-started/installation/) и [GitHub CLI](https://cli.github.com/).
Публичного развёртывания пока нет. GIF выше записан с работающего локального интерфейса.

```bash
gh auth login
gh repo clone SegFaultEnjoyer88005553535/support-router
cd support-router
uv sync --locked
gh release download v0.1.0 --pattern artifacts.tar.gz
tar -xzf artifacts.tar.gz
shasum -a 256 -c artifacts/SHA256SUMS
uv run python -m support_router.demo
```

Открой http://127.0.0.1:7860. Демо содержит три готовых примера и не создаёт публичную ссылку.
На первом запуске Hugging Face скачает закреплённые версии базовых моделей.
Готовые обученные веса, тестовые данные и индексы лежат в приватном release;
в Git хранятся исходники, отчёты и медиа. Запускай команды из корня репозитория.

```bash
uv run uvicorn support_router.api:app --host 127.0.0.1 --port 8000
```

API-документация: http://127.0.0.1:8000/docs. `/health` проверяет процесс;
модель загружается лениво при первом запросе. При отсутствии артефактов API отвечает 503.

```bash
uv run pytest -q
uv run ruff check .
uv run ruff format --check .
docker build -t support-router .
docker run --rm -p 127.0.0.1:8000:8000 support-router
```

Dockerfile требует предварительно распакованные `artifacts/`. В Linux используется CPU PyTorch,
на macOS автоматически выбирается MPS, если он доступен. `uv.lock` фиксирует транзитивные зависимости.
Для GitHub Actions подготовлен workflow со стилем, тестами, проверкой release, повторной оценкой и сборкой контейнера.
Его загрузка пока ожидает дополнительного разрешения `workflow` в GitHub CLI; локальные проверки выполнены.
Базовые модели скачиваются из Hugging Face, интернет нужен для первого запуска и обучения.


## Повторить эксперимент

```bash
uv run python -m support_router.train --seed 42
uv run python -m support_router.evaluate
```

Обучение скачивает открытый BANKING77 и MiniLM по закреплённым ревизиям,
перезаписывает локальные `artifacts/` и `reports/`. Отдельная команда оценки использует сохранённые
тестовые тексты и эмбеддинги, не скачивает энкодер и не переобучает модель.
Код: `train.py` – split/обучение/порог, `core.py` – инференс/политика очередей,
`api.py` – FastAPI с ограничением входа 3–4000 символов, `demo.py` – Gradio.

Пример `POST /predict`: `{"text":"My card was stolen. How can I block it?"}`.
В ответе: `intent`, `queue`, `confidence`, `needs_review`.
Тесты проверяют валидацию HTTP, передачу на ручной разбор и неуспешный подбор порога.

## Данные и лицензии

[BANKING77, PolyAI](https://huggingface.co/datasets/PolyAI/banking77) – CC BY 4.0,
[первоисточник и описание](https://github.com/PolyAI-LDN/task-specific-datasets).
[MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) – Apache 2.0.
Ревизии источников и идентификатор разбиения: [reports/metrics.json](reports/metrics.json).
Наш код – MIT; лицензия кода не заменяет лицензии данных и моделей.
