use wasm_bindgen::prelude::*;

/// Count Unicode scalar values in the diagnostic sample.
#[wasm_bindgen]
pub fn count(text: &str) -> usize {
    umb_core::count(text)
}
