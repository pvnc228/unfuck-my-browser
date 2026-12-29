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
    pub fn demo(&self, input: &str) -> Option<String> {
        umb_core::typing::demo_suggestion(&self.0, input)
    }
    pub fn known(&self, word: &str) -> bool {
        self.0.known(word)
    }
    pub fn competing(&self, word: &str, primary: &str) -> bool {
        self.0.competing(word, primary)
    }
    pub fn common(&self, word: &str) -> Option<String> {
        self.0.common(word)
    }
    pub fn unique_root(&self, word: &str) -> Option<String> {
        self.0.unique_root(word)
    }
    pub fn accent(&self, word: &str) -> Option<String> {
        self.0.accent(word)
    }
    pub fn suggest(&self, word: &str) -> Option<String> {
        self.0.suggest(word)
    }
    pub fn correct(&self, word: &str) -> Option<String> {
        self.0.correct(word)
    }
    pub fn candidates(&self, word: &str, baseline: &str) -> Vec<String> {
        self.0.candidates(word, baseline)
    }
}

#[wasm_bindgen]
pub struct Reranker(umb_core::typing::ContextTable);

#[wasm_bindgen]
impl Reranker {
    #[wasm_bindgen(constructor)]
    pub fn new(bytes: &[u8]) -> Result<Self, JsValue> {
        umb_core::typing::ContextTable::decode(bytes)
            .map(Self)
            .map_err(|error| JsValue::from_str(&error))
    }

    pub fn rerank(&self, word: &str, prev: &str, options: Vec<String>) -> Vec<String> {
        self.0.rerank(word, prev, &options)
    }
}

#[wasm_bindgen]
pub fn reconcile(saved: Vec<String>, live: Vec<String>) -> Vec<u8> {
    umb_core::sessions::reconcile(&saved, &live)
}

#[wasm_bindgen]
pub fn eligible_word(word: &str) -> bool {
    umb_core::typing::eligible_word(word)
}

#[wasm_bindgen]
pub fn confidence(seen: u32, reversals: u32) -> f64 {
    umb_core::typing::confidence(seen, reversals)
}

#[wasm_bindgen]
pub fn promote(seen: u32, reversals: u32) -> bool {
    umb_core::typing::promote(seen, reversals)
}

#[wasm_bindgen]
pub fn admits(mode: &str, host: &str, sites: &str) -> bool {
    umb_core::models::admits(mode, host, sites)
}

#[wasm_bindgen]
pub fn mask(text: &str) -> Option<String> {
    umb_core::models::mask(text)
}

#[wasm_bindgen]
pub fn completion(
    host: &str,
    rules: &str,
    domains: &str,
    context: &str,
    draft: &str,
) -> Option<String> {
    umb_core::models::completion(host, rules, domains, context, draft)
}

#[wasm_bindgen]
pub fn agent_prompt(request: &str) -> Option<String> {
    umb_core::agent::prompt(request)
}

#[wasm_bindgen]
pub fn agent_action(action: &str) -> bool {
    umb_core::agent::action(action)
}

#[wasm_bindgen]
pub fn agent_query(query: &str) -> bool {
    umb_core::agent::query(query)
}

#[wasm_bindgen]
pub fn agent_url(url: &str) -> bool {
    umb_core::agent::url(url)
}

#[wasm_bindgen]
pub fn charge(
    input: u32,
    output: u32,
    prompt_rate: u32,
    reply_rate: u32,
    cached: u32,
    cache_rate: u32,
) -> u64 {
    umb_core::budget::charge(input, output, prompt_rate, reply_rate, cached, cache_rate)
}

#[wasm_bindgen]
pub fn pause(interval: u32, ignored: u32) -> u32 {
    umb_core::budget::pause(interval, ignored)
}
