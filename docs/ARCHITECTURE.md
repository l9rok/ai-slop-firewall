# Архитектура AI-Slop Firewall

## Общая схема

```text
┌────────────────────────────────────────────────────────────┐
│ Content script (isolated world)                             │
│                                                            │
│  site adapter ──► extract text/images/video/author         │
│       │                                                    │
│       ▼                                                    │
│  normalize ──► detector                                    │
│                 ├─ word TF-IDF + logistic                  │
│                 ├─ char TF-IDF + logistic                  │
│                 ├─ stylometry + logistic                   │
│                 ├─ meta-logistic ensemble                  │
│                 ├─ rule layer (cliché / human markers)     │
│                 ├─ bot signals                             │
│                 └─ image/video metadata                    │
│       │                                                    │
│       ▼                                                    │
│  Shadow DOM badge + explainer panel                        │
│       │                                                    │
│       ├─ local stats ──► background ──► tab badge          │
│       └─ local feedback / whitelist                        │
└────────────────────────────────────────────────────────────┘
```

Всё работает офлайн. `src/shared/model.js` — обычный JS-файл с коэффициентами, без `fetch`, WASM и remote code.

## Компоненты

### `src/shared/`

| Файл | Роль |
|---|---|
| `lexicon.js` | автогенерируемые списки AI-клише, human-маркеров, стоп-слов, ключевых слов |
| `model.js` | экспорт обученной модели: vocabulary, idf, coef, scaler, meta |
| `features.js` | 61 стилометрический признак; порт Python-функции |
| `detector.js` | инференс, пороги, rule-layer, боты, картинки, видео, объяснения |
| `ui.js` | Shadow DOM метка и панель, действия blur/collapse/hide |
| `storage.js` | `chrome.storage.local` + fallback на `localStorage` для демо |
| `i18n.js` | RU/EN строки |
| `utils.js` | нормализация текста, hash, определение языка, возраст аккаунта, download |

### `src/content/`

- `adapters.js` — шесть адаптеров: x, reddit, youtube, google, vk, demo. Возвращают унифицированный объект `{text, author, authorMeta, images, video, id, element}`. Reddit-адаптер обрабатывает и `shreddit-post`, и `shreddit-comment`: комментарии сканируются как отдельные элементы с теми же метками и панелью. VK-адаптер работает по видимому DOM (`article[data-post-id]`, `.wall_item`, `.post`, `.reply`, `[data-reply-id]`, `[data-testid="comment"]`, `[data-testid="board-comment-"]`, `.wall_post_text`, `.reply_content`, `[data-testid="comment-text"]`), селекторы best-effort и могут требовать обновления после редизайна. Бейдж для VK цепляется к `[data-testid="comment-text"]`/`.reply_wrap`/`.reply_content`/`.wall_post_text`, а не к контейнеру с возможным `overflow:hidden`.
- `content.js` — поиск элементов, очередь, кэш по hash текста, whitelist, статистика, обработка SPA-навигации и изменения настроек.

### P2P-метки

- `shared/crypto.js` — ECDSA P-256 identity, подпись/проверка, peer code и bundle code.
- `peer/peer.html` — профиль, доверенные пиры, экспорт/импорт подписанных меток, настройки.
- Хранилище: `peerIdentity`, `peerTrusted`, `peerLabels`, `peerOutbox`, `peerSettings`.
- Content script читает `peerLabels`; при совпадении `site:hash` показывает чип `P2P` и блок «Доверенный пир». Если локальный класс `unknown`, применяет метку пира; при конфликте сохраняет локальную оценку и показывает расхождение.
- Сервера нет: обмен bundle/кодом вручную. Live WebRTC требует signaling/STUN, поэтому в roadmap.

### История аккаунта

- `authorHistory` хранит локально `seen`, `ai`, `human`, `ageDays`, `ageSource`, `firstSeen`, `lastSeen` по ключу `site:author`.
- `buildAccount` считает trust из возраста (если он реально виден или сохранён с профиля), verified, постов в ленте, дублей, bio, аватара, подписчиков и локального фидбека.
- Если trust ≥ 0.60, AI-метка подавляется: `label=unknown`, `trustSuppressed=true`, бейдж «Доверенный»; AI-видео/пир-метки тоже помечаются как подавленные.
- Reddit/YouTube `created-timestamp`/published time — это возраст поста/видео, а не аккаунта; адаптеры кладут его в `postAgeDays` и не используют как `ageDays`.
- `captureProfileAge` подхватывает видимую дату `Joined` на страницах профилей X, Reddit и YouTube и сохраняет её в `authorHistory`; в ленте возраст может оставаться неизвестным. Частота роликов берётся из `postsInFeed` и локальной истории.

