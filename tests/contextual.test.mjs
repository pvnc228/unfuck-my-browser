import { runInNewContext } from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const script = readFileSync("dist/typing.js", "utf8");

function createEditor(initialCandidates = true) {
  const handlers = {};
  const requests = [];
  const changes = [];
  class Input {
    type = "text";
    name = "";
    value = "";
    selectionStart = 0;
    selectionEnd = 0;
    isConnected = true;
    isContentEditable = false;
    labels = null;
    addEventListener() {}
    focus() {}
    matches() { return false; }
    closest() { return null; }
    getAttribute() { return null; }
    hasAttribute() { return false; }
  }
  const field = new Input();
  const InputEvent = class {
    constructor() {
      this.isTrusted = true;
      this.target = field;
      this.inputType = "insertText";
      this.data = " ";
      this.isComposing = false;
      this.timeStamp = 0;
    }
  };
  const context = {
    AbortController,
    console,
    crypto: { getRandomValues: values => { values.fill(1); return values; } },
    setTimeout,
    clearTimeout,
    performance,
    LanguageModel: undefined,
    chrome: {
      extension: { inIncognitoContext: false },
      i18n: { getUILanguage: () => "ru" },
      runtime: {
        id: "test",
        getURL: path => "chrome-extension://test/" + path,
        connect() { throw new Error("no connect"); },
        onMessage: { addListener(fn) { handlers.message = fn; } },
        sendMessage(message) { requests.push(message); return Promise.resolve(null); },
      },
      storage: {
        local: {
          get: async () => ({ mode: "tab", language: "ru", candidates: initialCandidates }),
          onChanged: { addListener(fn) { changes.push(fn); } },
        },
      },
    },
    document: {
      activeElement: field,
      hidden: false,
      title: "",
      hasFocus: () => true,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    location: { href: "https://typing.test/edit", hostname: "typing.test", pathname: "/edit" },
    window: { addEventListener(name, fn) { handlers[name] = fn; }, setTimeout, clearTimeout },
    HTMLInputElement: Input,
    HTMLTextAreaElement: class {},
    HTMLElement: Input,
    Text: class {},
    InputEvent,
    getSelection: () => null,
  };
  runInNewContext(script, context);
  async function type(text) {
    field.value = text;
    field.selectionStart = field.selectionEnd = text.length;
    requests.length = 0;
    const event = new InputEvent();
    await handlers.input(event);
    return requests[requests.length - 1];
  }
  function setCandidates(value) {
    for (const listener of changes) listener({ candidates: { newValue: value } });
  }
  return { field, type, setCandidates, requests, handlers, InputEvent };
}

test("content script previous-word tokenizer matches reference fixtures and abstains on uncertain context", async () => {
  const editor = createEditor(true);
  await new Promise(resolve => setImmediate(resolve));

  const expected = [
    ["visto perecchie ", "perecchie", "visto"],
    ["du kanns ", "kanns", "du"],
    ["Hello. perecchie ", "perecchie", undefined],
    ["Hello.\" du kanns ", "kanns", "du"],
    ["Wait: kanns ", "kanns", "wait"],
    ["First sentence\nvisto perecchie ", "perecchie", "visto"],
    ["du https://example.test/ perecchie ", "perecchie", undefined],
    ["example.test/du kanns ", "kanns", undefined],
    ["example.dev/du kanns ", "kanns", undefined],
    ["example.test kanns ", "kanns", undefined],
    ["dir/du kanns ", "kanns", undefined],
    ["du user@example.test perecchie ", "perecchie", undefined],
    ["du 123 perecchie ", "perecchie", undefined],
    ["priver perecchie ", "perecchie", "priver"],
    ["e\u0301cloe kanns ", "kanns", "\u00e9cloe"],
    ["kanns ", "kanns", undefined],
  ];
  for (const [text, word, prev] of expected) {
    const message = await editor.type(text);
    assert.equal(message.word, word, text);
    assert.equal(message.prev, prev, text);
    assert.equal(message.type, "correct");
  }

  // Bounded prefix: skip a partial chunk at the left edge but abstain if the
  // immediately preceding word starts before the slice.
  assert.equal((await editor.type("x".repeat(600) + " du kanns ")).prev, "du");
  assert.equal((await editor.type("x".repeat(600) + " kanns ")).prev, undefined);
  assert.equal((await editor.type("word ".repeat(110) + "du kanns ")).prev, "du");

  // Reproduce all distinct reference fixture contexts across six languages.
  const languages = ["en", "ru", "de", "fr", "es", "it"];
  for (const lang of languages) {
    const rows = readFileSync(new URL(`./fixtures/typing-context/${lang}.jsonl`, import.meta.url), "utf8")
      .split("\n").filter(Boolean).map(JSON.parse);
    const prefixes = new Map();
    for (const row of rows) {
      const before = (row.context?.before ?? []).map(value => value.normalize("NFC"));
      if (!before.length) continue;
      const last = before[before.length - 1].toLowerCase();
      if (!/^\p{L}{1,32}$/u.test(last)) continue;
      const key = before.join("\u0001");
      if (!prefixes.has(key)) prefixes.set(key, { before, last, input: row.input });
    }
    assert.ok(prefixes.size >= 2, `${lang} fixture diversity`);
    for (const { before, last, input } of prefixes.values()) {
      let message = await editor.type(`Previous sentence. ${last} ${input} `);
      assert.equal(message.word, input.normalize("NFC"), `${lang} sentence ${input}`);
      assert.equal(message.prev, last, `${lang} sentence context`);
      message = await editor.type(`${before.join(" ")} ${input} `);
      assert.equal(message.word, input.normalize("NFC"), `${lang} fixture word ${input}`);
      assert.equal(message.prev, last, `${lang} fixture context ${before.join(" ")}`);
    }
  }

  // Candidates disabled: the message keeps its original shape with no previous word.
  editor.setCandidates(false);
  let message = await editor.type("du kanns ");
  assert.equal(JSON.stringify(message), JSON.stringify({ type: "correct", word: "kanns" }));
  editor.setCandidates(true);
  message = await editor.type("du kanns ");
  assert.deepEqual(JSON.parse(JSON.stringify(message)), { type: "correct", word: "kanns", prev: "du" });

  // Paste/bulk and composition input withhold context for the unsafe word and
  // the request that could use it as the previous word; later native words recover.
  editor.setCandidates(true);
  editor.handlers.paste({ target: editor.field });
  message = await editor.type("du kanns ");
  assert.equal(message.prev, undefined);
  message = await editor.type("du kanns ");
  assert.equal(message.prev, undefined);
  message = await editor.type("du kanns ");
  assert.equal(message.prev, "du");
  editor.handlers.compositionstart({ target: editor.field });
  editor.handlers.compositionend({ target: editor.field });
  message = await editor.type("visto perecchie ");
  assert.equal(message.prev, undefined);
  message = await editor.type("visto perecchie perecchie ");
  assert.equal(message.prev, undefined);
  message = await editor.type("visto perecchie perecchie perecchie ");
  assert.equal(message.prev, "perecchie");

  // Pasted/composed word followed by Space: it must not become the next request's prev.
  const paste = new editor.InputEvent();
  paste.inputType = "insertFromPaste";
  paste.data = "du ";
  editor.field.value = "du ";
  editor.field.selectionStart = editor.field.selectionEnd = 3;
  await editor.handlers.input(paste);
  message = await editor.type("du kanns ");
  assert.equal(message.prev, undefined);
  message = await editor.type("du kanns kanns ");
  assert.equal(message.prev, undefined);
  message = await editor.type("du kanns kanns kanns ");
  assert.equal(message.prev, "kanns");

  // A deletion must not shorten an existing unsafe window.
  editor.handlers.paste({ target: editor.field });
  const del = new editor.InputEvent();
  del.inputType = "deleteContentBackward";
  del.data = null;
  await editor.handlers.input(del);
  message = await editor.type("du kanns ");
  assert.equal(message.prev, undefined);
  message = await editor.type("du kanns kanns ");
  assert.equal(message.prev, undefined);
  message = await editor.type("du kanns kanns kanns ");
  assert.equal(message.prev, "kanns");

  // Pasted/bulk text enters through a multi-character insertText event.
  const event = new editor.InputEvent();
  event.data = "du ";
  editor.field.value = "du ";
  editor.field.selectionStart = editor.field.selectionEnd = 3;
  await editor.handlers.input(event);
  message = await editor.type("du kanns ");
  assert.equal(message.prev, undefined);
  message = await editor.type("du kanns kanns ");
  assert.equal(message.prev, undefined);
  message = await editor.type("du kanns kanns kanns ");
  assert.equal(message.prev, "kanns");
});
