use spellbook::Dictionary;

#[derive(Default)]
pub struct Lexicon(Vec<Dictionary>);

impl Lexicon {
    pub fn add(&mut self, aff: &str, dic: &str) -> Result<(), String> {
        self.0
            .push(Dictionary::new(aff, dic).map_err(|e| e.to_string())?);
        Ok(())
    }

    pub fn known(&self, word: &str) -> bool {
        self.0.iter().any(|d| d.check(word))
    }

    pub fn correct(&self, word: &str) -> Option<String> {
        if !eligible_word(word) || self.known(word) {
            return None;
        }
        let n = word.chars().count();
        let first = word.chars().next()?;
        if let Some(mapped) = layout(word).filter(|s| self.known(s)) {
            return Some(mapped);
        }
        // Prefer adjacent transpositions and repeated letters over other edits.
        let mut best = None;
        let mut candidate = String::with_capacity(word.len() + 2);
        let mut chars = word.char_indices().peekable();
        while let Some((start, letter)) = chars.next() {
            if let Some((next_start, next_letter)) = chars.peek().copied() {
                candidate.clear();
                candidate.push_str(&word[..start]);
                if letter == next_letter {
                    candidate.push_str(&word[next_start..]);
                } else {
                    candidate.push(next_letter);
                    candidate.push(letter);
                    candidate.push_str(&word[next_start + next_letter.len_utf8()..]);
                }
                self.consider(&candidate, &mut best)?;
            }
            candidate.clear();
            candidate.push_str(&word[..start]);
            candidate.push(letter);
            candidate.push_str(&word[start..]);
            self.consider(&candidate, &mut best)?;
        }
        if best.is_some() || !(5..=14).contains(&n) || first.is_uppercase() {
            return best;
        }

        // Bound the wider search to short lowercase words with a unique one-letter repair.
        let alphabet = if matches!(first, 'а'..='я' | 'ё') {
            "абвгдеёжзийклмнопрстуфхцчшщъыьэюя"
        } else {
            "abcdefghijklmnopqrstuvwxyzàáâäçèéêëìíîïñòóôöùúûüßœ"
        };
        for (start, letter) in word.char_indices() {
            let end = start + letter.len_utf8();
            candidate.clear();
            candidate.push_str(&word[..start]);
            candidate.push_str(&word[end..]);
            self.consider(&candidate, &mut best)?;
            for c in alphabet.chars() {
                candidate.truncate(start);
                candidate.push(c);
                let prefix = candidate.len();
                candidate.push_str(&word[start..]);
                self.consider(&candidate, &mut best)?;
                candidate.truncate(prefix);
                candidate.push_str(&word[end..]);
                self.consider(&candidate, &mut best)?;
            }
        }
        for c in alphabet.chars() {
            candidate.clear();
            candidate.push_str(word);
            candidate.push(c);
            self.consider(&candidate, &mut best)?;
        }
        best
    }

    /// Second pass after correct abstains. Never use these results for automatic edits.
    pub fn suggest(&self, word: &str) -> Option<String> {
        if !eligible_word(word) || !(6..=12).contains(&word.chars().count()) || self.known(word) {
            return None;
        }
        let mut letters: Vec<_> = word.chars().collect();
        let mut best = None;
        let mut check =
            |chars: &[char]| self.consider(&chars.iter().collect::<String>(), &mut best);
        for i in 0..letters.len() - 1 {
            if letters[i] == letters[i + 1] {
                continue;
            }
            letters.swap(i, i + 1);
            for j in i + 2..letters.len() - 1 {
                if letters[j] == letters[j + 1] {
                    continue;
                }
                letters.swap(j, j + 1);
                check(&letters)?;
                letters.swap(j, j + 1);
            }
            for j in 0..letters.len() {
                if j == i || j == i + 1 {
                    continue;
                }
                let original = letters[j];
                for row in [
                    "qwertyuiop",
                    "asdfghjkl",
                    "zxcvbnm",
                    "йцукенгшщзхъ",
                    "фывапролджэ",
                    "ячсмитьбю",
                ] {
                    if let Some((left, right)) = row.split_once(original) {
                        for c in [left.chars().next_back(), right.chars().next()]
                            .into_iter()
                            .flatten()
                        {
                            letters[j] = c;
                            check(&letters)?;
                        }
                        letters[j] = original;
                        break;
                    }
                }
            }
            letters.swap(i, i + 1);
        }
        best
    }

    fn consider(&self, candidate: &str, best: &mut Option<String>) -> Option<()> {
        if self.known(candidate) {
            if best.as_deref().is_some_and(|s| s != candidate) {
                return None;
            }
            *best = Some(candidate.to_owned());
        }
        Some(())
    }
}

