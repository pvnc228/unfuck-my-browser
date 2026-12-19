/// Count Unicode scalar values, including combining marks individually.
pub fn count(text: &str) -> usize {
    text.chars().count()
}

#[cfg(test)]
mod tests {
    #[test]
    fn counts_unicode_scalars() {
        for (text, expected) in [
            ("", 0),
            ("UMB", 3),
            ("Rust", 4),
            ("Привет 👋", 8),
            ("e\u{301}", 2),
        ] {
            assert_eq!(super::count(text), expected, "{text:?}");
        }
    }
}
