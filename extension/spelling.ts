import { personalize, typingAccess } from "./vault.js";
import init, { Lexicon } from "./generated/umb_wasm.js";

let loading: Promise<Lexicon> | undefined;
async function load() {
  await init();
  const lex = new Lexicon();
  try {
    for (const lang of ["en", "ru", "de", "es", "it", "fr"]) {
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

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "correct") return false;
  const word = message.word;
  if (sender.id !== chrome.runtime.id || !sender.tab || sender.tab.incognito ||
      sender.frameId !== 0 || !/^https?:/.test(sender.url ?? "") ||
      typeof word !== "string" || !/^\p{L}{4,32}$/u.test(word)) {
    reply(null);
    return false;
  }
  const id = sender.documentId;
  if (message.proof !== undefined) {
    if (!id || typeof message.proof !== "string" || !message.proof) { reply(null); return false; }
    void typingAccess().then(access => personalize(access, id, word, undefined, message.proof, reply));
    return true;
  }
  loading ??= load().catch(error => { loading = undefined; throw error; });
  Promise.all([loading, typingAccess()]).then(([lex, access]) => {
    if (lex.known(word)) return reply(null);
    const replacement = lex.correct(word);
    if (!id) return reply({ replacement });
    personalize(access, id, word, replacement, undefined, reply);
  }).catch(() => reply(null));
  return true;
});
