# RUNBOOK

## Запуск локально
```bash
npm ci
cp .env.example .env            # DATABASE_URL, DEMO_MODE, WORKER_KEY
npx drizzle-kit push
npm run build && npm run start  # http://localhost:3000
```

## Воркер и watchdog
```bash
python3 -m pip install --break-system-packages -r backend/requirements.txt
cd backend && PYTHONPATH=. NEXT_API_URL=http://localhost:3000 WORKER_KEY=<секрет> \
  DEMO_MODE=false python3 -m uvicorn main:app --host 0.0.0.0 --port 8000
```
Alpha и Beta стартуют вместе с воркером, публикуют heartbeat каждые 30 с и перезапускают зависшие задачи.

## Docker
```bash
docker compose up --build -d
docker compose exec web npx drizzle-kit push
```

## Тесты
```bash
cd backend && PYTHONPATH=. python3 -m unittest discover -s tests -t .   # 121 тест
npm exec tsc -- --noEmit && npm run build                               # фронтенд
```

## Проверки
```bash
curl http://localhost:3000/api/health
curl -H 'X-Client-Version: 2.0.0' localhost:3000/api/v1/health/sources
curl -H 'X-Client-Version: 2.0.0' localhost:3000/api/v1/events/destroyed
curl -H 'X-Client-Version: 2.0.0' localhost:3000/api/v1/regions/priority
curl localhost:3000/api/metrics
```

## Инциденты
| Симптом | Действие |
|---|---|
| `ui_level: yellow`, `alpha_beta_agree=false` | открыть `/api/v1/health/sources`, сравнить вердикты Alpha/Beta, проверить логи `backend/logs/watchdog-*.log` |
| источник `offline` | circuit breaker открыт 60 с; после half-open статус восстановится автоматически |
| `consistency_score < 0.5` | источник исключён из консенсуса; при `< 0.3` уходит алерт оператору |
| задержка > 5 с | воркер снижает интервал опроса до 10 с на 5 минут |
| RSS > 512 МБ | graceful restart задачи, запись в `watchdog_actions` |
| БД недоступна | UI показывает кэш и баннер «Данные из кэша», `MOCK_MODE=1` для теста |

## Алерты оператору
`OPERATOR_BOT_TOKEN`, `OPERATOR_CHAT_ID`. Дедупликация: 1 сообщение в 10 минут на тип.
