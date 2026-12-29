use spellbook::Dictionary;
use std::{collections::HashSet, sync::OnceLock};
use unicode_normalization::UnicodeNormalization;

const LATIN_ALPHABET: &str = "abcdefghijklmnopqrstuvwxyzàáâäçèéêëìíîïñòóôöùúûüßœ";
const CYRILLIC_ALPHABET: &str = "абвгдеёжзийклмнопрстуфхцчшщъыьэюя";

fn common_words() -> &'static [&'static str] {
    static WORDS: OnceLock<Vec<&'static str>> = OnceLock::new();
    WORDS.get_or_init(|| {
        include_str!("../common.txt")
            .lines()
            .skip(8)
            .filter(|line| !line.is_empty())
            .collect()
    })
}

#[derive(Default)]
pub struct Lexicon {
    dictionaries: Vec<Dictionary>,
    scripts: Vec<u8>,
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
        let mut scripts = 0u8;
        for line in dic.lines().skip(1) {
            let word = line.split(['/', ' ', '\t']).next().unwrap_or_default();
            for letter in word.chars().filter(|c| c.is_alphabetic()) {
                if matches!(letter, 'а'..='я'|'А'..='Я'|'ё'|'Ё') {
                    scripts |= 2;
                } else {
                    scripts |= 1;
                }
            }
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
        self.scripts.push(scripts);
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
        for &candidate in common_words() {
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

    fn known_candidate(&self, word: &str) -> bool {
        let mut cyrillic = false;
        let mut other = false;
        for letter in word.chars().filter(|c| c.is_alphabetic()) {
            if matches!(letter, 'а'..='я'|'А'..='Я'|'ё'|'Ё') {
                cyrillic = true;
            } else {
                other = true;
            }
        }
        if cyrillic && !other {
            self.dictionaries
                .iter()
                .zip(&self.scripts)
                .any(|(dictionary, script)| script & 2 != 0 && dictionary.check(word))
        } else if other && !cyrillic {
            self.dictionaries
                .iter()
                .zip(&self.scripts)
                .any(|(dictionary, script)| script & 1 != 0 && dictionary.check(word))
        } else {
            self.known(word)
        }
    }

    fn candidate_word(&self, candidate: &str) -> bool {
        let mut count = 0;
        for c in candidate.chars() {
            if !c.is_alphabetic() {
                return false;
            }
            count += 1;
            if count > 32 {
                return false;
            }
        }
        (4..=32).contains(&count) && self.known_candidate(candidate)
    }

    /// Ordered manual-only candidate list for an unknown input; baseline top stays first.
    pub fn candidates(&self, word: &str, baseline: &str) -> Vec<String> {
        if word.is_empty() || !eligible_word(word) || self.known(word) {
            return Vec::new();
        }
        let lower: String = word.to_lowercase();
        let chars: Vec<char> = lower.chars().collect();
        let alphabet = if matches!(word.chars().next(), Some('а'..='я' | 'А'..='Я' | 'ё' | 'Ё'))
        {
            CYRILLIC_ALPHABET
        } else {
            LATIN_ALPHABET
        };
        let letters: Vec<char> = alphabet.chars().collect();
        let mut pool: HashSet<String> = HashSet::new();
        let mut add = |candidate: &str| {
            if candidate != word && self.candidate_word(candidate) {
                pool.insert(candidate.to_owned());
            }
        };
        let layout_result = layout(word).filter(|mapped| self.known(mapped));
        if let Some(mapped) = &layout_result {
            add(mapped);
        } else if word.chars().next().is_some_and(char::is_uppercase) {
            // Mirrors the cheap initial pass of `correct`; uppercase words skip its wider search.
            let mut best: Option<String> = None;
            let mut conflict = false;
            let mut candidate = String::with_capacity(word.len() + 2);
            let mut letters = word.char_indices().peekable();
            while let Some((start, letter)) = letters.next() {
                if let Some((next_start, next_letter)) = letters.peek().copied() {
                    candidate.clear();
                    candidate.push_str(&word[..start]);
                    if letter == next_letter {
                        candidate.push_str(&word[next_start..]);
                    } else {
                        candidate.push(next_letter);
                        candidate.push(letter);
                        candidate.push_str(&word[next_start + next_letter.len_utf8()..]);
                    }
                    if self.known(&candidate) {
                        if best.as_deref().is_some_and(|value| value != candidate) {
                            conflict = true;
                            break;
                        }
                        best = Some(candidate.clone());
                    }
                }
                candidate.clear();
                candidate.push_str(&word[..start]);
                candidate.push(letter);
                candidate.push_str(&word[start..]);
                if self.known(&candidate) {
                    if best.as_deref().is_some_and(|value| value != candidate) {
                        conflict = true;
                        break;
                    }
                    best = Some(candidate.clone());
                }
            }
            if !conflict && let Some(value) = &best {
                add(value);
            }
        }
        for candidate in [
            self.accent(word),
            self.common(word),
            self.suggest(word),
            self.unique_root(word),
        ]
        .into_iter()
        .flatten()
        {
            add(&candidate);
        }

        let mut edits: HashSet<String> = HashSet::new();
        let n = chars.len();
        let make = |parts: &[&[char]]| {
            let mut value = String::with_capacity(lower.len() + 2);
            for part in parts {
                value.extend(part.iter());
            }
            value
        };
        for i in 0..n {
            edits.insert(make(&[&chars[..i], &chars[i + 1..]]));
            for &letter in &letters {
                if letter != chars[i] {
                    edits.insert(make(&[&chars[..i], &[letter], &chars[i + 1..]]));
                }
            }
            if i + 1 < n && chars[i] != chars[i + 1] {
                let mut swapped = chars.clone();
                swapped.swap(i, i + 1);
                edits.insert(swapped.into_iter().collect());
            }
            for &letter in &letters {
                edits.insert(make(&[&chars[..i], &[letter], &chars[i..]]));
            }
        }
        for &letter in &letters {
            let mut value = lower.clone();
            value.push(letter);
            edits.insert(value);
        }
        let input_first = word.chars().next();
        let lower_first = lower.chars().next();
        for edit in &edits {
            add(edit);
            if input_first != lower_first {
                let mut capitalized = String::with_capacity(edit.len() + 1);
                let mut iter = edit.chars();
                if let Some(first) = iter.next() {
                    capitalized.extend(first.to_uppercase());
                    capitalized.push_str(iter.as_str());
                    add(&capitalized);
                }
            }
        }

        let common = common_words();
        for &candidate in common {
            if candidate.chars().count().abs_diff(n) <= 2 {
                let candidate_chars: Vec<char> = candidate.chars().collect();
                if osa_distance(&chars, &candidate_chars) <= 2 {
                    add(candidate);
                }
            }
        }

        let mut ordered: Vec<(String, usize, bool)> = pool
            .into_iter()
            .map(|candidate| {
                let lower_candidate: String = candidate.to_lowercase();
                let distance = osa_distance(&chars, &lower_candidate.chars().collect::<Vec<_>>());
                let in_common = common.binary_search(&lower_candidate.as_str()).is_ok();
                (candidate, distance, in_common)
            })
            .collect();
        ordered.sort_by(|a, b| {
            a.1.cmp(&b.1)
                .then_with(|| b.2.cmp(&a.2))
                .then_with(|| a.0.cmp(&b.0))
        });

        let mut result = Vec::with_capacity(5);
        if !baseline.is_empty() && baseline != word && self.known(baseline) {
            result.push(baseline.to_owned());
        }
        for (candidate, _, _) in ordered {
            if result.len() >= 5 {
                break;
            }
            if !result.contains(&candidate) {
                result.push(candidate);
            }
        }
        result
    }
}

fn osa_distance(a: &[char], b: &[char]) -> usize {
    let mut prev2 = vec![0usize; b.len() + 1];
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut cur = vec![0usize; b.len() + 1];
    for (i, &ac) in a.iter().enumerate() {
        cur[0] = i + 1;
        for (j, &bc) in b.iter().enumerate() {
            let cost = usize::from(ac != bc);
            let mut value = (prev[j + 1] + 1).min(cur[j] + 1).min(prev[j] + cost);
            if i > 0 && j > 0 && ac == b[j - 1] && a[i - 1] == bc {
                value = value.min(prev2[j - 1] + 1);
            }
            cur[j + 1] = value;
        }
        std::mem::swap(&mut prev2, &mut prev);
        std::mem::swap(&mut prev, &mut cur);
    }
    prev[b.len()]
}

const COUNT_REPS: [u16; 16] = [
    0, 1, 2, 3, 4, 5, 7, 10, 15, 22, 33, 55, 110, 300, 2000, 50000,
];

fn normalized_context(value: &str) -> String {
    value.nfc().collect::<String>().to_lowercase()
}

fn fnv1a_utf16(value: &str) -> u32 {
    let mut hash = 2166136261u32;
    for unit in value.encode_utf16() {
        hash ^= u32::from(unit);
        hash = hash.wrapping_mul(16777619);
    }
    hash
}

fn read_table_bit(bytes: &[u8], pos: &mut usize) -> Result<u8, String> {
    let index = 9 + (*pos >> 3);
    let byte = *bytes.get(index).ok_or_else(|| "table bounds".to_owned())?;
    let bit = (byte >> (7 - (*pos & 7))) & 1;
    *pos += 1;
    Ok(bit)
}

/// Decoded every-token context table (R2, 32-bit FNV-1a pair hashes, 4-bit counts).
pub struct ContextTable {
    hashes: Vec<u32>,
    categories: Vec<u8>,
}

impl ContextTable {
    pub fn decode(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() < 9 || &bytes[..2] != b"R2" {
            return Err("bad table header".into());
        }
        let k = bytes[2];
        let hash_bits = bytes[3];
        let n = u32::from_le_bytes([bytes[4], bytes[5], bytes[6], bytes[7]]) as usize;
        let count_bits = bytes[8];
        if count_bits != 4 || k > 31 || hash_bits != 32 || n == 0 {
            return Err("unsupported table layout".into());
        }
        // Each entry needs at least one terminator/k bits plus four count bits.
        if n > (bytes.len() - 9).saturating_mul(8) / 5 {
            return Err("table length mismatch".into());
        }
        let mut hashes = Vec::with_capacity(n);
        let mut pos = 0usize;
        let mut previous: Option<u32> = None;
        for _ in 0..n {
            let mut quotient = 0u64;
            while read_table_bit(bytes, &mut pos)? == 1 {
                quotient += 1;
                if quotient > 1_000_000 {
                    return Err("table unary overflow".into());
                }
            }
            let mut remainder = 0u64;
            for _ in 0..k {
                remainder = (remainder << 1) | u64::from(read_table_bit(bytes, &mut pos)?);
            }
            let base = previous.map_or(0u64, |value| u64::from(value) + 1);
            let next = base + (quotient << k) + remainder;
            if next > u64::from(u32::MAX) {
                return Err("table hash range".into());
            }
            let hash = next as u32;
            if previous.is_some_and(|value| hash <= value) {
                return Err("table hash order".into());
            }
            hashes.push(hash);
            previous = Some(hash);
        }
        let count_start = 9 + ((pos + 7) >> 3);
        let count_bytes = n.div_ceil(2);
        if count_start + count_bytes != bytes.len() {
            return Err("table length mismatch".into());
        }
        let mut categories = Vec::with_capacity(n);
        for index in 0..n {
            let byte = bytes[count_start + (index >> 1)];
            let category = if index & 1 == 0 { byte >> 4 } else { byte & 15 };
            categories.push(category);
        }
        Ok(Self { hashes, categories })
    }

    fn count(&self, prev: &str, option: &str) -> u16 {
        let key = format!(
            "{}\t{}",
            normalized_context(prev),
            normalized_context(option)
        );
        match self.hashes.binary_search(&fnv1a_utf16(&key)) {
            Ok(index) => COUNT_REPS[usize::from(self.categories[index])],
            Err(_) => 0,
        }
    }

    /// Promote the highest-scoring eligible winner only when it is as close to the
    /// input as the original first choice; veto keeps the complete original order.
    pub fn rerank(&self, word: &str, prev: &str, options: &[String]) -> Vec<String> {
        if options.len() < 2 {
            return options.to_vec();
        }
        let scores: Vec<f64> = options
            .iter()
            .map(|option| {
                let count = f64::from(self.count(prev, option));
                ((count + 0.005) / 0.005).ln()
            })
            .collect();
        let mut best = 0usize;
        for index in 1..scores.len() {
            if scores[index] > scores[best] {
                best = index;
            }
        }
        if !should_promote(&scores, best) {
            return options.to_vec();
        }
        let input: Vec<char> = normalized_context(word).chars().collect();
        let distances: Vec<usize> = options
            .iter()
            .map(|option| {
                osa_distance(
                    &input,
                    &normalized_context(option).chars().collect::<Vec<_>>(),
                )
            })
            .collect();
        if distances[best] != distances[0] {
            return options.to_vec();
        }
        let mut out = Vec::with_capacity(options.len());
        out.push(options[best].clone());
        for (index, option) in options.iter().enumerate() {
            if index != best {
                out.push(option.clone());
            }
        }
        out
    }
}

fn should_promote(scores: &[f64], best: usize) -> bool {
    best > 0 && scores[best] > scores[0] + 4.0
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
fn candidates_cap_order_known_inputs_and_baseline() {
    let mut lex = Lexicon::default();
    lex.add("SET UTF-8\n", "5\nhello\nhelp\nhells\nworld\nhelio\n")
        .unwrap();
    assert!(lex.candidates("", "").is_empty());
    assert!(lex.candidates("xyz", "").is_empty());
    assert!(lex.candidates("hello", "").is_empty());
    assert!(lex.candidates("hello", "help").is_empty());
    let list = lex.candidates("helo", "");
    assert!(list.len() <= 5 && list.contains(&"hello".to_string()));
    let list = lex.candidates("helo", "hello");
    assert_eq!(list[0], "hello");
    let list = lex.candidates("helo", "help");
    assert!(list.len() <= 5);
    assert_eq!(list[0], "help");
    let unique: std::collections::HashSet<&String> = list.iter().collect();
    assert_eq!(unique.len(), list.len());
    assert_ne!(
        lex.candidates("helo", "unknown")
            .first()
            .map(String::as_str),
        Some("unknown")
    );
}

#[test]
fn osa_distance_counts_transpositions_once() {
    let chars = |value: &str| value.chars().collect::<Vec<_>>();
    assert_eq!(osa_distance(&chars("fule"), &chars("aule")), 1);
    assert_eq!(osa_distance(&chars("fule"), &chars("flue")), 1);
    assert_eq!(osa_distance(&chars("comisions"), &chars("comisionas")), 1);
    assert_eq!(osa_distance(&chars("comisions"), &chars("comisionar")), 2);
    assert_eq!(osa_distance(&chars("kitten"), &chars("sitting")), 3);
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

#[cfg(test)]
fn context_table_bytes(entries: &[(u32, u8)], k: u8) -> Vec<u8> {
    let mut sorted = entries.to_vec();
    sorted.sort_by_key(|entry| entry.0);
    let n = sorted.len();
    let mut bits_out = Vec::new();
    let mut bit_pos = 0usize;
    let push_bit = |bits_out: &mut Vec<u8>, bit_pos: &mut usize, bit: u8| {
        if *bit_pos & 7 == 0 {
            bits_out.push(0);
        }
        if bit == 1 {
            let index = bits_out.len() - 1;
            bits_out[index] |= 1 << (7 - (*bit_pos & 7));
        }
        *bit_pos += 1;
    };
    let mut prev = -1i64;
    for (hash, _) in &sorted {
        let delta = i64::from(*hash) - prev - 1;
        let q = delta >> k;
        let r = delta & ((1 << k) - 1);
        for _ in 0..q {
            push_bit(&mut bits_out, &mut bit_pos, 1);
        }
        push_bit(&mut bits_out, &mut bit_pos, 0);
        for bit in (0..k).rev() {
            push_bit(&mut bits_out, &mut bit_pos, ((r >> bit) & 1) as u8);
        }
        prev = i64::from(*hash);
    }
    let mut out = vec![0u8; 9];
    out[0] = b'R';
    out[1] = b'2';
    out[2] = k;
    out[3] = 32;
    out[4..8].copy_from_slice(&(n as u32).to_le_bytes());
    out[8] = 4;
    out.extend_from_slice(&bits_out);
    out.resize(9 + ((bit_pos + 7) >> 3), 0);
    for (index, (_, cat)) in sorted.iter().enumerate() {
        if index & 1 == 0 {
            out.push(cat << 4);
        } else {
            let last = out.len() - 1;
            out[last] |= cat;
        }
    }
    out
}

#[cfg(test)]
fn hash_key(prev: &str, option: &str) -> u32 {
    fnv1a_utf16(&format!("{prev}\t{option}"))
}

#[test]
fn context_table_rejects_invalid_inputs() {
    assert!(ContextTable::decode(&[]).is_err());
    assert!(ContextTable::decode(b"R1").is_err());
    assert!(ContextTable::decode(&context_table_bytes(&[], 28)).is_err());
    let valid = context_table_bytes(&[(100, 11)], 28);
    assert!(ContextTable::decode(&valid).is_ok());
    let mut bad_header = valid.clone();
    bad_header[3] = 28;
    assert!(ContextTable::decode(&bad_header).is_err());
    let mut bad_k = valid.clone();
    bad_k[2] = 32;
    assert!(ContextTable::decode(&bad_k).is_err());
    let mut bad_count = valid.clone();
    bad_count[8] = 8;
    assert!(ContextTable::decode(&bad_count).is_err());
    let mut huge = valid.clone();
    huge[4..8].copy_from_slice(&u32::MAX.to_le_bytes());
    assert!(ContextTable::decode(&huge).is_err());
    let mut extra = valid.clone();
    extra.push(0);
    assert!(ContextTable::decode(&extra).is_err());
    assert!(ContextTable::decode(&valid[..valid.len() - 1]).is_err());
    let mut bad_magic = valid;
    bad_magic[0] = b'X';
    assert!(ContextTable::decode(&bad_magic).is_err());
}

#[test]
fn context_table_guard_tie_margin_transposition_nfc_case_and_cap() {
    let entries = vec![
        (hash_key("visto", "parecchio"), 11),
        (hash_key("du", "wärst"), 11),
        (hash_key("fuelprev", "fuel"), 11),
        (hash_key("mon", "café"), 11),
        (hash_key("tie", "beta"), 11),
        (hash_key("tie", "gamma"), 11),
        (hash_key("tie", "bbbb"), 11),
        (hash_key("tie", "cccc"), 11),
    ];
    let table = ContextTable::decode(&context_table_bytes(&entries, 28)).unwrap();
    let opts = |values: &[&str]| values.iter().map(|v| (*v).to_owned()).collect::<Vec<_>>();

    assert_eq!(
        table.rerank("perecchie", "visto", &opts(&["parecchie", "parecchio"])),
        opts(&["parecchie", "parecchio"])
    );
    assert_eq!(
        table.rerank("wärest", "du", &opts(&["wrest", "wärst"])),
        opts(&["wärst", "wrest"])
    );
    assert_eq!(
        table.rerank("fule", "fuelprev", &opts(&["fulee", "fuel"])),
        opts(&["fuel", "fulee"])
    );
    assert_eq!(
        table.rerank("Cafe", "Mon", &opts(&["Caff", "CAFE\u{301}"])),
        opts(&["CAFE\u{301}", "Caff"])
    );
    assert_eq!(
        table.rerank("anything", "missing", &opts(&["alpha", "omega"])),
        opts(&["alpha", "omega"])
    );
    assert_eq!(
        table.rerank("tie", "tie", &opts(&["beta", "gamma"])),
        opts(&["beta", "gamma"])
    );
    assert_eq!(
        table.rerank("aaaa", "tie", &opts(&["xxxx", "bbbb", "cccc"])),
        opts(&["bbbb", "xxxx", "cccc"])
    );
    assert_eq!(table.rerank("x", "tie", &opts(&["beta"])), opts(&["beta"]));
    assert!(!should_promote(&[0.0, 4.0], 1));
    assert!(should_promote(&[0.0, 4.0 + 1e-9], 1));
    assert!(!should_promote(&[0.0, 9.0], 0));
}

#[test]
fn context_table_selection_keeps_short_baseline_candidates() {
    let mut lex = Lexicon::default();
    lex.add("SET UTF-8\n", "5\nusa\nusaba\nusad\nusada\nusai\n")
        .unwrap();
    let short = lex.candidates("usaa", "usa");
    assert_eq!(short.first().map(String::as_str), Some("usa"));
    let plain = lex.candidates("usaa", "");
    assert_eq!(plain.len(), 4);
    assert!(!plain.contains(&"usa".to_owned()));
}
