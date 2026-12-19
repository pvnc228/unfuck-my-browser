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
  loading ??= load().catch(error => { loading = undefined; throw error; });
  loading.then(lex => lex.correct(word) ?? null).then(reply, () => reply(null));
  return true;
});
