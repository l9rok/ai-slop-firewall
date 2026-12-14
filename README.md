# AI-Slop Firewall

**Адблок для AI-мусора.** Локальный фильтр AI-текста, картинок, видео и ботов для X/Twitter, Reddit, YouTube, VK и Google Search.

[![CI](https://github.com/l9rok/ai-slop-firewall/actions/workflows/ci.yml/badge.svg)](https://github.com/l9rok/ai-slop-firewall/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/l9rok/ai-slop-firewall?label=release)](https://github.com/l9rok/ai-slop-firewall/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platform-Chromium%20%7C%20Firefox%20%7C%20Opera-blue.svg)](#установка)
[![Поддержать проект](https://img.shields.io/badge/Поддержать-проект-ff5c35)](https://donatex.gg/donate/l9rok)

> 💛 [Поддержать проект](https://donatex.gg/donate/l9rok) — если фильтр экономит тебе время.

![Демо-стенд AI-Slop Firewall](docs/screenshots/demo-feed.jpeg)

---

## Что это

AI-Slop Firewall помечает контент в лентах и поиске:

- **AI / человек / неизвестно** — вероятность и уверенность, а не «приговор».
- **Причины** — AI-клише, AI-оговорки, живая речь и соцсетевой сленг, спам-паттерны, ритм, голос, повторы, история аккаунта, боты, картинки и видео.
- **Глубокий разбор** — видимый профиль текста, категории, согласие моделей и самые AI/человеческие предложения.
- **Карточка аккаунта** — аватар, возраст, посты в ленте, доверие и локальная история; каждый блок можно скрыть в настройках.
- **P2P-метки** — подписанные метки от доверенных пользователей без сервера.
- **Все комментарии Reddit** — длинные ветки не обрезаются после первых 80 элементов.
- **Координированные повторы** — одинаковые и почти одинаковые тексты у разных авторов усиливают bot-сигнал; короткие «Согласен» и «спасибо» не считаются копипастой. Локальная память повторов работает между страницами, а попап показывает статистику повторов.
- **Локально** — текст и изображения не покидают браузер.

Если **доверие аккаунта ≥ 60%**, AI-метка подавляется: показывается «Доверенный», а не «AI». Это защита от ложных обвинений старых/верифицированных авторов.

AI-метка ставится только когда **признаков AI больше, чем признаков человека**. Если баланс равен или human-сигналов больше, уверенность снижается до «неизвестно», а в панели показывается счётчик признаков.

Отдельный сигнал — **пунктуация одиночного предложения**. Если пост состоит из одного предложения и заканчивается точкой, это добавляет AI-признак; если точки в конце нет — human-признак. Это эвристика для соцсетей, а не приговор: формальные тексты тоже ставят точку.

По умолчанию расширение **ничего не скрывает**: только ставит метку. Блюр, сворачивание и скрытие включаются в настройках.

**Демо без установки:** [`src/demo/index.html`](src/demo/index.html) или `demo.cmd` → `http://127.0.0.1:8765/src/demo/index.html`.

---

## Скачать

Готовые сборки — в [GitHub Releases](https://github.com/l9rok/ai-slop-firewall/releases/tag/v0.4.6):

| Браузер | Файл |
|---|---|
| **Opera / Opera GX** | [ai-slop-firewall-opera.zip](https://github.com/l9rok/ai-slop-firewall/releases/download/v0.4.6/ai-slop-firewall-opera.zip) |
| **Chrome / Edge** | [ai-slop-firewall-chrome.zip](https://github.com/l9rok/ai-slop-firewall/releases/download/v0.4.6/ai-slop-firewall-chrome.zip) |
| **Firefox** | [ai-slop-firewall-firefox.zip](https://github.com/l9rok/ai-slop-firewall/releases/download/v0.4.6/ai-slop-firewall-firefox.zip) |

Скачать весь код:

```bat
git clone https://github.com/l9rok/ai-slop-firewall.git
```

---

## Установка

> Расширение ставится как **unpacked** (распакованное). Это нормально для MVP: так работают локальные сборки без магазина.

### Opera / Opera GX

1. Скачай `ai-slop-firewall-opera.zip` и распакуй в папку.
2. Открой `opera://extensions`.
3. Включи **«Режим разработчика»**.
4. Нажми **«Загрузить распакованное расширение»** и выбери папку с `manifest.json`.
5. Закрепи **AI-Slop Firewall** на панели и нажми на иконку.

Из исходников: `install-opera.cmd` соберёт пакет, откроет папку и страницу расширений.

### Chrome / Edge

1. Скачай `ai-slop-firewall-chrome.zip` и распакуй.
2. Открой `chrome://extensions` или `edge://extensions`.
3. Включи **Developer mode**.
4. **Load unpacked** → выбери папку с `manifest.json`.
5. Закрепи расширение и открой X, Reddit, YouTube, VK или Google.

### Firefox

1. Скачай `ai-slop-firewall-firefox.zip` и распакуй.
2. Открой `about:debugging`.
3. **This Firefox → Load Temporary Add-on**.
4. Выбери `manifest.json` из распакованной папки.

Firefox-пакет собран, но вживую не тестировался. Opera GX и Edge — Chromium MV3.

---

## Как пользоваться

1. **Открой ленту** X, Reddit, YouTube, VK или Google Search.
2. На постах появятся метки: `AI 87%`, `Человек 78%`, `Бот`, `AI-видео`.
3. **Нажми на метку** — откроется панель:
   - вердикт и уверенность;
   - **Аккаунт** — аватар, возраст (если виден), verified, посты в ленте, дубли, bio, локальный фидбек;
   - **Аргументация** — AI-клише, человеческие маркеры, ритм, повторы;
   - **Глубокий разбор** — открыт сразу: профиль, 6 категорий, согласие word/char/style, предложения;
   - **Признаки бота / AI-видео / AI-картинки**;
   - кнопки «Это человек / Это AI», белый список и «Скрыть/Показать».
4. **Иконка расширения** — быстрые настройки:
   - вкл/выкл фильтра;
   - чувствительность;
   - действие: метка / блюр / сворачивать / скрывать;
   - **Аргументация** — показать/скрыть причины в панели;
   - **Глубокий разбор** — показать/скрыть детальный блок;
   - **Аватар / возраст / посты аккаунта** — показать/скрыть каждый блок отдельно;
   - боты, картинки, статистика, P2P.
5. **Белый список** — добавь автора в настройках, чтобы он не получал AI-метки.
6. **P2P-синхронизация** — `Настройки → P2P-синхронизация`:
   - передай свой peer code;
   - добавь доверенных пиров;
   - скачай bundle с подписанными метками;
   - другой пользователь импортирует bundle — метки применятся автоматически.

---

## Что проверяется

| Сайт | Что сканируется | Комментарии |
|---|---|---|
| X / Twitter | посты, изображения, видео | да |
| Reddit | посты и комментарии (new Reddit) | да |
| YouTube | **видео и канал-издатель** | **нет** |
| VK | посты и комментарии (видимый DOM) | да, best-effort |
| Google Search | органические результаты | — |
| Демо-стенд | локальные карточки | — |

На YouTube комментарии намеренно исключены, а **название видео не участвует в оценке**. Учитываются обложка, disclosure, описание/транскрипт (слабо), возраст канала (если виден на странице канала или уже сохранён локально), частота роликов и локальная история. Возраст канала подхватывается при посещении его страницы, если YouTube показывает `Joined`.

### Метрики модели

| Проверка | Accuracy | ROC-AUC |
|---|---:|---:|
| Смешанный тест EN+RU | **74.3%** | **83.2%** |
| English (HC3) | 93.0% | 97.8% |
| Russian (CoAT) | 65.9% | 71.8% |
| MAGE test, held-out | 64.9% | 71.6% |

Это вероятностный детектор, а не «детектор лжи». Подробности — [`docs/METRICS.md`](docs/METRICS.md); проверка признаков «мёртвого интернета» — [`docs/DEAD_INTERNET.md`](docs/DEAD_INTERNET.md).

### Веб-проверка

Отдельно проверял 10 human + 10 AI из MAGE test / ChangeMyView. После правок — **20/20** на tuning-наборе и **20/20** на отдельном blind-наборе. На 200 CMV-текстах: **165/200**, human **95/100**, AI **70/100**, ложных AI-меток на человеческих текстах — **0**. Добавлены короткие комментарии (24+ символов), OASST1-чаты и длинные тексты до 8000 символов, включая RAID long-form. Это development-проверка, не production-бенчмарк: [`docs/WEB_HOLDOUT.md`](docs/WEB_HOLDOUT.md) и [`docs/LEXICON_SOURCES.md`](docs/LEXICON_SOURCES.md).

---

## Приватность

- Контент анализируется **локально**; текст и изображения не отправляются на сервер.
- Нет API платформ, cookies и аккаунта.
- Настройки, статистика, фидбек и история авторов — в `chrome.storage.local`.
- P2P передаёт только `fingerprint`, сайт, класс, оценку и автора; **не текст**. Bundle подписан ECDSA.
- Подробнее — [`docs/PRIVACY.md`](docs/PRIVACY.md).

---

## Ограничения

- Детектор ошибается, особенно на коротких постах, иронии и формальном человеческом тексте.
- **Объём текста и число абзацев не используются как аргумент AI** — только справочная строка.
- Возраст аккаунта часто недоступен прямо в ленте; расширение честно пишет «неизвестен» и не подменяет его возрастом поста. На страницах профилей X, Reddit и YouTube возраст подхватывается из видимой даты `Joined`, если она есть.
- P2P в MVP — подписанные bundle/код, не live-WebRTC. Импорт автоматический, передача вручную.
- На YouTube название видео не оценивается; обложка анализируется по метаданным/контексту, без визуальной модели. Покадровый и аудио-анализ — roadmap.
- Правило «доверие ≥ 60% подавляет AI» — сознательный компромисс: доверенный автор всё ещё может публиковать AI-контент.
- Баланс признаков — эвристический счётчик видимых сигналов, а не абсолютная истина.
- Точка в конце одиночного предложения — только один из сигналов; формальный человеческий текст тоже может её ставить.
- Длинные CMV-примеры — гибрид «человек + AI-продолжение», а чистый RAID long sample небольшой. Длинные тексты поддерживаются, но не гарантируют production-точность.
- Reddit/X/VK напрямую не скрейпятся (403/CAPTCHA); новые слова и бот-паттерны собраны из публичных датасетов, поисковых сниппетов и публичных статей.
- DOM-селекторы платформ могут сломаться после редизайна; демо-стенд не зависит от них. VK особенно нестабилен: без логина доступна только часть страниц, селекторы best-effort.
- Firefox-пакет собран, но вживую не тестировался.
- Не используй метки для травли или автоматических обвинений авторов.

---

## Разработка

### Сборка

```bat
python tools\build.py
```

Результат:

```text
dist/chrome
dist/firefox
dist/opera
dist/*.zip
```

### Демо

```bat
demo.cmd
```

Или открой `src/demo/index.html` напрямую.

### Тесты

Детектор и адаптеры в реальном браузере:

```bat
python -m http.server 8765 --bind 127.0.0.1
```

Затем:

- `http://127.0.0.1:8765/tests/detector.test.html` — 34/34
- `http://127.0.0.1:8765/tests/content-integration.html` — AI/human/peer + видимый deep/аккаунт
- `http://127.0.0.1:8765/tests/reddit-adapter.test.html` — 8/8
- `http://127.0.0.1:8765/tests/vk-adapter.test.html` — 15/15, VK-посты, modern comments и бейдж-анкор
- `http://127.0.0.1:8765/tests/web-holdout.test.html` — реальный web-holdout fixture (14 human + 10 AI)
- `http://127.0.0.1:8765/tests/youtube-adapter.test.html` — 6/6, комментарии исключены, title не участвует в оценке

CI: `.github/workflows/ci.yml` → `tools/ci-tests.ps1` запускает все браузерные тесты в Edge/Chrome на Windows.
- `http://127.0.0.1:8765/tests/peer.test.html` — 6/6, ECDSA-подписи

### Модель

Готовая модель лежит в [`src/shared/model.js`](src/shared/model.js). Переобучение:

```bat
python tools\train_model.py
```

Нужны датасеты HC3/CoAT/MAGE и Python-зависимости (`scikit-learn`, `pandas`, `pyarrow`). Данные не входят в репозиторий; ссылки — в шапке `train_model.py` и [`NOTICE.md`](NOTICE.md).

### Структура

```text
src/
  manifest.*.json      Chrome / Firefox / Opera
  shared/              модель, признаки, детектор, UI, storage, i18n, crypto
  content/             адаптеры X/Reddit/YouTube/Google и content script
  background/          service worker / background page
  popup/               быстрые настройки на иконке
  options/             полные настройки
  onboarding/          первый запуск
  peer/                P2P-синхронизация меток
  demo/                интерактивный стенд
landing/               лендинг
tools/                 сборка, лексикон, обучение, иконки
tests/                 browser-тесты
docs/                  метрики, приватность, архитектура, питч
```

---

## Лицензии и данные

- Код — **MIT**, см. [`LICENSE`](LICENSE).
- HC3 — CC-BY-SA-4.0, CoAT — Apache-2.0, MAGE — Apache-2.0.
- Модель — производная от этих данных; атрибуция и условия — в [`NOTICE.md`](NOTICE.md).

---

## English summary

AI-Slop Firewall is a local, explainable AI-content filter for X, Reddit, YouTube, VK and Google. It labels text, images, videos and bot-like accounts as AI, human or unknown, shows reasons and confidence, and never uploads page content. The MVP includes a Chromium/Firefox/Opera extension, an interactive demo, a landing page, a trained lightweight model and honest evaluation metrics. It is a probabilistic tool, not an accusation engine.
