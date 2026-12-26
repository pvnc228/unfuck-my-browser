# Notice for P20 real-context typing fixtures

This file covers only the data files in `tests/fixtures/typing-context-real/`,
which are included in the source archive. It is not part of the extension ZIP
and does not modify the repository's root `NOTICE.txt`. The word pairs and
split labels come from `tests/fixtures/typing/` (their pinned sources, changes
and exclusions are in `../typing/PROVENANCE.md` and `../typing/NOTICE.md`,
reproduced below). The context fragments are derived from Tatoeba sentences
under CC BY 2.0 FR or CC0 1.0 as stated in `PROVENANCE.md` and
`ATTRIBUTION.md`. The project code remains GPL-3.0-or-later; the fixture data
are separately licensed as stated below. These notices are attribution
information, not legal advice and not a claim that they resolve every licence
question.

## Tatoeba sentence-derived contexts — CC BY 2.0 FR / CC0 1.0

Context fragments were derived from Tatoeba weekly sentence exports pinned on
26 December 2026 (Saturday 06:30 UTC export; detailed export Last-Modified
2026-12-26 06:36:55 UTC). Tatoeba Terms of Use: https://tatoeba.org/en/terms_of_use
(checked 26 December 2026; default textual sentence licence CC BY 2.0 FR with
author attribution; CC0 where the sentence is in the CC0 export). Downloads:
https://tatoeba.org/en/downloads ; CC BY 2.0 FR:
https://creativecommons.org/licenses/by/2.0/fr/ ; CC0 1.0:
https://creativecommons.org/publicdomain/zero/1.0/ . Author attribution for
used CC BY 2.0 FR sentences is in `ATTRIBUTION.md`; used CC0 sentence IDs are
recorded there too. Changes: sentences were filtered for privacy/content,
only up to five preceding lowercased context tokens before the matched target
were retained, and the full sentence, translation, usernames (in JSONL),
dates and other metadata were not redistributed. No audio is used.

## Wikimedia Foundation (Wikipedia) — CC BY-SA 4.0

Attribution: Wikipedia contributors. The eight source pages were accessed as
pinned raw revisions on 26 December 2026:

- English Wikipedia, "Wikipedia:Lists of common misspellings/For machines",
  oldid 1199637275:
  https://en.wikipedia.org/w/index.php?title=Wikipedia:Lists_of_common_misspellings/For_machines&oldid=1199637275
- Spanish Wikipedia, "Wikipedia:Lista de errores ortográficos comunes/Máquinas",
  oldid 159102205:
  https://es.wikipedia.org/w/index.php?title=Wikipedia:Lista_de_errores_ortogr%C3%A1ficos_comunes/M%C3%A1quinas&oldid=159102205
- German Wikipedia, "Wikipedia:Helferlein/Rechtschreibprüfung/Wortliste",
  oldid 271038106:
  https://de.wikipedia.org/w/index.php?title=Wikipedia:Helferlein/Rechtschreibpr%C3%BCfung/Wortliste&oldid=271038106
- French Wikipedia, "Wikipédia:Liste de fautes d'orthographe courantes",
  oldid 229968367:
  https://fr.wikipedia.org/w/index.php?title=Wikip%C3%A9dia:Liste_de_fautes_d%27orthographe_courantes&oldid=229968367
- French Wikipedia, "Wikipédia:Fautes d'orthographe courantes",
  oldid 236141030:
  https://fr.wikipedia.org/w/index.php?title=Wikip%C3%A9dia:Fautes_d%27orthographe_courantes&oldid=236141030
- French Wikipedia, "Wikipédia:AutoWikiBrowser/Typos", oldid 241384421:
  https://fr.wikipedia.org/w/index.php?title=Wikip%C3%A9dia:AutoWikiBrowser/Typos&oldid=241384421
- Italian Wikipedia, "Wikipedia:AutoWikiBrowser/Typos", oldid 151062571:
  https://it.wikipedia.org/w/index.php?title=Wikipedia:AutoWikiBrowser/Typos&oldid=151062571
- Russian Wikipedia, "Википедия:AutoWikiBrowser/Typos/тесты",
  oldid 156483331:
  https://ru.wikipedia.org/w/index.php?title=%D0%92%D0%B8%D0%BA%D0%B8%D0%BF%D0%B5%D0%B4%D0%B8%D1%8F:AutoWikiBrowser/Typos/%D1%82%D0%B5%D1%81%D1%82%D1%8B&oldid=156483331

License: Creative Commons Attribution-ShareAlike 4.0 International,
https://creativecommons.org/licenses/by-sa/4.0/ ; Wikipedia copyright policy:
https://en.wikipedia.org/wiki/Wikipedia:Copyrights . Changes: the raw
wikitext was parsed into single-word correction pairs, filtered to
dictionary-known corrections, deduplicated, aggregated and hash-split as
described in `PROVENANCE.md`; regex rules, prose, multi-word rows and markup
are not included. The derived Wikipedia pairs in the fixtures are distributed
under CC BY-SA 4.0.