fn layout(word: &str) -> Option<String> {
    const EN: &str = "qwertyuiopasdfghjklzxcvbnm";
    const RU: &str = "йцукенгшщзфывапролдячсмить";
    let (from, to) = if word.is_ascii() { (EN, RU) } else { (RU, EN) };
    word.chars()
        .map(|c| {
            let key = c.to_lowercase().next()?;
            let mapped = to.chars().nth(from.chars().position(|v| v == key)?)?;
            if c.is_uppercase() {
                mapped.to_uppercase().next()
            } else {
                Some(mapped)
            }
        })
        .collect()
}

#[test]
fn layout_preserves_initial_case_and_rejects_unpaired_keys() {
    assert_eq!(layout("Ghbdtn").as_deref(), Some("Привет"));
    assert_eq!(layout("Руддщ").as_deref(), Some("Hello"));
    assert_eq!(layout("ё"), None);
    assert_eq!(layout("aб"), None);
}

pub fn eligible_word(word: &str) -> bool {
    let letters: Vec<_> = word.chars().collect();
    let n = letters.len();
    (4..=32).contains(&n)
        && letters.iter().all(|c| c.is_alphabetic())
        && letters[1..].iter().all(|c| c.is_lowercase())
        && (letters
            .iter()
            .all(|c| matches!(c, 'а'..='я'|'А'..='Я'|'ё'|'Ё'))
            || letters
                .iter()
                .all(|c| matches!(c, 'A'..='Z'|'a'..='z'|'À'..='ÿ'|'Œ'|'œ')))
}

#[test]
fn frequency_alone_never_promotes_a_word() {
    assert_eq!(confidence(0, 0), 0.0);
    assert_eq!(confidence(u32::MAX, 0), 0.4);
    assert!(!promote(u32::MAX, 1));
    assert!(promote(2, 2));
    assert_eq!(confidence(u32::MAX, u32::MAX), 1.0);
}

pub fn confidence(seen: u32, reversals: u32) -> f64 {
    f64::from(seen.min(4) + 3 * reversals.min(2).min(seen)) / 10.0
}

pub fn promote(seen: u32, reversals: u32) -> bool {
    confidence(seen, reversals) >= 0.8
}

/// The guide demonstrates completion without invoking a provider.
pub fn demo_suggestion(lexicon: &Lexicon, input: &str) -> Option<String> {
    let word = input.trim_end();
    if word.eq_ignore_ascii_case("hello") {
        return Some(format!("{word} world"));
    }
    lexicon.correct(word)
}

#[test]
fn reuses_candidate_buffer_without_changing_edit_results() {
    let mut lexicon = Lexicon::default();
    lexicon
        .add("SET UTF-8\n", "4\nhello\nworld\nkitty\nпривет\n")
        .unwrap();

    assert_eq!(lexicon.correct("hlelo").as_deref(), Some("hello"));
    assert_eq!(lexicon.correct("helo").as_deref(), Some("hello"));
    assert_eq!(lexicon.correct("helloo").as_deref(), Some("hello"));
    assert_eq!(lexicon.correct("hallo").as_deref(), Some("hello"));
    assert_eq!(lexicon.correct("kity").as_deref(), Some("kitty"));
    assert_eq!(lexicon.correct("првиет").as_deref(), Some("привет"));
}

#[test]
fn returns_none_for_ambiguous_adjacent_repairs() {
    let mut lexicon = Lexicon::default();
    lexicon.add("SET UTF-8\n", "2\nlhelo\nhello\n").unwrap();

    assert_eq!(lexicon.correct("hlelo"), None);
}

#[test]
fn repeated_letter_deletion_does_not_accept_a_two_letter_drop() {
    let mut lexicon = Lexicon::default();
    lexicon.add("SET UTF-8\n", "2\nhello\nhelo\n").unwrap();

    assert_eq!(lexicon.correct("helllo").as_deref(), Some("hello"));
}

#[test]
fn demo_completes_only_the_example() {
    let lexicon = Lexicon::default();
    assert_eq!(
        demo_suggestion(&lexicon, "Hello ").as_deref(),
        Some("Hello world")
    );
    assert_eq!(demo_suggestion(&lexicon, "Hello there"), None);
}

#[test]
fn second_pass_is_bounded_and_abstains_on_ties() {
    let mut lex = Lexicon::default();
    lex.add("SET UTF-8\n", "3\ncomputer\narbeiten\nabrieten\n")
        .unwrap();
    for word in ["cmopuetr", "conpuetr"] {
        assert_eq!(lex.correct(word), None);
        assert_eq!(lex.suggest(word).as_deref(), Some("computer"));
    }
    for word in [
        "abreietn",
        "computer",
        "abcde",
        "abcdefghijklm",
        "cmopuetr!",
    ] {
        assert_eq!(lex.suggest(word), None);
    }
}
