(() => {
  if (chrome.extension.inIncognitoContext) return;

  type Field = HTMLInputElement | HTMLTextAreaElement;
  type Edit = { host: HTMLElement; node: Field | Text; start: number; end: number; snapshot: string; proof?: string };
  let mode = "off";
  let revision = 0;
  let composing = false;
  let pending: { edit: Edit; replacement: string; tip: HTMLElement } | undefined;
  let undo: Edit | undefined;
  let undoGesture = false;

  function cancel() {
    revision++;
    pending?.tip.remove();
    pending = undefined;
  }

  function configure(value: unknown) {
    cancel();
    undo = undefined;
    mode = value === "tab" || value === "auto" ? value : "off";
  }
  let changed = false;
  chrome.storage.local.onChanged.addListener(changes => {
    if (changes.mode) {
      changed = true;
      configure(changes.mode.newValue ?? "tab");
    }
  });
  chrome.storage.local.get({ mode: "tab" }).then(data => {
    if (!changed) configure(data.mode);
  }).catch(() => configure("off"));

  const blockedPage = /wallet|metamask|recovery|recover-account|seed[-_ ]?phrase|mnemonic|private[-_ ]?key|кошел|восстановлен|сид[- ]?фраз|banking|checkout|payment|terminal/i;
  const blockedField = /pass(?:word|code|wd)?|secret|token|pin|otp|one.?time|verif|security.?code|card|iban|bank|routing.?number|account.?number|swift|cvc|cvv|cc-|billing|pay|email|e-mail|phone|tel(?:ephone)?\b|mobile|code|monaco|codemirror|cm-editor|cm-content|ace_editor|xterm|terminal|codejar|prism|парол|пин|карт|банк|код|телефон|почт|оплат/i;
  function metadata(el: Element) {
    return ["id", "class", "name", "autocomplete", "placeholder", "aria-label", "data-testid", "role", "title"]
      .map(key => el.getAttribute(key)).join(" ");
  }

  function allowed(host: HTMLElement, preview = false) {
    if (!chrome.runtime.id || (!preview && mode === "off") || composing || host !== document.activeElement ||
        (!preview && !document.hasFocus()) || document.hidden || !host.isConnected ||
        host.matches(":disabled,[readonly],[inputmode=numeric],[inputmode=decimal],[inputmode=email],[inputmode=tel]") ||
        host.closest("pre,code,[spellcheck=false],[aria-readonly=true]") ||
        (host instanceof HTMLInputElement && !["text", "search"].includes(host.type)) ||
        (!(host instanceof HTMLInputElement || host instanceof HTMLTextAreaElement) && !host.isContentEditable)) return false;
    if (blockedPage.test(location.href + " " + document.title)) return false;
    for (let el: Element | null = host; el; el = el.parentElement) {
      const signals = metadata(el);
      if (blockedField.test(signals) || blockedPage.test(signals)) return false;
    }
    for (const el of document.querySelectorAll("h1,h2,h3,[role=heading],label,form,input,textarea,[contenteditable]")) {
      if (blockedPage.test(metadata(el))) return false;
      if (el.matches("h1,h2,h3,[role=heading],label") && !el.closest("[contenteditable]") &&
          !el.querySelector("[contenteditable],textarea") && blockedPage.test(el.textContent ?? "")) return false;
    }
    const labels = host instanceof HTMLInputElement || host instanceof HTMLTextAreaElement ? host.labels : null;
    const ids = host.getAttribute("aria-labelledby")?.split(/\s+/) ?? [];
    for (const label of [...(labels ?? []), ...ids.map(id => document.getElementById(id))]) {
      if (label && (label.closest("[contenteditable],textarea") || label.querySelector("[contenteditable],textarea") ||
          blockedField.test(label.textContent ?? ""))) return false;
    }
    return true;
  }

  // Prepare only Chrome's local model. The isolated script never prompts it.
  type LocalModel = {
    availability(options: object): Promise<string>;
    create(options: object): Promise<{ destroy(): void }>;
  };
  let preparing = false;
  window.addEventListener("focusin", event => {
    const api = (globalThis as { LanguageModel?: LocalModel }).LanguageModel;
    const host = event.target;
    if (!api || preparing || !event.isTrusted || !document.hasFocus() ||
        !(host instanceof HTMLElement) || !allowed(host, true)) return;
    const url = location.href;
    const port = chrome.runtime.connect({ name: "prepare-model" });
    const controller = new AbortController();
    preparing = true;
    function stop() {
      if (controller.signal.aborted) return;
      controller.abort();
      preparing = false;
      port.disconnect();
    }
    const signal = controller.signal;
    port.onDisconnect.addListener(stop);
    host.addEventListener("focusout", stop, { once: true, signal });
    window.addEventListener("pagehide", stop, { once: true, signal });
    document.addEventListener("visibilitychange", stop, { once: true, signal });
    port.onMessage.addListener(async language => {
      const languages = [{ type: "text", languages: [language] }];
      const options = { expectedInputs: languages, expectedOutputs: languages };
      try {
        if (signal.aborted || location.href !== url || !allowed(host, true) ||
            await api.availability(options) !== "available" ||
            signal.aborted || location.href !== url || !allowed(host, true)) return stop();
        const session = await api.create({ ...options, signal });
        session.destroy();
        if (signal.aborted) return;
        port.postMessage("ready");
        // The worker closes the port after the cold-start interval.
      } catch {
        stop();
      }
    });
  }, true);

  let lastField: WeakRef<HTMLElement> | undefined;
  let fieldId = "";
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message?.type !== "draft") return;
    const host = document.activeElement;
    if (location.href !== message.url || !(host instanceof HTMLElement) || !allowed(host, true) ||
        (message.field && (host !== lastField?.deref() || fieldId !== message.field))) return reply(null);
    if (!message.field) {
      lastField = new WeakRef(host);
      fieldId = String(crypto.getRandomValues(new Uint32Array(4)));
    }
    if (host instanceof HTMLInputElement || host instanceof HTMLTextAreaElement) {
      reply({ field: fieldId, text: host.value.length <= 4096 ? host.value : "" });
    } else if (host.childNodes.length === 1 && host.firstChild instanceof Text) {
      reply({ field: fieldId, text: host.firstChild.data.length <= 4096 ? host.firstChild.data : "" });
    } else reply(null);
  });

  function position(host: HTMLElement) {
    if (host instanceof HTMLInputElement || host instanceof HTMLTextAreaElement) {
      if (host.selectionStart === null || host.selectionEnd === null) return;
      return { node: host, start: host.selectionStart, end: host.selectionEnd };
    }
    const selection = getSelection();
    const node = selection?.anchorNode;
    if (!selection || !(node instanceof Text) || node !== selection.focusNode ||
        !host.contains(node) || node.parentElement?.closest("code,pre,[contenteditable=false]")) return;
    return { node, start: selection.anchorOffset, end: selection.focusOffset };
  }

  function text(node: Field | Text) {
    return node instanceof Text ? node.data : node.value;
  }
  function select(node: Field | Text, start: number, end: number) {
    if (node instanceof Text) getSelection()?.setBaseAndExtent(node, start, node, end);
    else node.setSelectionRange(start, end);
  }
  function boundary(host: HTMLElement, node: Field | Text, value: string, start: number) {
    if (start) return /\s/.test(value[start - 1]);
    // A word could continue across adjacent formatting runs, including newly inserted siblings.
    if (node instanceof Text) {
      for (let part: Node = node; part !== host && part.parentNode; part = part.parentNode) {
        if (part.previousSibling) return false;
      }
    }
    return true;
  }

  function current(edit: Edit, selected = false) {
    const { host, node, start, end, snapshot } = edit;
    if (!allowed(host)) return false;
    const pos = position(host);
    if (!pos || pos.node !== node || pos.end !== end || pos.start !== (selected ? start : end)) return false;
    return text(node) === snapshot && boundary(host, node, snapshot, start);
  }

  function apply(edit: Edit, replacement: string) {
    cancel();
    if (!current(edit)) return false;
    const { node, start, end, snapshot } = edit;
    // Chrome can silently truncate insertText at maxlength.
    if (!(node instanceof Text) && node.maxLength >= 0 &&
        snapshot.length - (end - start) + replacement.length + 1 > node.maxLength) return false;
    select(node, start, end);
    if (!document.execCommand("insertText", false, replacement + snapshot[end - 1])) {
      if (current(edit, true)) select(node, end, end);
      return false;
    }
    undo = edit;
    return true;
  }

  function suggest(edit: Edit, replacement: string) {
    const tip = document.createElement("div");
    const content = document.createElement("span");
    content.textContent = replacement + "  ·  Tab";
    content.setAttribute("role", "status");
    content.style.cssText = "display:block;background:#202124;color:white;padding:5px 10px;border-radius:6px;font:14px/20px Segoe UI,sans-serif";
    tip.attachShadow({ mode: "closed" }).append(content);
    const rect = edit.host.getBoundingClientRect();
    tip.style.cssText = "all:initial;position:fixed;pointer-events:none;z-index:2147483647;left:" +
      Math.max(0, Math.min(rect.left, innerWidth - 250)) + "px;top:" +
      (rect.bottom + 36 < innerHeight ? rect.bottom + 3 : Math.max(0, rect.top - 33)) + "px";
    document.documentElement.append(tip);
    pending = { edit, replacement, tip };
  }

  window.addEventListener("input", async event => {
    cancel();
    const last = undo;
    undo = undefined;
    if (!(event instanceof InputEvent) || !event.isTrusted || event.isComposing ||
        !(event.target instanceof HTMLElement)) return;
    const host = event.target;
    if (event.inputType === "historyUndo" && last && current(last, true)) {
      select(last.node, last.end, last.end);
      if (undoGesture && last.proof && host === last.host) {
        const word = last.snapshot.slice(last.start, last.end - 1);
        await chrome.runtime.sendMessage({ type: "correct", word, proof: last.proof }).catch(() => {});
      }
      return;
    }
    if (event.inputType !== "insertText" || event.data !== " " || !allowed(host)) return;
    const pos = position(host);
    if (!pos || pos.start !== pos.end) return;
    const { node, end } = pos;
    const value = text(node);
    const match = /(?:^|\s)(\p{L}{4,32})[ \u00a0]$/u.exec(value.slice(Math.max(0, end - 66), end));
    if (!match) return;
    const word = match[1];
    const start = end - word.length - 1;
    if (!boundary(host, node, value, start)) return;
    const edit: Edit = { host, node, start, end, snapshot: value };
    const request = revision;
    try {
      const response = await chrome.runtime.sendMessage({ type: "correct", word });
      const replacement = response?.replacement;
      edit.proof = response?.proof;
      if (!replacement || request !== revision || !current(edit)) return;
      if (mode === "auto") apply(edit, replacement);
      else suggest(edit, replacement);
    } catch { /* The extension may have been reloaded. Leave the text alone. */ }
  }, true);

  window.addEventListener("keydown", event => {
    if (!event.isTrusted) return;
    undoGesture = event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && event.code === "KeyZ";
    if (undo && !undoGesture && event.key !== "Control") undo.proof = undefined;
    if (pending && event.key === "Tab" && !event.defaultPrevented && !event.isComposing &&
        !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey &&
        pending.tip.isConnected && apply(pending.edit, pending.replacement)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else cancel();
  }, true);
  window.addEventListener("keyup", () => { undoGesture = false; }, true);
  window.addEventListener("compositionstart", () => { undo = undefined; composing = true; cancel(); }, true);
  window.addEventListener("compositionend", () => { composing = false; cancel(); }, true);
  for (const name of ["pointerdown", "blur", "paste", "drop", "scroll", "resize", "pagehide"]) {
    window.addEventListener(name, () => {
      if (undo) undo.proof = undefined;
      if (name === "blur" || name === "pagehide") undo = undefined;
      cancel();
    }, true);
  }
  document.addEventListener("selectionchange", () => {
    if (pending && !current(pending.edit)) cancel();
  });
})();
