# AI-Slop Firewall

**Адблок для AI-мусора.** Локальный фильтр AI-текста, картинок, видео и ботов для X/Twitter, Reddit, YouTube и Google Search.

> MVP-концепт. Детектор вероятностный: он показывает «AI», «человек» или «неизвестно», причины и уверенность, а не выдаёт приговор. По умолчанию ничего не скрывает — только помечает.

- **Демо-стенд:** [`src/demo/index.html`](src/demo/index.html) или `demo.cmd`
- **Лендинг:** [`landing/index.html`](landing/index.html)
- **Метрики модели:** [`docs/METRICS.md`](docs/METRICS.md)
- **Приватность:** [`docs/PRIVACY.md`](docs/PRIVACY.md)
- **Архитектура:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Питч:** [`docs/PITCH.md`](docs/PITCH.md)

## Быстрый старт

### 1. Демо без установки

```bat
D:\ii\ai-slop-firewall\demo.cmd
```

Откроется `http://127.0.0.1:8765/src/demo/index.html`. Демо работает и без сервера: можно открыть `src/demo/index.html` напрямую (localStorage на `file://` может не сохраняться).

В демо:
- четыре вкладки — X, Reddit, YouTube, Google;
- метки AI / человек / бот / неизвестно;
- клик по метке открывает панель с причинами;
- ползунок чувствительности, действия (метка / блюр / сворачивание / скрытие), белый список;
- кнопки «Это человек / Это AI» сохраняют фидбек локально.

### 2. Установка расширения

Собрать пакеты:

```bat
D:\ii\.venv\Scripts\python.exe tools\build.py
```

Получится:

```text
dist/
  chrome/                  ← распакованное расширение для Edge/Chrome
  firefox/                 ← распакованное расширение для Firefox
  opera/                   ← распакованное расширение для Opera / Opera GX
  ai-slop-firewall-chrome.zip
  ai-slop-firewall-firefox.zip
  ai-slop-firewall-opera.zip
  README.txt
```

**Edge / Chrome**

1. Откройте `edge://extensions` или `chrome://extensions`.
2. Включите «Режим разработчика».
3. «Загрузить распакованное» → `dist/chrome`.
4. Откройте X, Reddit, YouTube или Google Search.

**Firefox**

1. Откройте `about:debugging`.
2. «This Firefox» → «Load Temporary Add-on».
3. Выберите `dist/firefox/manifest.json`.

**Opera / Opera GX**

1. Запустите `install-opera.cmd` — он соберёт пакет, откроет `dist/opera` и попробует открыть `opera://extensions`.
2. Или вручную: `opera://extensions` → «Режим разработчика» → «Загрузить распакованное расширение» → `dist/opera`.
3. Закрепите **AI-Slop Firewall** на панели и нажмите на иконку.

На этой машине есть **Opera GX** и **Edge**; Chrome и Firefox не установлены. Chrome-пакет совместим с Chromium, Opera-пакет собран из того же кода, Firefox-пакет собран, но вживую не протестирован.

## Статус проверки (2026-12-11)

- `tests/detector.test.html`: **PASS 21/21** в Edge headless.
- `tests/content-integration.html`: **PASS**, AI-пост → `ai`, человеческий → `human`, P2P-метка → `ai` + флаг peer, 3 бейджа.
- `tests/reddit-adapter.test.html`: **PASS 8/8**, включая `shreddit-comment` (текст, автор, почтовый возраст, id).
- `tests/youtube-adapter.test.html`: **PASS 5/5** — видео и канал сканируются, `ytd-comment-*` исключены.
- `tests/peer.test.html`: **PASS 6/6** — ECDSA-подпись, проверка, peer code, bundle code.
- P2P bundle export/import: **PASS** — 2 подписанные метки, trust, автоприменение.
- Глубокий разбор проверен в демо: профиль (59 слов / 13 предложений / TTR 0.81 / CV 0.56), 6 категорий, согласие word/char/style и highlights предложений.
- Собранное расширение `dist/chrome` загружено в Edge headless: content script отработал, AI-пост получил 98%, человеческий — 9%, бейджи вставлены.
- Демо Reddit: 4 поста + 2 комментария; AI-комментарий — 99%, человеческий — 88%, бот-сигналы — 100%.
- Реальный Reddit `r/SubSimulatorGPT2`: 25 GPT-2 комментариев, модель нашла 1 AI (68%), остальные human/unknown — ложных обвинений нет.
- Демо: X / Reddit / YouTube / Google — все вкладки рендерятся и сканируются без JS-ошибок.
- Попап, настройки и онбординг рендерятся; **живые селекторы X/Reddit/YouTube/Google вживую не проверялись** (нужны аккаунты и ручной тест).

## Что уже работает