## Educational Testing Service, TOEFL-Spell — CC BY-SA 4.0 Unported

Attribution: Educational Testing Service, TOEFL-Spell (annotations; the
repository README cites Flor, Fried & Rozovskaya, 2019). Source repository:
https://github.com/EducationalTestingService/TOEFL-Spell at commit
`252ee893b75dbf6186facf9ffda5fc4bc5dc9eca`; file `Annotations.tsv`,
https://raw.githubusercontent.com/EducationalTestingService/TOEFL-Spell/252ee893b75dbf6186facf9ffda5fc4bc5dc9eca/Annotations.tsv .

License: Creative Commons Attribution-ShareAlike 4.0 Unported,
https://creativecommons.org/licenses/by-sa/4.0/ ; the repository's
`LICENSE.md` at the pinned commit states "This work is licensed under the
Creative Commons Attribution-ShareAlike 4.0 Unported License":
https://github.com/EducationalTestingService/TOEFL-Spell/blob/252ee893b75dbf6186facf9ffda5fc4bc5dc9eca/LICENSE.md .

Changes: only single-word ASCII alphabetic `Misspelling`/`Correction` pairs of
4–32 letters were read from `Annotations.tsv`; corrections were filtered to
the enabled dictionary, duplicates were merged, and pairs were hash-split.
Filenames, offsets, metadata and essay text are not included; no LDC essays
are redistributed. The derived TOEFL-Spell pairs remain CC BY-SA 4.0.

## Eurac Research, MERLIN Corpus v1.2 (text) — CC BY-SA 4.0

Attribution: Eurac Research, MERLIN Corpus v1.2 (text), 2018-08; authors listed
in the archive README include Katrin Wisniewski, Andrea Abel, Kateřina
Vodičková, Sybille Plassmann, Detmar Meurers, Claudia Woldt, Karin Schöne,
Verena Blaschitz, Verena Lyding, Lionel Nicolas, Chiara Vettori, Pavel Pečený,
Jirka Hana, Veronika Čurdová, Barbora Štindlová, Gudrun Klein, Louise Lauppe,
Adriane Boyd, Serhiy Bykh and Julia Krivanek. Download page:
https://www.merlin-platform.eu/C_data.php ; archive:
https://clarin.eurac.edu/repository/xmlui/bitstream/handle/20.500.12124/59/merlin-text-v1.2.zip .

License: Creative Commons Attribution-ShareAlike 4.0 International,
https://creativecommons.org/licenses/by-sa/4.0/ ; the archive contains a
`LICENSE` file with CC BY-SA 4.0. Changes: Italian learner texts and Target
hypothesis 1 were aligned into derived word-level pairs, filtered to
dictionary-known 4–32-letter corrections, deduplicated and hash-split. No
learner texts, metadata, author IDs, task titles or target hypotheses are
redistributed. The derived MERLIN pairs remain CC BY-SA 4.0.

## ai-forever, Russian Spellcheck Benchmark — MIT

Attribution: ai-forever, Russian Spellcheck Benchmark,
https://huggingface.co/datasets/ai-forever/spellcheck_benchmark at commit
`3395aa540689e4393c3e18d063e73a5b99d7f047`. Dataset curators/citation authors
listed in the pinned dataset card: Nikita Martynov, Mark Baushenko, Alexander
Abramov, Alena Fenogenova, Anastasia Kozlova and Katerina Kolomeytseva.

License evidence: no `LICENSE` file exists in the pinned dataset tree at
commit `3395aa540689e4393c3e18d063e73a5b99d7f047` (verified 26 December 2026).
The pinned dataset card declares `license: mit` and states under "Licensing
Information": "All our datasets are published by MIT License." Pinned card:
https://huggingface.co/datasets/ai-forever/spellcheck_benchmark/blob/3395aa540689e4393c3e18d063e73a5b99d7f047/README.md ; MIT license reference:
https://opensource.org/license/mit . The pinned card does not state an
explicit copyright line; the copyright attribution is represented as
ai-forever (the dataset owner and curators named above).

MIT License

Copyright (c) ai-forever

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Changes: sentence pairs were diffed into single-token 1:1 Cyrillic replacement
pairs, filtered to dictionary-known corrections, deduplicated, aggregated and
split by source and hash. Sentences, domains and metadata are not
redistributed; no source sentences are present in the fixtures.

## Authored fictional controls

The `source: "authored-fictional-p20.1"` rows and their short invented
contexts are original test data for this project; they are not derived from
any third-party corpus and contain no personal data.

## Tatoeba-derived real contexts

The `context` fragments in `tests/fixtures/typing-context-real/` are derived
from the Tatoeba sentences attributed above; see `PROVENANCE.md` for the
filters, selection hashes, counts and licences. No full sentences, translations,
usernames, dates, URLs or emails are stored in the JSONL fixtures.
