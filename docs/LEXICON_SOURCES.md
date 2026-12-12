# Откуда взялись новые слова и паттерны

Прямой скрейпинг Reddit, X/Twitter и VK оказался недоступен: Reddit отдаёт **403**, X/Nitter — **451**, VK без авторизации показывает CAPTCHA/заглушку. Поэтому использованы **публичные датасеты, публичные поисковые сниппеты и статьи**, без логинов, приватных страниц и персональных данных.

## Reddit и Twitter

Смотрел публичные треды/подборки сленга через поиск и добавил только устойчивые разговорные маркеры, а не отдельные редкие мемы:

- Reddit: [r/PetPeeves — список сленга](https://www.reddit.com/r/PetPeeves/comments/1qp7pu6/crine_instead_of_crying/), [r/CasualConversation — favorite slang](https://reddit.com/r/CasualConversation/comments/1u3sdyl/what_are_your_favorite_slang_words/), [r/AskReddit — slang 2026](https://www.reddit.com/r/AskReddit/comments/1wn7ig3/whats_one_slang_term_youre_completely_over_in_2026/), [Reddit expressions](https://support.reddithelp.com/hc/en-us/articles/205313845-What-do-these-expressions-mean).
- Twitter/соцсети: [slang.net/twitter](https://slang.net/terms/twitter), [Preply — internet abbreviations](https://preply.com/en/blog/the-most-used-internet-abbreviations-for-texting-and-tweeting/), [Sprout Social — social media acronyms](https://sproutsocial.com/insights/twitter-term-definitions/).

Добавлены, например:

- `lmfao`, `smh`, `til`, `eli5`, `icymi`, `fwiw`, `ymmv`, `goat`, `fomo`, `iykyk`, `brb`, `afaik`, `tldr`, `nsfw`, `aita`, `yta`, `nta`, `esh`, `ianal`, `irl`, `tbf`, `iirc`;
- `bussin`, `cheugy`, `delulu`, `finna`, `bae`, `boomer`, `chad`, `dank`, `clout`, `simp`, `rizz`, `mid`, `based`, `ratio`, `slay`, `amped`, `lowkey`, `highkey`, `deadass`, `nah`, `welp`, `oof`, `yikes`, `bruv`;
- `crash out`, `body count`, `let him cook`, `let her cook`, `i can't even`, `i'm dead`, `fr fr`, `on god`, `touch grass`, `you know what i mean`.

## VK и боты

VK-комментарии без логина не отдаются, но публичная статья про антиспам ВКонтакте даёт типичные паттерны:

- [Спам в комментариях ВКонтакте](https://blog.etochat.bot/spam-v-kommentariyah-vkontakte)
- Пример из статьи: `«Заработок от 5000 в день без вложений, пиши в личку»`.
- Также: ссылки на чужие сайты/каналы/казино, телефоны, @ники, `пиши в тг` / `в вотсап`, CAPS, 8+ эмодзи, повторы.

В детектор добавлены `botPhrases` (RU/EN) и текстовый спам-сигнал:

- `заработок от`, `без вложений`, `пиши в личку`, `напиши в личку`, `пиши в тг`, `пиши в вотсап`, `в личные сообщения`, `ссылка в профиле`, `переходи по ссылке`, `подпишись на канал`, `казино`, `ставки`, `крипта`, `инвестиции`, `промокод`, `бесплатный курс`, `удаленная работа`, `без опыта`, `от 100000`, `доход в день`, `заработок в день`, `в телеграм`, `в вотсап`;
- `dm me`, `link in bio`, `check my profile`, `make money`, `crypto`, `casino`, `betting`, `promo code`, `free course`, `join my telegram`, `whatsapp me`, `earn from home`, `passive income`, `click the link`, `no investment`, `daily profit`, `forex`, `investment opportunity`, `telegram channel`, `whatsapp`.

Срабатывает не одно слово, а комбинация: 2+ спам-маркера, либо маркер + ссылка/контакт. Это снижает ложные срабатывания на обычные обсуждения крипты или казино.

## AI-тексты и AI-чаты

- **HC3** (CC-BY-SA-4.0): human answers и ChatGPT answers, Reddit ELI5 + ассистентские ответы — источник AI-чат-оборотов.
- **MAGE** (Apache-2.0): Reddit ChangeMyView human/AI, короткие и средние тексты.
- **RAID** (MIT): длинные human/AI тексты из books/news/abstracts/poetry; берутся только строки с `attack=none` и без zero-width атак.
- **OpenAssistant OASST1** (Apache-2.0): human prompter messages и assistant replies; короткие чаты/комментарии. Используются только чистые строки без PII/toxicity-флагов.
- **VK** — только публичные паттерны из статьи выше; приватные комментарии не собираются.

Новые AI-обороты, добавленные после разбора: `here are a few`, `here are some`, `here's a breakdown`, `let's break down`, `key takeaways`, `bottom line`, `pros and cons`, `one approach is`, `another option is`, `i'd recommend`, `feel free to`, `in this article`, `below is`, `as requested`, `to summarize`, `in short`, `the main difference between`, `several possible causes`.

## Приватность

- Не сохраняются имена, профили, ссылки на конкретных людей.
- В репозиторий не коммитятся полные тексты из датасетов: они лежат в `tools/data/` (gitignored).
- В коде и тестах — только слова, фразы и синтетические примеры.
