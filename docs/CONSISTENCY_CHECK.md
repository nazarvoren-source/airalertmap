# 5-кратная сверка источников

Каждый watchdog (Alpha и Beta) независимо выполняет цикл из **5 запросов** к каждому активному источнику
с интервалом `CONSISTENCY_CHECK_INTERVAL_SEC = 30` в пределах окна `CONSISTENCY_WINDOW_MIN = 10`.

Для каждого запроса фиксируются: `request_at`, `success`, `response_hash` (API) или `last_message_id` + `last_message_hash`
(Telegram), `latency_ms`.

```
consistency_score = (successful_requests / 5) · 0.5 + (stable_responses / successful_requests) · 0.5
```

- 5/5 идентичных → 1.0; 4 → 0.8; 3 → 0.6; 2 → 0.4; 1 → 0.2; 0 → 0.0.
- **Telegram:** новое сообщение между запросами — не нестабильность, фиксируется `new_message_detected = true`,
  score считается по стабильности уже известных сообщений (не удалены и не отредактированы задним числом).
- **API:** изменение списка тревог нормально; стабильностью считается валидная структура и наличие обязательных полей.

Влияние:
- `w_effective = w_base · quality_score · consistency_score + бонусы − штрафы`;
- `< 0.5` → `unstable`, события источника не идут в консенсус;
- `< 0.3` → `unreliable` + алерт оператору;
- `≥ 0.9` → бонус +0.05.

UI: колонка Consistency на экране «Статус источников» с цветом (≥0.9 зелёный, 0.7–0.9 жёлтый, 0.5–0.7 оранжевый, <0.5 красный),
в попапе события у каждого источника `q%` и `c%`. Метрики: `source_consistency_score`, `source_consistency_checks_total`,
`source_consistency_failures_total`, `source_new_message_detected_total`. Тесты: `test_consistency.py`, `test_consistency_watchdog.py`.

Задержка реакции: полный цикл ≈ 2.5 мин на источник, поэтому деградация отражается не мгновенно.
