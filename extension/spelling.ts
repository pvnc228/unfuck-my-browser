import { candidates, orderedCandidates, rank } from "./dictionary.js";
import { personalize, typingAccess } from "./vault.js";
import init, { Lexicon } from "./generated/umb_wasm.js";
import { dictionaries, dictionaryDefaults } from "./languages.js";
import { loadReranker, readyReranker } from "./rerank.js";

let loading: Promise<Lexicon> | undefined;
async function load() {
  await init();
  const lex = new Lexicon();
  try {
    const values = await chrome.storage.local.get({ dictionaries: dictionaryDefaults });
    for (const lang of dictionaries(values.dictionaries)) {
      const read = async (ext: string) => {
        const response = await fetch(chrome.runtime.getURL(lang + "." + ext));
        if (!response.ok) throw new Error("Missing dictionary");
        return response.text();
      };
      lex.add(await read("aff"), await read("dic"));
    }
    return lex;
  } catch (error) {
    lex.free();
    throw error;
  }
}

chrome.storage.local.onChanged.addListener(changes => {
  if (!changes.dictionaries) return;
  const previous = loading;
  loading = undefined;
  previous?.then(lex => lex.free(), () => {});
});

let candidatesEnabled = false;
let candidatesRevision = 0;
let candidatesReady = chrome.storage.local.get({ candidates: false }).then(values => {
  if (candidatesRevision === 0) candidatesEnabled = values.candidates === true;
}, () => {});
chrome.storage.local.onChanged.addListener(changes => {
  if (!changes.candidates) return;
  candidatesRevision++;
  candidatesEnabled = changes.candidates.newValue === true;
  candidatesReady = Promise.resolve();
});

function dictionary() {
  const pending = loading ??= load();
  pending.catch(() => { if (pending === loading) loading = undefined; });
  return pending;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "correct") return false;
  const word = message.word;
  if ((message.accent === true && message.knownOnly === true) ||
      (message.proof !== undefined && (message.accent === true || message.knownOnly === true))) {
    reply(null);
    return false;
  }
  if (sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL("options.html") &&
      sender.frameId === 0 && !sender.tab?.incognito && typeof word === "string" && /^\p{L}{4,32}$/u.test(word)) {
    const pending = dictionary();
    pending.then(lex => reply(loading === pending ? lex.demo(word) ?? null : null)).catch(() => reply(null));
    return true;
  }
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.tab.incognito ||
      sender.frameId !== 0 || !/^https?:/.test(sender.url ?? "") ||
      typeof word !== "string" || !(message.knownOnly === true ? /^\p{L}{2,32}$/u : /^\p{L}{4,32}$/u).test(word)) {
    reply(null);
    return false;
  }
  if (message.accent === true) {
    const pending = dictionary();
    pending.then(lex => reply(loading === pending ? { replacement: lex.accent(word), manual: true } : null))
      .catch(() => reply(null));
    return true;
  }
  if (message.knownOnly === true) {
    const pending = dictionary();
    pending.then(lex => reply(loading === pending && lex.known(word))).catch(() => reply(false));
    return true;
  }
  const id = sender.documentId;
  if (message.proof !== undefined) {
    if (!id || typeof message.proof !== "string" || !message.proof) { reply(null); return false; }
    void typingAccess().then(access => personalize(access, id, word, undefined, message.proof, reply));
    return true;
  }
  const prev = typeof message.prev === "string" && /^\p{L}{1,32}$/u.test(message.prev)
    ? message.prev.normalize("NFC").toLowerCase() : undefined;
  const pending = dictionary();
  Promise.all([pending, typingAccess(), candidatesReady]).then(([lex, access]) => {
    if (pending !== loading) return reply(null);
    const ranked = rank(lex, word);
    const baseline = ranked?.replacement;
    const offered = candidatesEnabled ? candidates(lex, word, baseline) : [];
    const eligible = candidatesEnabled && !baseline && offered.length >= 2 && prev !== undefined;
    if (eligible) void loadReranker();
    const list = eligible ? orderedCandidates(readyReranker(), word, prev, offered) : offered;
    const attach = (result: { replacement?: string; manual?: boolean; proof?: string } | null) =>
      result && list.length ? { ...result, candidates: list } : result;
    if (!baseline && list.length) {
      const replacement = list[0];
      const respond = (result: { replacement?: string; manual?: boolean; proof?: string } | null) =>
        reply(result ? attach({ ...result, manual: true }) : null);
      if (!id) return reply(attach({ replacement, manual: true }));
      personalize(access, id, word, replacement, undefined, respond);
      return;
    }
    if (!ranked) return reply(null);
    const { replacement, manual } = ranked;
    const respond = (result: { replacement?: string; manual?: boolean; proof?: string } | null) =>
      reply(attach(result && manual ? { ...result, manual: true } : result));
    if (!id) return respond({ replacement });
    personalize(access, id, word, replacement, undefined, respond);
  }).catch(() => reply(null));
  return true;
});
