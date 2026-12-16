# Support Router

Распознаёт интент англоязычного банковского обращения и направляет его в очередь;
неуверенные ответы отправляет на ручной разбор.

![Реальная работа демо](docs/demo.gif)

## Результат

| Модель | Accuracy | Macro-F1 | Доля автоматических решений | Accuracy на этой доле |
| - | - | - | - | - |
| TF-IDF + логрег | 88.02% | 0.8806 | 75.10% | 95.72% |
| MiniLM (BERT) + логрег | 92.79% | 0.9277 | 94.84% | 95.21% |

Измерено на официальном тесте BANKING77: 3080 обращений, 77 интентов.
Из train перед разбиением удалены 10 строк – повторы и совпадения с test.
Оставшийся train разделён стратифицированно, seed=42: 7994 train и 1999 validation.

**Основная модель – `all-MiniLM-L6-v2` и обученная логистическая регрессия.**
Transformer семейства BERT, без дообучения энкодера в этом эксперименте.
Бейзлайн использует TF-IDF униграмм/биграмм.
Очереди `security`, `transfers`, `cards`, `account` задаются явной демонстрационной политикой;
в BANKING77 нет разметки очередей, поэтому цифры выше оценивают интенты.

## Запуск

```bash
gh auth login
gh repo clone SegmentationFaultDev/support-router
cd support-router
uv sync --locked
gh release download v0.1.0 --pattern artifacts.tar.gz
tar -xzf artifacts.tar.gz
shasum -a 256 -c artifacts/SHA256SUMS
uv run python -m support_router.demo
```

Перейдите в http://127.0.0.1:7860. Демо содержит три готовых примера и не создаёт публичную ссылку.
На первом запуске Hugging Face скачает закреплённые версии базовых моделей.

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

## Данные и лицензии

[BANKING77, PolyAI](https://huggingface.co/datasets/PolyAI/banking77) – CC BY 4.0,
[первоисточник и описание](https://github.com/PolyAI-LDN/task-specific-datasets).
[MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) – Apache 2.0.
