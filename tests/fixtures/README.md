# Web-holdout fixture

`web-holdout.json` is a small **fixed regression fixture** for `tests/web-holdout.test.html` and CI. It is not a production benchmark and not a random holdout.

- **Short/medium:** 7 human + 4 AI from the **MAGE test split** (Apache-2.0), Reddit ChangeMyView subset. https://huggingface.co/datasets/yaful/MAGE
- **Long AI:** 6 from the **RAID** long-form sample (MIT), `attack=none`, books/news/abstracts/poetry. https://huggingface.co/datasets/liamdugan/raid
- **Long human:** 7 from MAGE/CMV and RAID long-form.
- Total: 14 human + 10 AI, mixed short/long.
- Sensitive/political/medical examples were filtered out manually; URLs, usernames and profiles are not included.

The fixture is intentionally curated: it guards against regressions on the kind of texts we have already inspected. It should not be used to claim general-world accuracy. See `docs/WEB_HOLDOUT.md` for the larger development checks.
