# AirAlertMap (AirGuard) — карта воздушных угроз России

MVP: карта воздушных тревог, мультиисточниковый консенсус, FastAPI watchdog и нативный Android APK.

## Возможности

- Точная SVG-карта 25 областей, Киева и Крыма (SVG Maps, CC BY 4.0).
- Фильтры тревог, БПЛА, ракет; подтверждённые/вероятные события; треки и ETA.
- PostgreSQL + Drizzle: события, статусы источников, клиентские метрики.
- Next.js API gateway и FastAPI ingestion worker с WebSocket `/ws`.
- Единый источник весов: `backend/config/weights.py`.
- Watchdog, circuit breaker, fallback официального API, TTL, SimHash, 50 км радиус.
- Android 8.0+ WebView-клиент с сохранением URL сервера.
- GitHub API: создание публичного репозитория и запуск Android-сборки через токен.
- APK в `public/downloads/airguard.apk`, публичный URL `/downloads/airguard.apk`.

## Важно: деморежим

По умолчанию `DEMO_MODE=true`. Все события и статусы явно демонстрационные. Никакие демоданные не выдаются за реальные угрозы. Для live задайте `DEMO_MODE=false` и ключи официальных API. Без ключей API помечаются `not_configured`; Telegram опрашивается только из фиксированного списка.

## Быстрый старт

Требуются Node.js 22+, PostgreSQL 16, Python 3.11+.

1. `npm ci`
2. Скопируйте `.env.example` в `.env` и задайте `DATABASE_URL`.
3. `npx drizzle-kit push`
4. `npm run build`
5. `npm run start`
6. Откройте `http://localhost:3000`.

Docker: `docker compose up --build -d`, затем `docker compose exec web npx drizzle-kit push`.

FastAPI отдельно: `pip install -r backend/requirements.txt`, затем `cd backend && uvicorn main:app --host 0.0.0.0 --port 8000`. `NEXT_API_URL` должен указывать на Next.js. PostgreSQL используется только через Drizzle (Python отправляет события в Next API).

## Источники (фиксированы)

- `https://api.alerts.in.ua/v1/iot/active_air_raid_alerts_by_oblast.json` — основной, `If-Modified-Since`.
- `https://api.ukrainealarm.com/api/v3/alerts` — резервный, `authorization: <ключ>`.
- Telegram: `kpszsu`, `war_monitor`, `monitor_ukr`, `vrv_radar`, `eRadarrua`, `vanek_nikolaev`, `aerisrimor`, `povitryanatrivogaaa`, `KozakChornobay`, `sectorv666`.

Веса и окна заданы только в `backend/config/weights.py`. Next.js читает этот файл при запуске, не дублирует веса.

## API

Все API-запросы (кроме health/metrics) требуют `X-Client-Version: 1.0.0`. Ответы содержат `X-Api-Version: 1`.

- `GET /api/health`
- `GET /api/v1/events?since=<ISO>&limit=200&cursor=<opaque>`
- `GET /api/v1/events/active`
- `GET /api/v1/events/confirmed`
- `GET /api/v1/events/{id}`
- `GET /api/v1/stats`
- `GET /api/v1/health/sources`
- `GET /api/v1/features`
- `GET /api/metrics` — Prometheus
- `POST /api/v1/client-metrics` — batch каждые 60 секунд
- `POST /api/v1/ingest` — worker ingestion, `X-Worker-Key` при настройке
- `POST /api/v1/github/publish` — создание публичного репозитория
- `WS /ws?since=<last_event_id>` — FastAPI worker, port 8000

Пример: `curl -H 'X-Client-Version: 1.0.0' http://localhost:3000/api/v1/events/active`

## Консенсус

`confidence = 1 - Π(1 - w_base * quality_score)` по уникальным источникам. `confirmed >= 0.75`, `probable >= 0.5`, `unconfirmed < 0.5` (только БД). Окна: дрон 600 с, ракета 300 с, тревога 900 с; расстояние ≤50 км. Дедупликация по SimHash (Хэмминг ≤6) в пределах 15 секунд.

Отбой: официальный API/kpszsu либо ≥2 независимых канала с суммарным эффективным весом ≥1.0. TTL: тревога 6 ч, дрон 45 мин, ракета 30 мин. Без подтверждённого отбоя событие деактивируется только по TTL.

## Android APK

Готовый debug APK: `public/downloads/airguard.apk`. Подпись debug, Android 8.0+, universal. Откройте файл, разрешите установку из источника, введите публичный HTTPS-URL сервера.

Локальная сборка (Java 17, aapt, zipalign, apksigner): `bash scripts/build-apk.sh`. Скрипт скачивает только инструменты сборки, не данные источников. Keystore создаётся в `/tmp` и не публикуется.