- **Текст:** гибрид word/char TF-IDF + 61 стилометрический признак + правила для AI-клише + глубокий разбор по предложениям.
- **Reddit-комментарии:** `shreddit-comment` сканируются как отдельные элементы — с теми же метками, панелью и фидбеком, что и посты.
- **Глубокий разбор:** профиль текста, 6 категорий (лексика / ритм / голос / повторы / модель / аккаунт), согласие word/char/style и самые AI/человеческие предложения.
- **История аккаунта:** возраст (если виден), verified, посты в ленте, дубли, bio, стандартный аватар и локальный фидбек. Объём текста/абзацы больше не подаются как аргумент AI.
- **P2P-метки:** подписанные bundle/код между доверенными пользователями, без сервера; импорт автоматически применяет метки.
- **AI-видео:** disclosure, title/description, канал, транскрипт и превью; покадровый/аудио-анализ — roadmap.
- **Три класса:** AI / человек / неизвестно. Порог сдвигается ползунком чувствительности.
- **Объяснения:** топ сигналов, вероятность, разговорные маркеры, AI-клише, стилометрия.
- **Боты:** возраст аккаунта, дефолтный аватар, числовой ник, bio, частота постов, дубли текста, verified.
- **Картинки:** подписи, alt, URL, имена файлов, размеры, известные источники (Midjourney, DALL·E, Stable Diffusion). Честно пишет «неизвестно», если сигналов нет.
- **Видео:** disclosure («Altered or synthetic content»), название/описание, канал.
- **Белый список авторов** и локальный фидбек.
- **Попап на иконке:** вкл/выкл, чувствительность, действие, аргументация, глубокий разбор, боты и картинки.
- **Настройки, онбординг, демо, лендинг.**
- **Приватность:** контент не покидает браузер; opt-in очередь агрегатов не содержит текста и никуда не уходит.

## P2P без серверов

В расширении есть **P2P-синхронизация меток**:

1. Откройте **Настройки → P2P-синхронизация** (или кнопку в попапе).
2. Передайте свой **peer code** человеку, которому доверяете.
3. Нажмите **«Скачать bundle»** — это JSON с вашими метками «Это AI / Это человек», подписанный ECDSA P-256.
4. Другой пользователь импортирует bundle и подтверждает доверие к пиру.
5. Его расширение автоматически применит метки к постам с тем же отпечатком; в панели появится блок «Доверенный пир» и чип `P2P`.

Это **не live-WebRTC**: без сервера и signaling обмен идёт файлом/кодом через любой мессенджер. Live WebRTC возможен только при ручном обмене offer/answer и часто требует STUN, поэтому вынесен в roadmap. Текст постов не передаётся — только fingerprint, сайт, класс, оценка и автор.

## Поддерживаемые сайты

| Сайт | Что сканируется | Статус |
|---|---|---|
| X / Twitter | посты в ленте, изображения, видео | селекторы best-effort |
| Reddit | посты и комментарии (new Reddit) | селекторы best-effort |
| YouTube | видео и канал-издатель; комментарии **не сканируются** | селекторы best-effort |
| Google Search | органические результаты | селекторы best-effort |
| Демо-стенд | локальные карточки | стабильно |

DOM-селекторы платформ могут сломаться после редизайна. Демо-стенд от них не зависит. Для живых сайтов используйте аккаунты и проверяйте вручную; в консоли можно включить `localStorage.aislop_debug = "1"` и смотреть логи.

## Как это устроено

```text
DOM страницы
  → site adapter (X / Reddit / YouTube / Google / demo)
  → normalize text
  → word TF-IDF ─┐
  → char TF-IDF ─┼→ meta-logistic → probability
  → stylometry ──┘        │
  → rules / bot / image / video signals
  → badge + panel with reasons
  → local stats / feedback / whitelist
```

Модель обучена на:

- **HC3** — английские ответы Reddit/ELI5 и ChatGPT, CC-BY-SA-4.0;
- **CoAT** — русские человеческие и сгенерированные тексты, Apache-2.0;
- **MAGE train** — английские тексты разных доменов, Apache-2.0.

Подробности и честные метрики — в [`docs/METRICS.md`](docs/METRICS.md).

### Метрики (кратко)

| Проверка | Accuracy | ROC-AUC |
|---|---:|---:|
| Смешанный тест (EN+RU) | **0.765** | **0.854** |
| English (HC3) | 0.957 | 0.996 |
| Russian (CoAT) | 0.704 | 0.778 |
| MAGE test, held-out | 0.650 | 0.705 |

Это не production-детектор. Ложные срабатывания неизбежны; поэтому есть «неизвестно», объяснения, белый список и режим «только метка».

## Разработка

### Модель

```bat
D:\ii\.venv\Scripts\python.exe tools\train_model.py
```

Скрипт читает `tools/data/*.parquet|csv|jsonl` (HC3, CoAT, MAGE), обучает три базовые модели и мета-ансамбль, пишет:

- `src/shared/model.js` — модель для браузера;
- `tools/data/model.json` — та же модель в JSON;
- `docs/METRICS.md` — отчёт.

Данные не входят в runtime расширения. Для повторного обучения их нужно скачать заново (ссылки в шапке `tools/train_model.py`).

### Лексикон

`tools/lexicon.json` — единый источник AI-клише, человеческих маркеров, стоп-слов и ключевых слов для ботов/картинок/видео.

```bat
D:\ii\.venv\Scripts\python.exe tools\gen_lexicon_js.py
```

### Сборка

```bat
D:\ii\.venv\Scripts\python.exe tools\build.py
```

### Тесты

Детектор в реальном браузере:

```bat
D:\ii\.venv\Scripts\python.exe -m http.server 8765 --bind 127.0.0.1
```

Затем откройте `http://127.0.0.1:8765/tests/detector.test.html` или выполните:

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless --disable-gpu --dump-dom "http://127.0.0.1:8765/tests/detector.test.html" | Select-String "data-status"
```

Ожидается `PASS 21/21`.

Страницы demo / popup / options / onboarding также можно открыть через локальный сервер для проверки вёрстки и JS.

## Структура проекта

```text
ai-slop-firewall/
  src/
    manifest.chrome.json
    manifest.firefox.json
    shared/          модель, лексикон, признаки, детектор, UI, storage, i18n
    content/         адаптеры сайтов и content script
    background/      service worker / background page
    popup/           попап
    options/         настройки
    onboarding/      первый запуск
    demo/            интерактивный стенд
    assets/icons/
  landing/           лендинг
  tools/             обучение, лексикон, сборка, иконки
  tests/             browser-тесты и отладочные страницы
  docs/              метрики, приватность, архитектура, питч
  dist/              собранные пакеты
```

## Приватность

- Контент анализируется локально; текст и изображения не отправляются на сервер.
- Нет API платформ, cookies и аккаунта.
- Настройки, статистика и фидбек — в `chrome.storage.local` (в демо — `localStorage`).
- Opt-in в MVP только складывает агрегаты в локальную очередь; сети нет.
- Подробнее: [`docs/PRIVACY.md`](docs/PRIVACY.md).

## Ограничения

- Детектор ошибается, особенно на коротких постах, иронии, техническом/формальном человеческом тексте.
- Модель обучена на корпусах, а не на живых лентах; доменный сдвиг реален.
- Объём текста и число абзацев больше не показываются как аргументы AI; они только справочные. Возраст аккаунта часто недоступен в ленте — расширение честно пишет «неизвестен» и не подменяет его возрастом поста.
- P2P в MVP — подписанные bundle/код, не live-соединение. Импорт автоматический, передача — вручную.
- Видео анализируется по disclosure, тексту, каналу, транскрипту и превью; покадрового/аудио-анализа пока нет. На YouTube сканируются только видео и канал-издатель — комментарии намеренно игнорируются.
- Картинки анализируются по косвенным сигналам, а не визуальной моделью.
- DOM-селекторы платформ хрупкие.
- Firefox-пакет не протестирован вживую.
- Нет платежей, сервера, краудсорс-синхронизации и API — это roadmap.
- Не используйте метки для травли или автоматических обвинений авторов.

## Бизнес-модель

- **Free:** локальный MVP, 2 сайта, базовые метки.
- **Pro:** $4.99/мес — все сайты, чувствительность, безлимитный whitelist, экспорт.
- **Team / API:** от $99/мес — API для медиа и школ, командные списки, аудит.
- **B2B:** лицензии платформам, медиа, образовательным продуктам.

Подробнее — [`docs/PITCH.md`](docs/PITCH.md).

## Roadmap

1. Живые селекторы и ручное тестирование на X/Reddit/YouTube/Google.
2. Визуальный детектор изображений (ONNX, локально).
3. Синхронизация opt-in списков и подписанные краудсорс-листы.
4. API `/v1/check` для медиа и школ.
5. Firefox: подпись и постоянная установка.
6. Telegram/VK/Instagram.

## Лицензии и данные

- Код — MIT (см. [`LICENSE`](LICENSE)).
- HC3 — CC-BY-SA-4.0, авторы Hello-SimpleAI.
- CoAT — Apache-2.0, RussianNLP.
- MAGE — Apache-2.0, авторы MAGE.
- Веса модели — производная от этих данных; при распространении сохраняйте атрибуцию и условия лицензий датасетов. См. [`NOTICE.md`](NOTICE.md).

## English summary

AI-Slop Firewall is a local, explainable AI-content filter for X, Reddit, YouTube and Google. It labels text, images, videos and bot-like accounts as AI, human or unknown, shows reasons and confidence, and never uploads page content. The MVP includes a Chromium/Firefox extension, an interactive demo, a landing page, a trained lightweight model and honest evaluation metrics. It is a probabilistic tool, not an accusation engine.
