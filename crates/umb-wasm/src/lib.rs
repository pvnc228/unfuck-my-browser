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

#[wasm_bindgen]
#[derive(Default)]
pub struct Lexicon(umb_core::typing::Lexicon);

#[wasm_bindgen]
impl Lexicon {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }
    pub fn add(&mut self, aff: &str, dic: &str) -> Result<(), String> {
        self.0.add(aff, dic)
    }
    pub fn known(&self, word: &str) -> bool {
        self.0.known(word)
    }
    pub fn correct(&self, word: &str) -> Option<String> {
        self.0.correct(word)
    }
}

#[wasm_bindgen]
pub fn reconcile(saved: Vec<String>, live: Vec<String>) -> Vec<u8> {
    umb_core::sessions::reconcile(&saved, &live)
}
