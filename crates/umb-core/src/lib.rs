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

#[cfg(test)]
mod tab_tests {
    use super::*;

    #[test]
    fn requires_both_clocks_and_all_safety_checks() {
        assert!(eligible(1000., 1000., 1, 0));
        assert!(eligible(90000., 120000., 60, 0));
        for age in [-1., 999., f64::NAN, f64::INFINITY] {
            assert!(!eligible(age, 1000., 1, 0));
            assert!(!eligible(1000., age, 1, 0));
        }
        assert!(!eligible(1000., 1000., 0, 0));
        for bit in 0..32 {
            assert!(!eligible(1000., 1000., 1, 1 << bit));
        }
    }
}

/// Both clocks must reach the threshold, even after a delayed alarm.
pub fn eligible(hidden_ms: f64, inactive_ms: f64, seconds: u32, vetoes: u32) -> bool {
    let minimum = f64::from(seconds) * 1000.;
    vetoes == 0
        && seconds > 0
        && [hidden_ms, inactive_ms]
            .into_iter()
            .all(|age| age.is_finite() && age >= minimum)
}

/// Each count includes the original. Empty addresses represent excluded tabs.
pub fn multiplicities(addresses: &[String]) -> Vec<u32> {
    let mut counts = std::collections::HashMap::new();
    for address in addresses.iter().filter(|s| !s.is_empty()) {
        *counts.entry(address).or_default() += 1;
    }
    addresses
        .iter()
        .map(|s| counts.get(s).copied().unwrap_or_default())
        .collect()
}

#[test]
fn matches_only_complete_addresses() {
    let addresses = ["a", "a#1", "", "a", "a?1", ""].map(String::from);
    assert_eq!(multiplicities(&addresses), [2, 1, 0, 2, 1, 0]);
}

pub mod agent;
pub mod budget;
pub mod models;
pub mod sessions;
pub mod typing;
