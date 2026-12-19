use std::collections::{HashMap, HashSet};

const PRESENT: u8 = 0;
const MISSING: u8 = 1;
const CONFLICT: u8 = 2;

/// Each window contains ordered newline-separated addresses prefixed with + (pinned) or -.
/// Consume whole windows first so a shared address does not mask a missing duplicate.
pub fn reconcile(saved: &[String], live: &[String]) -> Vec<u8> {
    let mut remaining = HashMap::new();
    for window in live {
        *remaining.entry(window).or_insert(0usize) += 1;
    }
    let mut states = vec![MISSING; saved.len()];
    for (window, state) in saved.iter().zip(&mut states) {
        if let Some(count) = remaining.get_mut(window)
            && *count > 0
        {
            *count -= 1;
            *state = PRESENT;
        }
    }

    let overlap: HashSet<_> = remaining
        .into_iter()
        .filter(|(_, count)| *count > 0)
        .flat_map(|(window, _)| window.lines())
        .filter_map(|tab| tab.get(1..))
        .collect();
    for (window, state) in saved.iter().zip(&mut states) {
        if *state == MISSING
            && window
                .lines()
                .filter_map(|tab| tab.get(1..))
                .any(|url| overlap.contains(url))
        {
            *state = CONFLICT;
        }
    }
    states
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_matches_consume_one_window_regardless_of_window_order() {
        let saved = ["+a\n-b", "-a", "-a", "-c"].map(String::from);
        let live = ["-a", "+a\n-b"].map(String::from);
        assert_eq!(
            reconcile(&saved, &live),
            [PRESENT, PRESENT, MISSING, MISSING]
        );
    }

    #[test]
    fn unmatched_overlap_blocks_reordered_repin_and_partial_windows() {
        let saved = ["+a\n-b", "-c\n-d", "-x\n-x", "-z"].map(String::from);
        let live = ["-a\n-b", "-d\n-c", "-x"].map(String::from);
        assert_eq!(
            reconcile(&saved, &live),
            [CONFLICT, CONFLICT, CONFLICT, MISSING]
        );
    }
}
