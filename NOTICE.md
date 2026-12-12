# Third-party data and notices

The runtime extension does not download or bundle the training corpora. The
model in `src/shared/model.js` was trained offline from the datasets below.
If you redistribute the model or a derivative, keep this notice and comply
with the dataset licenses.

## HC3 — Human ChatGPT Comparison Corpus

- Authors: Hello-SimpleAI
- URL: https://huggingface.co/datasets/Hello-SimpleAI/HC3
- License: CC-BY-SA-4.0
- Used for: English human vs ChatGPT answers (Reddit/ELI5, open QA, wiki, medicine, finance).
- Paper: Guo et al., "How Close is ChatGPT to Human Experts? Comparison Corpus, Evaluation, and Detection", 2023. arXiv:2301.07597.

## CoAT — Corpus of Artificial Texts

- Authors: RussianNLP
- URL: https://huggingface.co/datasets/RussianNLP/coat
- License: Apache-2.0
- Used for: Russian human-written and machine-generated texts.
- Related: RuATD Shared Task 2022, https://github.com/dialogue-evaluation/RuATD.

## MAGE — Machine-generated Text Detection in the Wild

- Authors: MAGE team (yaful)
- URL: https://huggingface.co/datasets/yaful/MAGE
- License: Apache-2.0
- Used for: diverse English human/machine texts. The `train` split was added to
  training; the `test` split was held out for evaluation.
- Paper: Li et al., "MAGE: Machine-generated Text Detection in the Wild", 2023. arXiv:2305.13242.

## RAID — Robust AI Detection benchmark

- URL: https://huggingface.co/datasets/liamdugan/raid
- License: MIT
- Used for: a small long-form human/AI sample (books, news, abstracts, poetry),
  with `attack=none`; internal 70/15/15 train/validation/test split.
- Paper: Dugan et al., "RAID: A Shared Benchmark for Robust Evaluation of Machine-Generated Text Detectors", ACL 2024.

## OpenAssistant OASST1

- URL: https://huggingface.co/datasets/OpenAssistant/oasst1
- License: Apache-2.0
- Used for: filtered human-prompter / assistant-reply samples (English/Russian),
  short chat messages; internal 70/15/15 split.

## Test fixture

`tests/fixtures/web-holdout.json` contains a small curated subset from MAGE
test (Apache-2.0) and RAID (MIT). It is a fixed regression fixture, not a
training corpus. See `tests/fixtures/README.md` for source details.

## Model

`src/shared/model.js` is a derivative work produced by `tools/train_model.py`
from the datasets above. It is a small logistic-regression ensemble, not a
pretrained language model. Dataset licenses apply to the training data; the
code is MIT-licensed.

## Fonts and images

No external fonts, photos or icons are bundled. The UI uses system fonts and
inline SVG; demo images are generated SVG placeholders.