### Видео

- `analyzeVideo` объединяет disclosure, описание/транскрипт (слабо), канал, превью/обложку, возраст канала и частоту роликов. **Название видео в оценке не участвует.**
- Основной текст YouTube-карточки для score — `analysisText` из описания/транскрипта без заголовка; display-текст с заголовком используется только для отображения и fingerprint.
- Превью проходит через `analyzeImage`; при AI-обложке вес сигнала повышен. Визуального классификатора кадров пока нет.
- Покадровый и аудио-анализ не выполняются (CORS/стоимость/размер модели); UI честно указывает это.
- На YouTube адаптер возвращает только видео и watch-метаданные; `ytd-comment-*` исключены из `youtubeItems`, поэтому комментарии не сканируются.

### `src/background/`

Service worker (Chrome) / background page (Firefox):

- дефолты при установке;
- открытие онбординга;
- агрегация статистики с дедупликацией;
- бейдж с числом AI на вкладке;
- роутер сообщений для настроек/фидбека/whitelist.

### `src/popup`, `src/options`, `src/onboarding`

Обычные extension pages без inline-скриптов. Используют общий `storage.js` и `i18n.js`. В панели `showDeep` управляет глубоким разбором (он открыт сразу), `showAccountAvatar`, `showAccountAge` и `showAccountPosts` — аватаром, возрастом и постами аккаунта.

### `src/demo`

Статическая страница, которая загружает те же shared-модули и `content/adapters.js`. Демо не требует расширения:

- данные в `demo/data.js`;
- карточки рендерятся в DOM как `[data-slop-post]`;
- `demo.js` использует тот же адаптер `demo`, тот же детектор и тот же UI.

### `landing`

Отдельный маркетинговый лендинг. Не входит в extension-пакет. Ссылается на демо и README.

## Модель

### Признаки

- **Word TF-IDF**: 1–2 граммы, до 8 000 признаков, sublinear TF, L2.
- **Char TF-IDF**: 3–4 грамма, до 6 000 признаков, sublinear TF, L2. Работает для RU и EN.
- **Stylometry**: 61 число:
  - длина текста/слов/предложений;
  - средняя длина и вариативность предложений (burstiness);
  - TTR, hapax, повторы, энтропия, trigram diversity, content-word repetition;
  - пунктуация, эмодзи, хэштеги, ссылки, списки, markdown, скобки;
  - first/second person, contractions, stopwords, hedging, fillers, typos;
  - плотность AI-клише и human-маркеров;
  - заглавные буквы, вопросы/восклицания, bigram diversity;
  - читаемость, среднее число слогов, длина абзацев и списков.
- **Deep analysis**: профиль текста, 6 эвристических категорий (лексика, ритм, голос, повторы, формат, модель), согласие word/char/style и самые AI/человеческие предложения.

### Данные и длины

- HC3 human/ChatGPT answers, CoAT news, MAGE train.
- MAGE train сэмплируется по длинам: 1000 short (<200 символов), 2000 medium, 1000 long (>2500) на класс.
- RAID long-form sample (books/news/abstracts/poetry, только `attack=none`): 70/15/15 train/val/test.
- OASST1 human prompter / assistant replies: короткие чаты и комментарии, 70/15/15.
- `MIN_LEN = 24`, `MAX_LEN = 8000`: короткие комментарии и длинные тексты входят в обучение. В репозитории полные тексты не хранятся.

### Ансамбль

Три логистические регрессии дают вероятности `p_word`, `p_char`, `p_style`. Мета-логистическая регрессия (обучена на validation) combine их в `p_meta`. Порог:

```text
ai_threshold    = 0.80 - 0.25 * sensitivity   // 0.80..0.55
human_threshold = 1 - ai_threshold
```

Дефолт `sensitivity = 60` → `0.65 / 0.35`.

### Rule layer

После модели, в « uncertain middle band»:

- 3+ AI-фразы или 2 фразы + 3 слова → поднять до 0.68;
- явные human-маркеры → опустить до 0.32;
- при score < 0.42, но 6+ cliché-сигналов и ≤2 human-маркеров → 0.68.

