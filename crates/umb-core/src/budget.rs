/// Rates are microdollars per million tokens. Round only the combined cost.
pub fn charge(input: u32, output: u32, prompt_rate: u32, reply_rate: u32) -> u64 {
    let total =
        u128::from(input) * u128::from(prompt_rate) + u128::from(output) * u128::from(reply_rate);
    // Even two maximum products fit in 46 bits after division.
    total.div_ceil(1_000_000) as u64
}

pub fn pause(interval: u32, ignored: u32) -> u32 {
    let interval = if interval == 0 { 250 } else { interval };
    interval.saturating_mul(3).clamp(450, 1600) * (1 + (ignored / 2).min(2))
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn charge_rounds_up_once_and_handles_large_products() {
        assert_eq!(charge(1, 1, 1, 1), 1);
        assert_eq!(charge(3, 2, 1_000_000, 2_500_000), 8);
        assert_eq!(
            charge(u32::MAX, u32::MAX, u32::MAX, u32::MAX),
            36_893_488_130_240
        );
    }

    #[test]
    fn adaptive_pause_is_bounded() {
        assert_eq!(pause(0, 0), 750);
        assert_eq!(pause(10, 2), 900);
        assert_eq!(pause(u32::MAX, 9), 4800);
    }
}
