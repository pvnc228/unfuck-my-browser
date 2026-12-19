use regex_lite::Regex;
use std::sync::LazyLock;

pub fn admits(mode: &str, host: &str, sites: &str) -> bool {
    let listed = sites.lines().any(|entry| entry == host);
    !host.is_empty() && matches!((mode, listed), ("allow", true) | ("deny", false))
}

pub fn mask(text: &str) -> Option<String> {
    static MARKER: LazyLock<Result<Regex, regex_lite::Error>> = LazyLock::new(|| {
        Regex::new(concat!(
            r#"(?i)-----BEGIN[^\r\n]*PRIVATE KEY|\b(?:bearer|basic)\s+|"#,
            r#"(?:api[ _-]?key|token|password|passwd|secret|authorization|cookie|private[ _-]?key)["']?\s*[:=]|"#,
            r#"sk-[a-z0-9_-]{6,}|AIza[\w-]{12,}|gh[pousr]_|github_pat_|xox[baprs]-|AKIA[A-Z0-9]{16}|"#,
            r#"eyJ[\w-]+\.[\w-]+\.|[a-z0-9_+/=-]{32,}"#
        ))
    });
    let regex = MARKER.as_ref().ok()?;
    Some(match regex.find(text) {
        Some(hit) => format!("{}[REDACTED]", &text[..hit.start()]),
        None => text.to_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_hosts_only() {
        for mode in ["off", "", "unexpected"] {
            assert!(!admits(mode, "site.test", ""));
        }
        assert!(admits("allow", "site.test", "a.test\nsite.test"));
        assert!(!admits("allow", "x.site.test", "site.test"));
        assert!(!admits("deny", "site.test", "site.test"));
        assert!(admits("deny", "a.test", "site.test"));
        assert!(!admits("deny", "", ""));
    }

    #[test]
    fn redact_through_end_even_for_multiline_keys() {
        for sample in [
            "sk-test_example",
            "Bearer abc",
            "api_key = x",
            "token\": \"abc\"",
            "-----BEGIN RSA PRIVATE KEY-----\nexample\n-----END RSA PRIVATE KEY-----",
            "eyJabc.def.ghi",
            "ghp_example",
            "12345678901234567890123456789012",
        ] {
            assert_eq!(
                mask(&format!("Привет 👋 {sample}")).as_deref(),
                Some("Привет 👋 [REDACTED]")
            );
        }
        assert_eq!(
            mask("a short sentence").as_deref(),
            Some("a short sentence")
        );
    }
}
