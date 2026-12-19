use wasm_bindgen::prelude::*;

/// Count Unicode scalar values in the diagnostic sample.
#[wasm_bindgen]
pub fn count(text: &str) -> usize {
    umb_core::count(text)
}

#[wasm_bindgen]
pub fn eligible(hidden_ms: f64, inactive_ms: f64, seconds: u32, vetoes: u32) -> bool {
    umb_core::eligible(hidden_ms, inactive_ms, seconds, vetoes)
}

#[wasm_bindgen]
pub fn multiplicities(addresses: Vec<String>) -> Vec<u32> {
    umb_core::multiplicities(&addresses)
}