GitHub Actions: `.github/workflows/android.yml` собирает APK на Ubuntu с JDK17, Android SDK34 и Gradle8.7. Артефакт `airguard-apk`, release `v1.0.0`.

## Публикация через токен

В UI: «Скачать APK» → «GitHub + сборка». Создайте classic PAT с `repo` и `workflow`, введите имя репозитория и токен. Сервер создаст публичный репозиторий, загрузит исходники, исключит `.env`, `node_modules`, ключи и логи, затем запустит workflow. Токен не сохраняется.

GitHub Releases — бесплатный публичный хостинг APK. Для веб-сервера нужен HTTPS-хостинг с Node.js и PostgreSQL; GitHub Pages не запускает backend. После деплоя адрес сервера уже вшит в сборку — приложение открывает карту само, вводить ничего не нужно.

## Проверки

`npx next typegen`, `npm exec tsc -- --noEmit --pretty false`, `npm run build`.

Python: `python3 -m unittest discover -s backend/tests` (из корня проекта с `PYTHONPATH=backend`).

## Безопасность

Не используйте демоданные как официальные предупреждения. Не храните API-ключи в клиенте. Для production настройте HTTPS, release signing, rate limiting и мониторинг. Уведомления не заменяют инструкции местных властей.

## Версия 2.0 — Россия (RU, по умолчанию)

- Область: субъекты РФ (ISO 3166-2 `RU-*`). Украинские источники в режиме RU не используются; режим `SCOPE=ua` сохранён.
- Языки интерфейса: RU (по умолчанию), UK, EN — переключатель в шапке.
- Карта: Leaflet с цепочкой тайлов Яндекс → 2ГИС → OSM (ключи задаются `NEXT_PUBLIC_YANDEX_TILES`, `NEXT_PUBLIC_2GIS_TILES`).
- Источники: Telegram `t.me/s/<channel>` (BelgorodDRONE, regionbez71, radarrossiirf, mymoscow_radar, bplarussia, radar_*) и агрегаторы `bplarussia`, `drone-radar` (форматы не проверены, URL задаются env).
- Консенсус: статус `confirmed` только при ≥ 2 независимых источниках и уверенности ≥ 75%.
- Два watchdog (Alpha и Beta) проверяют друг друга в Python-воркере, перезапускают зависшие задачи и пишут heartbeat в `/api/v1/watchdog/heartbeat`. Верификация события: `watchdog.verified_by_alpha`, `verified_by_beta`, `alpha_beta_agree` (схема `schema_version: 2`).
- Запуск воркера: `cd backend && pip install -r requirements.txt && uvicorn main:app --port 8000`; тесты: `PYTHONPATH=backend python -m unittest discover -s backend/tests`.


## Версия 2.0 — Россия: приоритетные регионы, взрывы, два watchdog, 3D

### Что добавлено
- **85 субъектов РФ** (`backend/data/ru_regions.json`, `mobile/public/ru_regions.json`) с федеральными округами и zoom.
- **7 приоритетных приграничных регионов**: Ростовская, Краснодарский край, Белгородская, Брянская, Курская, Воронежская, Смоленская.
  Чипы над картой, `flyTo` (zoom 8, 1200 мс), маркеры крупнее на 20% с красной обводкой, бонус +0.05 к весу,
  опрос active 15 с / idle 40 с. Крым, Севастополь и Калининградская область в приоритет не входят.
- **Расширенная модель доверия для дронов**: s_spec +0.1, s_track +0.05, s_multi +0.05, s_priority +0.05,
  s_destroyed +0.1, p_conflict −0.1; пороги 0.70 (дрон) / 0.75 (ракета, тревога) / 0.65 (взрыв);
  `confirmed` только при ≥2 независимых источниках или одном уровне A с весом ≥0.85.
- **Детекция и визуализация взрыва**: классификация (shot_down / exploded / crashed / intercepted / destroyed),
  локация по 6 приоритетам, TTL 120 мин, огонёк + пульсирующий круг, тёмно-красная пунктирная линия,
  фильтр «Только взрывы» и иконка 🔥.
- **Точка входа (origin)**: текст → трек → граница по направлению → граница по умолчанию → unknown;
  красная светящаяся линия `#FF3B30`, счётчик «Пройдено: N км».
- **Два взаимно проверяющих watchdog** (Alpha и Beta) с 5-кратной сверкой источников и `consistency_score`
  (`(успешных/5)·0.5 + (стабильных/успешных)·0.5`), идемпотентный self-healing, алерты оператору.
