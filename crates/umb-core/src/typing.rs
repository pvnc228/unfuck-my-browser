use spellbook::Dictionary;

#[derive(Default)]
pub struct Lexicon {
    dictionaries: Vec<Dictionary>,
    roots: [Vec<Root>; 17],
    text: String,
}

struct Root {
    parity: u64,
    offset: u32,
    bytes: u8,
}

// Every edit toggles at most two parity bits. Collisions only admit extra checks.
fn parity(word: &str) -> u64 {
    word.chars()
        .fold(0, |mask, c| mask ^ (1 << (c as u32 % 64)))
}

fn accents(c: char) -> &'static str {
    match c {
        'a' => "àáâä",
        'e' => "èéêë",
        'i' => "ìíîï",
        'o' => "òóôö",
        'u' => "ùúûü",
        'c' => "ç",
        'n' => "ñ",
        'е' => "ё",
        'и' => "й",
        'A' => "ÀÁÂÄ",
        'E' => "ÈÉÊË",
        'I' => "ÌÍÎÏ",
        'O' => "ÒÓÔÖ",
        'U' => "ÙÚÛÜ",
        'C' => "Ç",
        'N' => "Ñ",
        'Е' => "Ё",
        'И' => "Й",
        _ => "",
    }
}

fn neighbors(a: char, b: char) -> bool {
    for rows in [
        ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
        ["qwertzuiopü", "asdfghjklöä", "yxcvbnm"],
        ["azertyuiop", "qsdfghjklm", "wxcvbn"],
        ["йцукенгшщзхъ", "фывапролджэ", "ячсмитьбю"],
        ["йцукенгшщзхъ", "фывапролджэ", "ячсмитьбюё"],
    ] {
        let position = |letter| {
            rows.iter().enumerate().find_map(|(y, row)| {
                row.chars()
                    .position(|c| c == letter)
                    .map(|x| (4 * x + [0, 1, 3][y], y))
            })
        };
        if let (Some((x, y)), Some((u, v))) = (position(a), position(b))
            && y.abs_diff(v) <= 1
            && x.abs_diff(u) <= 4
        {
            return true;
        }
    }
    false
}

// A cheaper substitution or swap still costs one of the two allowed edits.
fn cost(mut a: &[char], mut b: &[char], edits: usize) -> u8 {
    while !a.is_empty() && a.first() == b.first() {
        a = &a[1..];
        b = &b[1..];
    }
    if a.len().abs_diff(b.len()) > edits {
        return 100;
    }
    if a.is_empty() || b.is_empty() {
        return (a.len() + b.len()) as u8 * 2;
    }
    if edits == 0 {
        return 100;
    }
    let next = edits - 1;
    let mut result = 2 + cost(&a[1..], b, next).min(cost(a, &b[1..], next));
    let sub = cost(&a[1..], &b[1..], next);
    if sub < 100 {
        result = result.min(sub + if neighbors(a[0], b[0]) { 1 } else { 2 });
    }
    if a.get(1) == Some(&b[0]) && b.get(1) == Some(&a[0]) {
        result = result.min(1 + cost(&a[2..], &b[2..], next));
    }
    result
}

impl Lexicon {
    pub fn add(&mut self, aff: &str, dic: &str) -> Result<(), String> {
        self.dictionaries
            .push(Dictionary::new(aff, dic).map_err(|e| e.to_string())?);
        for line in dic.lines().skip(1) {
            let word = line.split(['/', ' ', '\t']).next().unwrap_or_default();
            let n = word.chars().count();
            if !(4..=16).contains(&n) || !word.chars().all(char::is_alphabetic) {
                continue;
            }
            self.roots[n].push(Root {
                parity: parity(word),
                offset: self.text.len() as u32,
                bytes: word.len() as u8,
            });
            self.text.push_str(word);
        }
        Ok(())
    }

