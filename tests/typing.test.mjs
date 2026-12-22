import { runInNewContext } from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rank } from "../dist/dictionary.js";
import init, { Lexicon } from "../dist/generated/umb_wasm.js";

test("six packaged dictionaries, layout, spelling and worker memory", async () => {
  const { memory } = await init({ module_or_path: readFileSync("dist/generated/umb_wasm_bg.wasm") });
  const lex = new Lexicon();
  const start = performance.now();
  for (const lang of ["en", "ru", "de", "es", "it", "fr"]) {
    const read = ext => readFileSync("dist/" + lang + "." + ext, "utf8");
    lex.add(read("aff"), read("dic"));
  }
  console.log("load ms", performance.now() - start);
  // The full dictionary also contains abbacchio. Isolate the verb to require both rules.
  const italian = new Lexicon();
  italian.add(readFileSync("dist/it.aff", "utf8"), "1\nabbacchiare/AT\n");
  assert.ok(italian.known("l'abbacchio"));
  italian.free();
  for (const [plain, accented] of [
    ["cafe", "café"], ["елочка", "ёлочка"], ["schon", "schön"], ["manana", "mañana"],
    ["facade", "façade"], ["garcon", "garçon"], ["съемка", "съёмка"], ["camion", "camión"],
    ["deja", "déjà"], ["telephone", "téléphone"]
  ]) {
    assert.equal(lex.accent(plain), accented, plain);
    if (lex.known(plain)) assert.equal(rank(lex, plain), undefined);
  }
  for (const word of ["telefono", "resume"]) assert.equal(lex.accent(word), undefined);
  for (const [word, replacement] of [
    ["ecole", "école"], ["citta", "città"], ["francais", "français"], ["bautifl", "beautiful"],
    ["cmopuetr", "computer"], ["conpuetr", "computer"], ["спосибо", "спасибо"]
  ]) assert.deepEqual(rank(lex, word), { replacement, manual: true });
  for (const word of ["moeto", "mlaie", "neesto"]) assert(rank(lex, word).manual);
  const lookup = performance.now();
  for (const [bad, good] of [
    ["ghbdtn", "привет"], ["руддщ", "hello"], ["првиет", "привет"],
    ["hlelo", "hello"], ["Fensetr", "Fenster"], ["bnojour", "bonjour"],
    ["maañna", "mañana"], ["ciaao", "ciao"], ["клавитура", "клавиатура"],
    ["спосибо", "спасибо"], ["helllo", "hello"], ["helo", "hello"]
  ]) {
    assert.ok(lex.known(good), good);
    assert.equal(lex.correct(good), undefined, good);
    assert.equal(lex.correct(bad), good, bad);
  }
  for (const word of ["a", "foo.bar", "heлlo", "école", "Alexei", "Huas", "amgio", "привт", "спасбо", "1234", "X".repeat(33)]) {
    assert.equal(lex.correct(word), undefined, word);
  }
  console.log("batch ms", performance.now() - lookup, "linear bytes", memory.buffer.byteLength);
  assert.ok(memory.buffer.byteLength <= 96 * 1024 ** 2);
  lex.free();
});

test("excluded fields do not read text or send messages, including incognito and paste", async () => {
  const script = readFileSync("dist/typing.js", "utf8");
  const handlers = {};
  const requests = [];
  let reads = 0;
  let connects = 0;
  let authorize, disconnect, resolveSession, creation;
  let destroyed = 0;
  const connect = ({ name }) => {
    assert.equal(name, "prepare-model");
    connects++;
    return {
      onMessage: { addListener(fn) { authorize = fn; } },
      onDisconnect: { addListener(fn) { disconnect = fn; } },
      disconnect() {},
      postMessage(data) { assert.equal(data, "ready"); }
    };
  };
  class Input {
    type = "text";
    addEventListener(name, fn) { handlers[name] = fn; }
    name = "";
    isConnected = true;
    selectionStart = 7;
    selectionEnd = 7;
    get value() { reads++; return "ghbdtn "; }
    matches() { return false; }
    closest() { return null; }
    getAttribute(key) { return key === "name" ? this.name : null; }
  }
  const field = new Input();
  const context = {
    AbortController,
    LanguageModel: {
      availability: async () => "available",
      create(options) {
        creation = options;
        return new Promise(resolve => { resolveSession = () => resolve({ destroy() { destroyed++; } }); });
      }
    },
    chrome: {
      extension: { inIncognitoContext: true },
      runtime: { id: "test", connect, onMessage: { addListener(fn) { handlers.draft = fn; } }, sendMessage(message) { requests.push(message); } },
      storage: { local: { get: async () => ({ mode: "tab" }), onChanged: { addListener() {} } } }
    },
    document: {
      activeElement: field, hasFocus: () => true, title: "", querySelectorAll: () => [], addEventListener() {}
    },
    location: { href: "http://localhost/" },
    window: { addEventListener(name, fn) { handlers[name] = fn; } },
    HTMLInputElement: Input, HTMLElement: Input, HTMLTextAreaElement: class {}, Text: class {},
    InputEvent: class { isTrusted = true; target = field; inputType = "insertText"; data = " "; }
  };
  runInNewContext(script, context);
  assert.equal(handlers.input, undefined);
  context.chrome.extension.inIncognitoContext = false;
  runInNewContext(script, context);
  await new Promise(resolve => setImmediate(resolve));
  const event = new context.InputEvent();
  const focus = () => handlers.focusin({ target: field, isTrusted: true });
  const preview = () => {
    focus();
    handlers.draft({ type: "draft", url: context.location.href }, { id: "test" }, result => {
      assert.equal(result, null);
    });
  };
  for (field.type of ["password", "tel", "email", "number"]) { preview(); await handlers.input(event); }
  field.type = "text";
  for (field.name of ["pin", "otp", "cc-number", "iban", "terminal", "cm-editor", "password"]) {
    preview();
    await handlers.input(event);
  }
  field.name = "";
  context.document.title = "Restore wallet";
  preview();
  await handlers.input(event);
  context.document.title = "";
  context.location.href = "https://example.test/recovery";
  preview();
  await handlers.input(event);
  context.location.href = "http://localhost/";
  event.inputType = "insertFromPaste";
  await handlers.input(event);
  assert.equal(reads, 0);
  assert.equal(requests.length, 0);
  assert.equal(connects, 0);
  handlers.focusin({ target: field, isTrusted: false });
  assert.equal(connects, 0);
  for (const reason of ["field", "lock", "success"]) {
    focus();
    focus();
    const pending = authorize("en");
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(Object.keys(creation).sort(), ["expectedInputs", "expectedOutputs", "signal"]);
    assert.equal(creation.expectedInputs[0].languages[0], "en");
    if (reason === "field") handlers.focusout({ target: field });
    if (reason === "lock") disconnect();
    assert.equal(creation.signal.aborted, reason !== "success");
    resolveSession();
    await pending;
    if (reason === "success") disconnect();
  }
  assert.equal(connects, 3);
  assert.equal(destroyed, 3);
  context.LanguageModel.availability = async () => "downloadable";
  creation = null;
  focus();
  await authorize("en");
  assert.equal(creation, null);
  assert.equal(reads, 0);
  assert.equal(requests.length, 0);
  event.inputType = "insertText";
  await handlers.input(event);
  assert.equal(reads, 1);
  assert.equal(JSON.stringify(requests), '[{"type":"correct","word":"ghbdtn"}]');
});