- **3D-режим** на MapLibre GL с рельефом Terrarium и автоматическим fallback на 2D.
- **Экран «Обновления / Скачать APK»** с GitHub Token (только на устройстве), сравнением версий,
  скачиванием и прямой ссылкой на релиз.
- **Локализация RU (default) / UK / EN**, dead man's switch, offline-кэш 200 событий, battery saver,
  deep link `airalert://event/<id>`, доступность (aria-label, контраст, иконки типов).
- **Android**: пакет `com.example.airalertmap`, minSdk 26, targetSdk 35, разрешения INTERNET, ACCESS_NETWORK_STATE,
  POST_NOTIFICATIONS, FOREGROUND_SERVICE, WAKE_LOCK, foreground-сервис синхронизации.

### Источники (режим РФ, фиксированы)
Telegram: `BelgorodDRONE` 0.9, `regionbez71` 0.85, `rchs_belgorod` 0.85, `radarrossiirf` 0.8, `radarrussiia` 0.8,
`mymoscow_radar` 0.75, `channel_Belgorodbplaa` 0.75, `radar_rostov`/`radar_krasnodar`/`radar_kursk`/`radar_bryansk` 0.7,
`radar_piter`/`radar_msk`/`radar_ural`/`radar_spb` 0.65, `bplarussia` 0.7, `vrv_radar` 0.65, `LPRalarm` 0.6,
`Supernova_plus`/`Exilenova_plus` 0.55. Агрегаторы: `bplarussia` (bplarussia.ru), `drone-radar` (drone-radar-api.vercel.app),
`migalka` (migalka_project). `kpszsu` — эталон, только для сверки контекста, не отображается.
`war_monitor` и `aerisrimor` в режиме РФ не используются.

### API v2
`GET /api/v1/regions`, `GET /api/v1/regions/priority`, `GET /api/v1/events/destroyed`, `GET /api/v1/watchdog`,
`POST /api/v1/watchdog/heartbeat` — добавлены к прежнему набору. `/api/health` отдаёт `watchdog: {alpha, beta}`.
Старые клиенты получают `426 Upgrade Required` с `min_version` и `download_url`.

### Команды
```bash
# backend (воркер + watchdog)
cd backend && PYTHONPATH=. python3 -m uvicorn main:app --port 8000
# тесты (121)
cd backend && PYTHONPATH=. python3 -m unittest discover -s tests -t .
# mobile / web
npm run build && npm run start
# APK
bash scripts/build-apk.sh        # -> public/downloads/AirAlertMap-debug.apk
```

### Публикация и скачивание APK
- GitHub Actions: `.github/workflows/release.yml` — по тегу `v*` собирает APK (Node 24, JDK 21, SDK 35),
  прогоняет pytest и публикует `AirAlertMap-debug.apk` через `softprops/action-gh-release@v2`.
  При падении тестов релиз не создаётся.
- GitHub Pages: `docs/index.html` — описание, дисклеймер и кнопка «Скачать APK» через Releases API.
  Включается в Settings → Pages → Source: `docs/`.
- В приложении: экран «Обновления» → GitHub Token → «Проверить обновления» → «Скачать APK».
- Документация: `docs/` (12 файлов) и `LIMITATIONS.md` с честным списком ограничений.


## Детальные иконки и тёмный режим

Ассеты в `public/assets/`: `plane.svg` (самолёт-БПЛА), `drone.svg` (детальный квадрокоптер с пропеллерами),
`missile.svg` (ракета), `alert.svg` (тревога), `explosion.svg` (взрыв), `shield.svg` (ПВО),
`all-clear.svg` (отбой), `plane.png` / `drone.png`, `drone.glb` (3D). Копии — в mobile.

Переключатель темы в шапке или в настройках → «Тема приложения». Тёмная тема по умолчанию: ночная
подложка тайлов (`invert + hue-rotate + brightness + contrast`), чтобы светящиеся силуэты, красные шлейфы
и взрывы читались максимально контрастно. Светлая тема — оригинальные тайлы и светлые панели.
Выбор сохраняется в localStorage (`airguard-theme`).

## 2.0.1: спокойная карта и рабочая выкладка APK

- Карта не перерисовывается без новых данных, бесконечных анимаций нет. Дрон пролетает маршрут один раз и остаётся на месте.
- «Скачать APK» → «GitHub»: сервер создаёт публичный репозиторий и сразу кладёт готовый APK в Releases (`v2.0.1`). Нужен classic-токен с `repo` и `workflow`.
- Сборка в GitHub Actions запускается только вручную: её APK подписан другим ключом и не ставится поверх опубликованного.
- `X-Client-Version` необязателен; слишком старые версии по-прежнему получают 426.
- Из Android-приложения убран фоновый сервис, который приводил к сбою на Android 14+. targetSdk 34.