    pub fn known(&self, word: &str) -> bool {
        self.dictionaries.iter().any(|d| d.check(word))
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

    /// One missing accent on any known form, or two on an indexed root.
    pub fn accent(&self, word: &str) -> Option<String> {
        if !eligible_word(word) {
            return None;
        }
        let mut best = None;
        let mut candidate = String::with_capacity(word.len() + 2);
        for (start, c) in word.char_indices() {
            for v in accents(c).chars() {
                candidate.clear();
                candidate.push_str(&word[..start]);
                candidate.push(v);
                candidate.push_str(&word[start + c.len_utf8()..]);
                self.consider(&candidate, &mut best)?;
            }
        }
        if let Some(roots) = self.roots.get(word.chars().count()) {
            let mask = parity(word);
            for root in roots {
                if (mask ^ root.parity).count_ones() > 4 {
                    continue;
                }
                let other = self.root_word(root);
                let mut changes = 0;
                if word.chars().zip(other.chars()).all(|(a, b)| {
                    if a == b {
                        return true;
                    }
                    changes += 1;
                    changes <= 2 && accents(a).contains(b)
                }) && changes == 2
                {
                    self.consider(other, &mut best)?;
                }
            }
        }
        best
    }

    fn root_word(&self, root: &Root) -> &str {
        let start = root.offset as usize;
        &self.text[start..start + root.bytes as usize]
    }

    /// Frequency is only a shortlist. Recheck against the enabled dictionaries.
    pub fn common(&self, word: &str) -> Option<String> {
        self.common_match(word, None)
    }

    pub fn competing(&self, word: &str, primary: &str) -> bool {
        self.common_match(word, Some(primary)).is_some()
    }

    fn common_match(&self, word: &str, exclude: Option<&str>) -> Option<String> {
        if !eligible_word(word) || word.starts_with(char::is_uppercase) {
            return None;
        }
        let input: Vec<_> = word.chars().collect();
        if !(5..=14).contains(&input.len()) {
            return None;
        }
        let mut best = None;
        let mut buffer = Vec::with_capacity(16);
        let mask = parity(word);
        for candidate in include_str!("../common.txt")
            .lines()
            .skip_while(|line| !line.is_empty())
            .skip(1)
        {
            if (mask ^ parity(candidate)).count_ones() > 4 {
                continue;
            }
            buffer.clear();
            buffer.extend(candidate.chars());
            if Some(candidate) != exclude && cost(&input, &buffer, 2) <= 4 {
                self.consider(candidate, &mut best)?;
                if exclude.is_some() && best.is_some() {
                    return best;
                }
            }
        }
        best
    }

    /// Require a unique best dictionary root. Never auto-apply a second pass.
    pub fn suggest(&self, word: &str) -> Option<String> {
        if !eligible_word(word) || self.known(word) {
            return None;
        }
        // Keep affixed forms in the original high-confidence search, including ties.
        if (6..=12).contains(&word.chars().count()) {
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
            if best.is_some() {
                return best;
            }
        }
        self.best_root(word, false)
    }

    /// Keyboard weights must not silently resolve ambiguity for an automatic edit.
    pub fn unique_root(&self, word: &str) -> Option<String> {
        self.best_root(word, true)
    }

    fn best_root(&self, word: &str, unique_only: bool) -> Option<String> {
        let chars: Vec<_> = word.chars().collect();
        let n = chars.len();
        if !(7..=14).contains(&n) || chars[0].is_uppercase() {
            return None;
        }
        let mask = parity(word);
        let mut best = None;
        let mut tied = false;
        let mut score = 4;
        let mut buffer = Vec::with_capacity(16);
        for roots in &self.roots[n - 2..=n + 2] {
            for root in roots {
                if (mask ^ root.parity).count_ones() > 4 {
                    continue;
                }
                let candidate = self.root_word(root);
                if candidate.starts_with(char::is_uppercase) {
                    continue;
                }
                buffer.clear();
                buffer.extend(candidate.chars());
                let rank = cost(&chars, &buffer, 2);
                if rank > score || !eligible_word(candidate) || !self.known(candidate) {
                    continue;
                }
                if unique_only {
                    if best.is_some_and(|s| s != candidate) {
                        return None;
                    }
                    best = Some(candidate);
                    continue;
                }
                if rank == score && best.is_some() {
                    tied |= best != Some(candidate);
                } else {
                    score = rank;
                    best = Some(candidate);
                    tied = false;
                }
            }
        }
        if tied { None } else { best.map(str::to_owned) }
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

#[test]
fn accents_are_local_to_enabled_dictionaries_and_ambiguous_forms_abstain() {
    let mut lex = Lexicon::default();
    lex.add("SET UTF-8\n", "3\ncafé\ndéjà\nrésumé\n").unwrap();
    assert_eq!(lex.accent("cafe").as_deref(), Some("café"));
    assert_eq!(lex.accent("deja").as_deref(), Some("déjà"));
    assert_eq!(lex.accent("resume").as_deref(), Some("résumé"));
    assert_eq!(lex.common("bautifl"), None);
    lex.add("SET UTF-8\n", "2\nrésume\nbeautiful\n").unwrap();
    assert_eq!(lex.accent("resume"), None);
    assert_eq!(lex.common("bautifl").as_deref(), Some("beautiful"));
}

#[test]
fn row_stagger_and_two_edit_limit() {
    for (a, b) in [
        ('q', 'a'),
        ('z', 's'),
        ('z', 'u'),
        ('a', 'z'),
        ('ё', 'ю'),
        ('й', 'ф'),
    ] {
        assert!(neighbors(a, b));
        assert!(neighbors(b, a));
    }
    assert!(!neighbors('a', 'p'));
    assert!(!neighbors('a', 'ф'));
    let distance = |a: &str, b: &str| {
        cost(
            &a.chars().collect::<Vec<_>>(),
            &b.chars().collect::<Vec<_>>(),
            2,
        )
    };
    assert_eq!(distance("abcdefg", "bacdefh"), 2);
    assert_eq!(distance("abcdefg", "acdef"), 4);
    assert!(distance("abcdefg", "axyzefg") > 4);
}
