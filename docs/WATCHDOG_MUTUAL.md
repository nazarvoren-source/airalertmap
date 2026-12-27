# Два взаимно проверяющих watchdog

**Alpha** (`backend/app/watchdog/alpha/main.py`) и **Beta** (`backend/app/watchdog/beta/main.py`) — независимые задачи.

Каждый каждые 30 с проверяет:
1. Источники: последний успех; > 2× интервала → degraded, > 5× → down.
2. Свежесть активных событий и TTL-деактивацию.
3. БД: `integrity_check`, размер, свободное место.
4. Задержку: median > 5000 мс → алерт.
5. WS: соединения, последний heartbeat.
6. Circuit breakers: все open → «полная деградация».
7. Ресурсы: RSS > 400 МБ — лог, > 512 МБ — graceful restart.
8. Аномалии: spike, silence, conflict.
9. 5-кратную сверку источников (CONSISTENCY_CHECK.md).

Взаимная проверка:
- результаты пишутся в общий `watchdog_checks` (`app/watchdog/shared/store.py`) и в `/api/v1/watchdog/heartbeat`;
- каждый следит за живостью партнёра: нет публикации > 90 с → партнёр `down`, флаг `peer_*_silent`, алерт оператору;
- расхождение вердиктов → `watchdog_conflict = true`, `alpha_beta_agree = false`, жёлтый уровень UI;
- `quality_score` считается обоими независимо, итог — среднее; при расхождении > 0.2 приоритет у более свежего отчёта;
- self-healing идемпотентен: перед исправлением проверяется `fix_applied_by` в `watchdog_actions`.

Первый запуск: если партнёр ещё ни разу не публиковал результат, расхождением это не считается (bootstrap),
но флаг тишины поднимается. UI: футер «Watchdog Alpha · Beta», экран «Статус источников», `/api/v1/watchdog`,
метрики `watchdog_runs_total`, `watchdog_conflicts_total`, `alpha_beta_agreement_ratio`.