Правила только смягчают/усиливают пограничные решения, не переопределяют уверенные. Все сработавшие сигналы показываются в панели.

Дополнительно:
- если trust аккаунта ≥ 0.60, AI-метка подавляется (`trustSuppressed`);
- AI-метка остаётся только если `evidence.ai > evidence.human`; иначе `label=unknown`, score ≤ 0.5, `balanceSuppressed=true`. Счётчик признаков показывается в панели; rule-причина весит по числу совпавших сигналов (1–4), стилевая — 0.5;
- явные AI-оговорки/самоидентификация (`as an ai language model`, `i cannot provide a response`, `i don't have personal opinions`, …) дают `hard-ai` high-confidence сигнал (вес 3) и не подавляются балансом;
- для текста длиннее 2500 символов при score ≥ 0.82 AI-метка не подавляется балансом: на длинных текстах стилевых human-причин много, а фразовых AI-сигналов мало;
- для одного предложения длиной 3–35 слов точка в конце добавляет AI-сигнал, отсутствие точки — human-сигнал. Это эвристика соцсетей, не абсолютное правило.

### Боты

Сигналы: `bot|gpt|auto` в имени/bio, длинный числовой хвост, дефолтный аватар, возраст <30/90 дней, много постов за сессию, дубли текста, followers/following, verified. Скор 0..1; `bot` при ≥0.6, `suspicious` при ≥0.4.

Дополнительно проверяется текст комментария на спам-паттерны (VK-подобные CTA, ссылки/контакты, CAPS, 8+ эмодзи): срабатывание при 2+ маркерах или маркер + ссылка/контакт. Это ловит «заработок от…, пиши в личку» и `dm me / link in bio`, не наказывая обычное обсуждение крипты или казино за одно слово.

### Картинки

Ключевые слова в `src/alt/title/filename`, известные домены, типичные размеры генераторов, disclosure в контексте. C2PA/EXIF из DOM обычно недоступны — это явно написано в панели. Визуальный классификатор — roadmap.

### Видео

Disclosure («Altered or synthetic content»), обложка/превью, описание/транскрипт (слабо), канал, возраст канала и частота роликов. **Название видео не оценивается**, комментарии YouTube не сканируются. Покадрового и аудио-анализа нет.

## Действия

| Action | Поведение |
|---|---|
| `label` | только метка (дефолт) |
| `blur` | blur на дочерних элементах поста, метка остаётся |
| `collapse` | max-height 3.4em на контенте, метка/панель остаются |
| `hide` | контент скрыт, показывается placeholder с кнопкой «Показать» |

Действия применяются только к `ai`/`bot`, не к `human`/`unknown`.

## Хранение

`chrome.storage.local`:

- `settings` — настройки и whitelist;
- `stats` — агрегаты;
- `feedback` — до 1000 локальных отметок;
- `signals` — opt-in очередь до 200 записей без текста.

В демо — `localStorage` с префиксом `aislop_demo_`.

## Производительность

- Текст обрезается до 2500 символов.
- Кэш результатов по `hash(text) + image srcs + settings`.
- Очередь по 6 элементов, `setTimeout` между батчами.
- MutationObserver + scroll throttle + периодический rescan для виртуализированных лент.
- Модель ~390 КБ; инференс — доли миллисекунды на пост на современном CPU.

## Безопасность

- Нет `eval`, remote code, inline scripts в extension pages.
- Shadow DOM изолирует стили метки от страницы.
- Текст экранируется перед вставкой в HTML.
- Content script не имеет доступа к cookies/паролям.
- Host permissions ограничены поддерживаемыми сайтами.

## Кросс-браузерность

- Chrome/Edge: MV3, `background.service_worker`.
- Firefox: MV3, `background.scripts`, `browser_specific_settings.gecko.id`.
- Общий код и content scripts; отличаются только манифесты.
- Firefox-пакет собран, но вживую не протестирован.

## Точки расширения

1. Новый сайт: добавить адаптер в `content/adapters.js` + match в манифестах.
2. Новый признак: добавить в `features.js` и `train_model.py`, переобучить, проверить parity.
3. Визуальная модель: отдельный `image-detector.js` + ONNX Runtime Web, локальные веса.
4. API: обернуть `detector.js` в Node/Python-сервис; контракт `POST /v1/check`.
5. Краудсорсинг: заменить локальную `signals` очередь на подписанные списки с явным opt-in.
