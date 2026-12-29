(() => {
  if (chrome.extension.inIncognitoContext) return;

  type Field = HTMLInputElement | HTMLTextAreaElement;
  type Edit = { host: HTMLElement; node: Field | Text; start: number; end: number; snapshot: string; proof?: string; boundary?: boolean };
  type ContextKind = "draft" | "chat" | "page" | "site";
  type ContextCapture = { kind: ContextKind; text: string; scope?: Element; log?: Element; nodes: Element[]; heading?: Element };
  type Bound = { field: string; host: HTMLElement; draft: string; url: string; revision: number; kind: ContextKind; context: ContextCapture };
  type Manual = Bound & { port?: chrome.runtime.Port; suspended: boolean; result?: string };
  type Auto = { field: string; host: HTMLElement; revision: number; url: string; inputAt: number; interval: number;
    port?: chrome.runtime.Port; timer?: number; preview?: HTMLElement; pages?: HTMLElement; submitted?: boolean; bound?: Bound; controller?: AbortController;
    session?: { prompt(text: string): Promise<string>; destroy(): void } };
  type Inline = { bound: Bound; result: string; tip: HTMLElement };
  type SuggestionList = {
    box: HTMLElement; options: string[]; items: HTMLElement[]; host: HTMLElement;
    saved: { attr: string; value: string | null }[]; live?: HTMLElement; active: number;
  };
  let mode = "off";
  let language = "auto";
  let candidates = false;
  let revision = 0;
  let composing = false;
  let pending: { edit: Edit; replacement: string; tip: HTMLElement; list?: SuggestionList } | undefined;
  let unsupported: HTMLElement | undefined;
  let manual: Manual | undefined;
  let automatic: Auto | undefined;
  let inline: Inline | undefined;
  let previousInput: { host: HTMLElement; at: number } | undefined;
  let ignored = 0;
  let internalInsert = false;
  let undo: Edit | undefined;
  let undoGesture = false;

  function stopManual() {
    const active = manual;
    manual = undefined;
    active?.port?.disconnect();
    if (active && inline?.bound.field === active.field) removeInline();
  }
  function stopAuto(expected = automatic) {
    const active = automatic;
    if (!active || active !== expected) return;
    automatic = undefined;
    if (active.timer !== undefined) clearTimeout(active.timer);
    active.preview?.remove();
    active.controller?.abort();
    try { active.session?.destroy(); } catch { /* The session may already have ended. */ }
    active.port?.disconnect();
    if (inline?.bound.field === active.field) removeInline();
  }
  function removeInline() {
    inline?.tip.remove();
    inline = undefined;
  }
  function clearPending() {
    const active = pending;
    pending = undefined;
    if (!active) return;
    if (active.list) {
      for (const { attr, value } of active.list.saved) {
        if (value === null) active.list.host.removeAttribute(attr);
        else active.list.host.setAttribute(attr, value);
      }
      active.list.box.remove();
      active.list.live?.remove();
    } else {
      active.tip.remove();
    }
  }
  function cancel(resetTiming = false) {
    revision++;
    unsupported?.remove();
    unsupported = undefined;
    clearPending();
    removeInline();
    stopAuto();
    stopManual();
    if (resetTiming) previousInput = undefined;
  }

  function configure(value: unknown) {
    cancel(true);
    undo = undefined;
    mode = value === "tab" || value === "auto" ? value : "off";
  }
  let changed = false;
  let languageChanged = false;
  let candidatesChanged = false;
  chrome.storage.local.onChanged.addListener(changes => {
    if (changes.dictionaries) cancel(true);
    if (changes.candidates) {
      candidatesChanged = true;
      candidates = changes.candidates.newValue === true;
      cancel(true);
    }
    if (changes.language) {
      languageChanged = true;
      language = typeof changes.language.newValue === "string" ? changes.language.newValue : "auto";
      cancel(true);
    }
    if (changes.mode) {
      changed = true;
      configure(changes.mode.newValue ?? "tab");
    }
  });
  chrome.storage.local.get({ mode: "tab", language: "auto", candidates: false }).then(data => {
    if (!changed) configure(data.mode);
    if (!candidatesChanged) candidates = data.candidates === true;
    if (!languageChanged && typeof data.language === "string") language = data.language;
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

  function token() {
    return [...crypto.getRandomValues(new Uint32Array(4))].map(value => value.toString(16).padStart(8, "0")).join("");
  }
  function readDraft(host: HTMLElement) {
    if (siteEditor(host) === null) return;
    if (host instanceof HTMLInputElement || host instanceof HTMLTextAreaElement) {
      if (host.value.length > 4096) return;
      return { node: host as Field, value: host.value };
    }
    if (host.isContentEditable && host.childNodes.length === 1 && host.firstChild instanceof Text &&
        host.firstChild.data.length <= 4096) return { node: host.firstChild, value: host.firstChild.data };
  }
  function caretAtEnd(host: HTMLElement, value: string) {
    if (host instanceof HTMLInputElement || host instanceof HTMLTextAreaElement) {
      return host.selectionStart === value.length && host.selectionEnd === value.length;
    }
    const selection = getSelection();
    return !!selection && selection.isCollapsed && selection.anchorNode === host.firstChild &&
      selection.focusNode === host.firstChild && selection.anchorOffset === value.length && selection.focusOffset === value.length;
  }
  function visible(element: Element) {
    if (!element.isConnected || element.closest("[hidden],[aria-hidden=true],[inert]") ||
        !element.getClientRects().length) return false;
    for (let parent: Element | null = element; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") return false;
    }
    return true;
  }
  function plainText(node: Node, title?: Element): string | undefined {
    if (node instanceof Text) return node.data;
    if (!(node instanceof HTMLElement) || !visible(node) || node.isContentEditable ||
        node.matches("input,textarea,select,button,iframe,object,embed,[role=textbox],[role=combobox],[aria-live=off]")) return;
    if (blockedField.test(metadata(node)) || blockedPage.test(metadata(node))) return;
    if (node.tagName === "BR") return "\n";
    if (node.tagName.includes("-") && !(title && node.parentElement === title &&
        node.tagName === "YT-FORMATTED-STRING" && !node.shadowRoot)) return;
    if (["SCRIPT", "STYLE", "SVG", "CANVAS", "VIDEO", "AUDIO"].includes(node.tagName)) return;
    let value = "";
    for (const child of node.childNodes) {
      const part = plainText(child, title);
      if (part === undefined) return;
      value += part;
    }
    return value;
  }
  function safeAncestors(element: Element, stop: Element) {
    for (let parent: Element | null = element; parent; parent = parent.parentElement) {
      if ((parent instanceof HTMLElement && parent.isContentEditable) ||
          parent.matches("[contenteditable],[role=textbox],[role=combobox],input,textarea,select") ||
          blockedField.test(metadata(parent)) || blockedPage.test(metadata(parent))) return false;
      if (parent === stop) return true;
    }
    return false;
  }
  function siteEditor(host: HTMLElement): Element | null | undefined {
    switch (location.hostname) {
      case "www.youtube.com":
        return location.pathname === "/watch" && host.matches("ytd-commentbox #contenteditable-root[contenteditable]")
          ? host.closest("ytd-watch-flexy") : null;
      case "web.telegram.org":
        return host.matches(".input-message-input[contenteditable],#editable-message-text[contenteditable]")
          ? host.closest(".chat-input,.Composer") : null;
      case "www.reddit.com":
        return host.matches('textarea[name=comment],shreddit-composer [contenteditable][role=textbox]')
          ? host.closest("shreddit-comment") : null;
      case "github.com":
        return /^\/[^/]+\/[^/]+\/(issues|discussions|pull)\/\d+\/?$/.test(location.pathname) &&
          host.matches('form textarea[name="comment[body]"],form textarea[name="discussion_comment[body]"],form textarea#new_comment_field')
          ? host.closest("main") : null;
      case "mail.google.com":
        return host.matches('[role=textbox][g_editable=true][contenteditable]') ? host.closest('[role=dialog],.M9') : null;
    }
  }

  function siteContext(scope: Element, kind: ContextKind): ContextCapture {
    const empty: ContextCapture = { kind, scope, nodes: [], text: "" };
    if (kind !== "site" || !visible(scope)) return empty;
    const sources: [string, string][] = [];
    switch (location.hostname) {
      case "www.youtube.com":
        sources.push(["Video", "ytd-watch-metadata h1"],
          ["Channel", "ytd-watch-metadata #channel-name a"]);
        break;
      case "web.telegram.org":
        sources.push(["Reply", ".reply .reply-subtitle,.EmbeddedMessage .message-text"]);
        break;
      case "www.reddit.com":
        sources.push(["Parent", ':scope > [slot="comment"]']);
        break;
      case "github.com":
        sources.push(["Thread", "h1 .js-issue-title,h1 bdi.markdown-title,h1[data-testid=issue-title]"]);
        break;
    }
    const parts: string[] = [];
    const nodes: Element[] = [];
    for (const [label, selector] of sources) {
      const matches = scope.querySelectorAll(selector);
      const node = matches[0];
      if (matches.length !== 1 || !safeAncestors(node, scope) ||
          (location.hostname === "web.telegram.org" && node.closest(".chat-input,.Composer") !== scope)) return empty;
      const text = plainText(node, label === "Video" ? node : undefined)?.replace(/\s+/g, " ").trim();
      if (!text || blockedPage.test(text)) return empty;
      parts.push(label + ": " + text);
      nodes.push(node);
    }
    return { kind, scope, nodes, text: parts.join(" | ").slice(0, 2048).toWellFormed() };
  }

  function captureContext(host: HTMLElement, kind: ContextKind): ContextCapture {
    const site = siteEditor(host);
    if (site) return siteContext(site, kind);
    if (kind === "site" || site === null) return { kind, nodes: [], text: "" };
    const scope = host.closest("section,form") ?? undefined;
    const empty = (): ContextCapture => ({ kind, text: "", scope, nodes: [] });
    if (kind === "draft" || !scope) return empty();
    const logs = [...scope.querySelectorAll('[role="log"]')];
    const log = logs[0];
    if (logs.length > 1 || (log && (!visible(log) || !safeAncestors(log, scope) ||
        log.closest("section,form") !== scope))) return empty();
    const rows = (log ? [...log.children].slice(-3) : []).flatMap(element => {
      const text = plainText(element)?.replace(/\s+/g, " ").trim();
      return text ? [{ element, text }] : [];
    });
    if (!rows.length && kind === "chat") return empty();
    let heading: Element | undefined;
    let parts = rows.map(row => row.text);
    if (kind === "page") {
      const headings = [...scope.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')]
        .filter(element => !log?.contains(element) && element.closest("section,form") === scope && visible(element) && safeAncestors(element, scope));
      if (headings.length !== 1) return empty();
      heading = headings[0];
      const text = plainText(heading)?.replace(/\s+/g, " ").trim();
      if (!text || blockedPage.test(text)) return empty();
      parts = [text, ...parts];
    }
    return { kind, text: parts.join("\n").slice(0, 2048), scope, log,
      nodes: rows.map(row => row.element), heading };
  }
  function sameContext(a: ContextCapture, b: ContextCapture) {
    return a.kind === b.kind && a.text === b.text && a.scope === b.scope && a.log === b.log && a.heading === b.heading &&
      a.nodes.length === b.nodes.length && a.nodes.every((node, index) => node === b.nodes[index]);
  }
  function contextKind(value: unknown): ContextKind | undefined {
    return value === "draft" || value === "chat" || value === "page" || value === "site" ? value : undefined;
  }
  function boundCurrent(bound: Bound, requireFocus: boolean) {
    if (revision !== bound.revision || location.href !== bound.url || document.activeElement !== bound.host ||
        (requireFocus && !document.hasFocus()) || !allowed(bound.host, true)) return false;
    const draft = readDraft(bound.host);
    if (!draft || draft.value !== bound.draft || !caretAtEnd(bound.host, draft.value)) return false;
    return sameContext(bound.context, captureContext(bound.host, bound.kind));
  }
  // Normalize once so the ghost, maxlength check and insertion agree.
  async function completionSuffix(draft: string, result: string) {
    if (result.length > 512) return result;
    const left = /[\p{Script=Latin}\p{Script=Cyrillic}\p{M}]+$/u.exec(draft.slice(-33))?.[0];
    const right = /^[\p{Script=Latin}\p{Script=Cyrillic}][\p{L}\p{M}]*/u.exec(result)?.[0];
    if (!left || !right) return result;
    const word = (left + right).normalize("NFC");
    if (word.length <= 32) {
      const known = await chrome.runtime.sendMessage({ type: "correct", word, knownOnly: true }).catch(() => false);
      if (known === true) return result;
    }
    return " " + result;
  }
  function showInline(bound: Bound, result: string) {
    if (pending || !boundCurrent(bound, true) || !result.trim() || result.length > 512) return false;
    removeInline();
    const tip = ghost(bound.host, bound.draft, result);
    tip.setAttribute("data-umb-completion-tip", "");
    inline = { bound, result, tip };
    return true;
  }
  function watchManual(active: Manual) {
    try {
      const port = active.port = chrome.runtime.connect({ name: "completion" });
      port.onMessage.addListener(async message => {
        if (manual !== active) return;
        if (message?.cancel || message?.error || typeof message?.result !== "string") return stopManual();
        if (!boundCurrent(active, false) || !message.result.trim() || message.result.length > 512) return stopManual();
        const result = await completionSuffix(active.draft, message.result);
        if (manual !== active) return;
        active.result = result;
        if (!active.suspended && document.hasFocus()) {
          if (!showInline(active, result)) stopManual();
        }
      });
      port.onDisconnect.addListener(() => {
        if (manual !== active) return;
        stopManual();
      });
      port.postMessage({ action: "watch", field: active.field });
    } catch { stopManual(); }
  }

  // Focus preparation never passes input. Only an admitted automatic request can prompt here.
  type LocalModel = {
    availability(options: object): Promise<string>;
    create(options: object): Promise<{ destroy(): void }>;
  };
  let preparing = false;
  window.addEventListener("focusin", event => {
    if (manual && event.target !== manual.host) stopManual();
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
    if (sender.id !== chrome.runtime.id) return;
    if (message?.type === "inlineCurrent") {
      const bound = automatic?.bound;
      return reply(!!bound && bound.field === message.field && boundCurrent(bound, true));
    }
    if (message?.type !== "draft") return;
    const host = document.activeElement;
    if (location.href !== message.url || !(host instanceof HTMLElement) || !allowed(host, true) ||
        (message.completion !== true && message.field &&
          (host !== lastField?.deref() || fieldId !== message.field))) return reply(null);
    if (message.completion === true) {
      const kind = contextKind(message.context);
      if (!kind || typeof message.field !== "string") return reply(null);
      const draft = readDraft(host);
      if (!draft || !caretAtEnd(host, draft.value)) return reply(null);
      const context = captureContext(host, kind);
      if (!message.field) {
        stopAuto();
        removeInline();
        stopManual();
        const active: Manual = { field: token(), host, draft: draft.value, url: location.href, revision,
          kind, context, suspended: !document.hasFocus() };
        manual = active;
        watchManual(active);
        if (manual !== active) return reply(null);
        return reply({ field: active.field, text: active.draft, context: context.text });
      }
      const active = manual;
      if (!active || active.field !== message.field || active.host !== host || active.kind !== kind ||
          !boundCurrent(active, false)) return reply(null);
      return reply({ field: active.field, text: active.draft, context: active.context.text });
    }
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
    return text(node) === snapshot && (edit.boundary === false || boundary(host, node, snapshot, start));
  }

  function apply(edit: Edit, replacement: string) {
    cancel();
    if (!current(edit)) return false;
    const { node, start, end, snapshot } = edit;
    // Chrome can silently truncate insertText at maxlength.
    if (!(node instanceof Text) && node.maxLength >= 0 &&
        snapshot.length - (end - start) + replacement.length + 1 > node.maxLength) return false;
    select(node, start, end);
    internalInsert = true;
    const inserted = document.execCommand("insertText", false, replacement + snapshot[end - 1]);
    internalInsert = false;
    if (!inserted) {
      if (current(edit, true)) select(node, end, end);
      return false;
    }
    undo = edit;
    return true;
  }

  function overlay() {
    const tip = document.createElement("div");
    // A host page can target the shadow host itself with !important rules.
    tip.style.cssText = "all:initial!important;position:fixed!important;pointer-events:none!important;z-index:2147483647!important;left:0!important;top:0!important";
    return tip;
  }

  // Native controls do not expose a caret rectangle. Measure a matching text
  // run in a closed shadow tree, including wrapping, scroll and CSS zoom.
  function ghost(host: HTMLElement, draft: string, result: string) {
    const tip = overlay();
    tip.style.setProperty("width", "100px", "important");
    const shadow = tip.attachShadow({ mode: "closed" });
    document.documentElement.append(tip);
    const scale = tip.getBoundingClientRect().width / 100 || 1;
    const rect = host.getBoundingClientRect();
    const style = getComputedStyle(host);
    const zoom = rect.width / host.offsetWidth || scale;
    const run = document.createElement("div");
    run.style.cssText = "all:initial;display:block;box-sizing:border-box;visibility:hidden";
    for (const key of ["font", "line-height", "letter-spacing", "word-spacing", "text-transform", "text-indent",
        "text-align", "direction", "white-space", "overflow-wrap", "word-break", "tab-size", "padding"])
      run.style.setProperty(key, style.getPropertyValue(key));
    run.style.width = host.clientWidth + "px";
    if (host instanceof HTMLInputElement) run.style.whiteSpace = "pre";
    const marker = document.createElement("span");
    marker.textContent = "\u200b";
    run.append(draft, marker);
    shadow.append(run);
    const pos = marker.getBoundingClientRect();
    let x = rect.left + (host.clientLeft + pos.left / scale - host.scrollLeft) * zoom;
    let y = rect.top + (host.clientTop + pos.top / scale - host.scrollTop) * zoom;
    if (host instanceof HTMLInputElement) y = rect.top + (rect.height - pos.height * zoom / scale) / 2;
    if (host.isContentEditable && getSelection()?.rangeCount) {
      const caret = getSelection()!.getRangeAt(0).getBoundingClientRect();
      if (caret.height) { x = caret.left; y = caret.top; }
    }
    const edge = Math.min(innerWidth - 3, rect.right - parseFloat(style.paddingRight) * zoom);
    if (edge - x < parseFloat(style.fontSize) * zoom) {
      x = rect.left + (host.clientLeft + parseFloat(style.paddingLeft)) * zoom;
      y += (parseFloat(style.lineHeight) || pos.height / scale) * zoom;
    }
    const suffix = document.createElement("span");
    suffix.textContent = result;
    suffix.style.cssText = "background:#a3e635;color:#18181b";
    run.replaceChildren(suffix);
    run.style.cssText = "all:initial;display:block;white-space:pre-wrap;overflow-wrap:anywhere;line-height:normal";
    run.style.font = style.font;
    run.style.lineHeight = style.lineHeight;
    run.style.letterSpacing = style.letterSpacing;
    run.style.zoom = String(zoom / scale);
    run.setAttribute("role", "status");
    const left = Math.max(0, Math.min(x, rect.left + (host.clientLeft + parseFloat(style.paddingLeft)) * zoom));
    // Wrapped lines return to the field margin instead of forming a narrow column.
    run.style.textIndent = Math.max(0, x - left) / zoom + "px";
    tip.style.setProperty("width", Math.max(1, (edge - left) / scale) + "px", "important");
    tip.style.setProperty("left", left / scale + "px", "important");
    tip.style.setProperty("top", Math.max(0, y / scale) + "px", "important");
    return tip;
  }

  function makeTip(host: HTMLElement, value: string, label = "Tab", preview?: Auto) {
    const tip = overlay();
    const content = document.createElement("span");
    content.textContent = value;
    if (label) {
      const key = document.createElement("kbd");
      key.textContent = label;
      key.style.cssText = "display:inline-block;margin-left:10px;padding:1px 5px;background:#18181b;color:#fafafa;font:14px Consolas,monospace";
      content.append(key);
    }
    content.setAttribute("role", "status");
    content.style.cssText = "display:block;white-space:pre-wrap;overflow-wrap:anywhere;background:#a3e635;color:#18181b;padding:4px 8px;font:14px/20px Segoe UI,sans-serif";
    if (preview) {
      content.style.background = "#222226";
      content.style.color = "#fafafa";
      preview.pages = content;
      content.style.maxHeight = "45vh";
      content.style.overflowY = "auto";
      content.style.userSelect = "none";
      content.textContent = "PgUp / PgDn · " + value;
    }
    tip.attachShadow({ mode: "closed" }).append(content);
    tip.style.setProperty("width", "max-content", "important");
    tip.style.setProperty("max-width", "min(32rem,95vw)", "important");
    document.documentElement.append(tip);
    const rect = host.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const scale = box.width / (tip.offsetWidth || 1) || 1;
    const top = rect.bottom + box.height + 3 <= innerHeight ? rect.bottom + 3 : rect.top - box.height - 3;
    tip.style.setProperty("left", Math.max(0, Math.min(rect.left, innerWidth - box.width - 3)) / scale + "px", "important");
    tip.style.setProperty("top", Math.max(0, Math.min(top, innerHeight - box.height)) / scale + "px", "important");
    return tip;
  }

  const candidateLabels = {
    en: "Spelling suggestions", ru: "Варианты исправления", de: "Korrekturvorschläge",
    fr: "Suggestions de correction", es: "Sugerencias de corrección", it: "Suggerimenti di correzione",
  } as const;
  function candidateLabel() {
    let code = language;
    if (code === "auto") {
      const browser = (chrome.i18n.getUILanguage() || "en").toLowerCase().split(/[-_]/)[0];
      code = browser;
    }
    return candidateLabels[code as keyof typeof candidateLabels] ?? candidateLabels.en;
  }
  function priorAttribute(list: SuggestionList, attr: string) {
    return list.saved.find(entry => entry.attr === attr)?.value ?? null;
  }
  function setActive(list: SuggestionList, index: number) {
    list.active = Math.max(0, Math.min(list.options.length - 1, index));
    for (let i = 0; i < list.items.length; i++) {
      const item = list.items[i];
      if (i === list.active) {
        item.setAttribute("aria-selected", "true");
        item.style.setProperty("background", "#a3e635", "important");
        item.style.setProperty("color", "#18181b", "important");
      } else {
        item.removeAttribute("aria-selected");
        item.style.setProperty("background", "transparent", "important");
        item.style.setProperty("color", "inherit", "important");
      }
    }
    if (priorAttribute(list, "aria-activedescendant") === null) {
      list.host.setAttribute("aria-activedescendant", list.items[list.active].id);
    }
    if (list.live) list.live.textContent = list.options[list.active];
    if (pending?.list === list) pending.replacement = list.options[list.active];
  }
  function positionList(box: HTMLElement, host: HTMLElement) {
    const rect = host.getBoundingClientRect();
    const measured = box.getBoundingClientRect();
    const scale = measured.width / (box.offsetWidth || 1) || 1;
    const top = rect.bottom + measured.height + 3 <= innerHeight ? rect.bottom + 3 : rect.top - measured.height - 3;
    box.style.setProperty("left", Math.max(0, Math.min(rect.left, innerWidth - measured.width - 3)) / scale + "px", "important");
    box.style.setProperty("top", Math.max(0, Math.min(top, innerHeight - measured.height)) / scale + "px", "important");
  }
  function suggestList(edit: Edit, options: string[]) {
    stopAuto();
    stopManual();
    clearPending();
    const host = edit.host;
    const box = document.createElement("div");
    box.id = "umb-candidates-" + token();
    box.setAttribute("role", "listbox");
    box.setAttribute("aria-label", candidateLabel());
    box.setAttribute("data-umb-correction", "");
    box.style.cssText = "all:initial!important;position:fixed!important;pointer-events:none!important;z-index:2147483647!important;left:0!important;top:0!important;display:block!important;box-sizing:border-box!important;width:max-content!important;max-width:min(32rem,95vw)!important;padding:4px 8px!important;background:#18181b!important;color:#fafafa!important;font:14px/20px Segoe UI,sans-serif!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;text-align:left!important";
    const items = options.map((word, index) => {
      const item = document.createElement("div");
      item.id = box.id + "-" + index;
      item.setAttribute("role", "option");
      item.textContent = word;
      item.style.cssText = "all:initial!important;display:block!important;box-sizing:border-box!important;padding:0 4px!important;font:inherit!important;line-height:20px!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;color:inherit!important;background:transparent!important;pointer-events:none!important";
      box.append(item);
      return item;
    });
    const keys = document.createElement("div");
    keys.setAttribute("aria-hidden", "true");
    keys.textContent = "↑ ↓  ·  Tab ✓  ·  Esc ×";
    keys.style.cssText = "all:initial!important;display:block!important;padding:3px 4px 0!important;font:12px/18px Segoe UI,sans-serif!important;color:#bcbcc5!important;pointer-events:none!important;white-space:nowrap!important";
    box.append(keys);
    const attributes = ["role", "aria-expanded", "aria-controls", "aria-activedescendant", "aria-autocomplete"];
    const saved = attributes.map(attr => ({
      attr, value: host.hasAttribute(attr) ? host.getAttribute(attr) : null,
    }));
    const absent = (attr: string) => saved.find(entry => entry.attr === attr)?.value === null;
    const hadRole = !absent("role");
    const conflict = hadRole || attributes.slice(1).some(attr => !absent(attr));
    if (!hadRole) host.setAttribute("role", "combobox");
    if (absent("aria-expanded")) host.setAttribute("aria-expanded", "true");
    if (absent("aria-controls")) host.setAttribute("aria-controls", box.id);
    if (absent("aria-autocomplete")) host.setAttribute("aria-autocomplete", "list");
    let live: HTMLElement | undefined;
    if (conflict) {
      live = document.createElement("div");
      live.setAttribute("role", "status");
      live.style.cssText = "all:initial!important;position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important";
      document.documentElement.append(live);
    }
    document.documentElement.append(box);
    const list: SuggestionList = { box, options, items, host, saved, live, active: 0 };
    pending = { edit, replacement: options[0], tip: box, list };
    setActive(list, 0);
    positionList(box, host);
  }

  function suggest(edit: Edit, replacement: string) {
    stopAuto();
    stopManual();
    clearPending();
    const tip = makeTip(edit.host, replacement);
    tip.setAttribute("data-umb-correction", "");
    pending = { edit, replacement, tip };
  }

  function autoCurrent(active: Auto) {
    return automatic === active && revision === active.revision && location.href === active.url &&
      document.hasFocus() && document.activeElement === active.host && allowed(active.host, true);
  }
  function scheduleAuto(host: HTMLElement, inputAt: number, interval: number, shortcut = false) {
    const active: Auto = { field: token(), host, revision, url: location.href, inputAt, interval };
    automatic = active;
    active.timer = window.setTimeout(() => {
      if (!autoCurrent(active)) return stopAuto(active);
      try {
        const port = active.port = chrome.runtime.connect({ name: "completion" });
        let stage: "admission" | "model" = "admission";
        port.onDisconnect.addListener(() => { stopAuto(active); });
        port.onMessage.addListener(async message => {
          if (!autoCurrent(active)) return stopAuto(active);
          if (message.notice || message.preview) {
            active.preview?.remove();
            const tip = active.preview = makeTip(host, message.notice || message.preview, "", message.preview ? active : undefined);
            tip.setAttribute(message.preview ? "data-umb-preview" : "data-umb-notice", "");
            if (message.notice) active.timer = window.setTimeout(() => stopAuto(active), 5000);
            return;
          }
          if (typeof message.result === "string") {
            if (!active.bound || !boundCurrent(active.bound, true)) return stopAuto(active);
            const suffix = await completionSuffix(active.bound.draft, message.result);
            if (automatic === active && !showInline(active.bound, suffix)) stopAuto(active);
            return;
          }
          if (stage === "admission") {
            if (typeof message?.delay !== "number" || !Number.isFinite(message.delay) ||
                message.delay < 0 || message.delay > 60000) return stopAuto(active);
            const kind = contextKind(message.context);
            if (!kind) return stopAuto(active);
            stage = "model";
            const wait = Math.max(0, message.delay - (performance.now() - active.inputAt));
            active.timer = window.setTimeout(() => {
              if (!autoCurrent(active)) return stopAuto(active);
              const draft = readDraft(active.host);
              if (!draft?.value.trim() || !caretAtEnd(active.host, draft.value)) {
                if (!shortcut) return stopAuto(active);
                active.preview = makeTip(host, message.unsupported, "");
                active.timer = window.setTimeout(() => stopAuto(active), 5000);
                return;
              }
              const context = captureContext(active.host, kind);
              const bound: Bound = { field: active.field, host: active.host, draft: draft.value, url: active.url,
                revision: active.revision, kind, context };
              if (!boundCurrent(bound, true)) return stopAuto(active);
              active.bound = bound;
              try { port.postMessage({ action: "generate", field: active.field, text: draft.value, context: context.text }); }
              catch { stopAuto(active); }
            }, wait);
            return;
          }
          if (typeof message?.prompt !== "string" || typeof message.model !== "string" || !active.bound ||
              !boundCurrent(active.bound, true)) return stopAuto(active);
          const api = (globalThis as { LanguageModel?: {
            availability(options: object): Promise<string>;
            create(options: object): Promise<{ prompt(text: string): Promise<string>; destroy(): void }>;
          } }).LanguageModel;
          if (!api) return stopAuto(active);
          const languages = [{ type: "text", languages: [message.model] }];
          const options = { expectedInputs: languages, expectedOutputs: languages };
          const controller = active.controller = new AbortController();
          try {
            if (await api.availability(options) !== "available" || !autoCurrent(active) ||
                !boundCurrent(active.bound, true)) return stopAuto(active);
            const session = await api.create({ ...options, signal: controller.signal });
            if (automatic !== active) return session.destroy();
            active.session = session;
            if (!autoCurrent(active) || !boundCurrent(active.bound, true)) return stopAuto(active);
            const result = await session.prompt(message.prompt);
            if (!autoCurrent(active) || !boundCurrent(active.bound, true)) return stopAuto(active);
            const bound = active.bound;
            try { session.destroy(); } catch { /* The prompt may already have ended the session. */ }
            active.session = undefined;
            const suffix = await completionSuffix(bound.draft, result);
            if (automatic === active && !showInline(bound, suffix)) stopAuto(active);
          } catch { stopAuto(active); }
        });
        port.postMessage({ action: shortcut ? "shortcut" : "auto", interval: active.interval, ignored });
      } catch { stopAuto(active); }
    }, shortcut ? 0 : 300);
  }
  function acceptInline() {
    const active = inline;
    if (!active || !visible(active.tip) || !boundCurrent(active.bound, true)) {
      removeInline();
      stopManual();
      return false;
    }
    const { host, draft } = active.bound;
    const currentDraft = readDraft(host);
    if (!currentDraft || (!(currentDraft.node instanceof Text) && currentDraft.node.maxLength >= 0 &&
        draft.length + active.result.length > currentDraft.node.maxLength)) {
      removeInline();
      stopManual();
      return false;
    }
    removeInline();
    stopManual();
    stopAuto();
    clearPending();
    select(currentDraft.node, draft.length, draft.length);
    internalInsert = true;
    try {
      if (!document.execCommand("insertText", false, active.result)) return false;
    } finally {
      internalInsert = false;
    }
    ignored = 0;
    undo = { host, node: currentDraft.node, start: draft.length, end: draft.length, snapshot: draft, boundary: false };
    return true;
  }

  window.addEventListener("input", async event => {
    if (internalInsert) return;
    const inputAt = event.timeStamp;
    const priorInput = previousInput;
    cancel();
    const last = undo;
    undo = undefined;
    if (!(event instanceof InputEvent) || !event.isTrusted ||
        !(event.target instanceof HTMLElement)) { previousInput = undefined; return; }
    const host = event.target;
    if (event.inputType !== "insertText" || event.isComposing ||
        (event.data !== null && event.data.length > 1)) {
      markContextUnsafe(host, event.inputType === "historyUndo" || event.inputType.startsWith("delete") ? 1 : 2);
    }
    if (event.isComposing) { previousInput = undefined; return; }
    if (event.inputType === "historyUndo" && last && current(last, true)) {
      previousInput = undefined;
      select(last.node, last.end, last.end);
      if (undoGesture && last.proof && host === last.host) {
        const word = last.snapshot.slice(last.start, last.end - 1).normalize("NFC");
        await chrome.runtime.sendMessage({ type: "correct", word, proof: last.proof }).catch(() => {});
      }
      return;
    }
    if (event.inputType !== "insertText" || !allowed(host, true)) { previousInput = undefined; return; }
    const interval = priorInput?.host === host ? Math.max(0, inputAt - priorInput.at) : 0;
    previousInput = { host, at: inputAt };
    if (event.data?.trim() && document.hasFocus()) scheduleAuto(host, inputAt, interval);
    if (event.data === " " && allowed(host)) await checkWord(host);
  }, true);

  const letterRun = /\p{L}[\p{L}\p{M}]*/gu;
  const terminator = /[.!?…]["'”»)\]]*\s+/g;
  const forbiddenChunk = /https?:\/\/|www\.|@|\d|[\\/]|\.[\p{L}]{2,}/iu;
  // Unsafe input can contaminate both its own word and the next request's previous word.
  const contextUnsafe = new WeakMap<HTMLElement, number>();
  function markContextUnsafe(host: HTMLElement, count = 2) {
    contextUnsafe.set(host, Math.max(contextUnsafe.get(host) ?? 0, count));
  }
  function scriptKind(token: string) {
    let latin = 0, cyrillic = 0, other = 0;
    for (const ch of token) {
      if (!/\p{L}/u.test(ch)) continue;
      if (/\p{Script=Latin}/u.test(ch)) latin++;
      else if (/\p{Script=Cyrillic}/u.test(ch)) cyrillic++;
      else other++;
    }
    if (other || (latin && cyrillic)) return "mixed";
    if (latin) return "latin";
    if (cyrillic) return "cyrillic";
    return "other";
  }
  function usableContextToken(token: string) {
    const nfc = token.normalize("NFC");
    if (!/^\p{L}{1,32}$/u.test(nfc)) return;
    const script = scriptKind(nfc);
    if (script !== "latin" && script !== "cyrillic") return;
    return nfc.toLowerCase();
  }
  // Bounded slice of the same field and sentence; matches the reference tokenizer,
  // skipping a partial leading chunk and abstaining when no complete word remains.
  function previousWord(value: string, start: number) {
    if (start <= 0) return;
    let from = Math.max(0, start - 512);
    if (from > 0 && !/\s/.test(value[from - 1])) {
      const cut = value.slice(from, start).search(/\s/);
      if (cut < 0) return;
      from += cut + 1;
    }
    let slice = value.slice(from, start);
    const newline = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf("\r"));
    if (newline >= 0) slice = slice.slice(newline + 1);
    let last = 0;
    terminator.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = terminator.exec(slice))) last = match.index + match[0].length;
    slice = slice.slice(last);
    let end = slice.length;
    while (end > 0 && /\s/.test(slice[end - 1])) end--;
    if (end === 0) return;
    let begin = end;
    while (begin > 0 && !/\s/.test(slice[begin - 1])) begin--;
    const chunk = slice.slice(begin, end);
    if (forbiddenChunk.test(chunk)) return;
    let token: string | undefined;
    for (const run of chunk.matchAll(letterRun)) token = run[0];
    if (!token) return;
    return usableContextToken(token);
  }

  async function checkWord(host: HTMLElement, shortcut?: KeyboardEvent) {
    const pos = position(host);
    if (!pos || pos.start !== pos.end) return;
    const { node, end } = pos;
    const value = text(node);
    const match = /(?:^|\s)([\p{L}\p{M}]{4,64})[ \u00a0]$/u.exec(value.slice(Math.max(0, end - 66), end));
    if (!match) return;
    const word = match[1].normalize("NFC");
    if (!/^\p{L}{4,32}$/u.test(word)) return;
    const start = end - match[1].length - 1;
    if (!boundary(host, node, value, start)) return;
    if (shortcut) {
      shortcut.preventDefault();
      shortcut.stopImmediatePropagation();
      cancel();
    }
    const unsafeContext = contextUnsafe.get(host) ?? 0;
    const allowContext = candidates && !shortcut && unsafeContext === 0;
    if (!shortcut && unsafeContext > 0) {
      if (unsafeContext === 1) contextUnsafe.delete(host);
      else contextUnsafe.set(host, unsafeContext - 1);
    }
    const prev = allowContext ? previousWord(value, start) : undefined;
    const edit: Edit = { host, node, start, end, snapshot: value };
    const request = revision;
    try {
      const message: Record<string, unknown> = { type: "correct", word, accent: shortcut ? true : undefined };
      if (prev) message.prev = prev;
      const response = await chrome.runtime.sendMessage(message);
      const raw: unknown[] = Array.isArray(response?.candidates) ? response.candidates : [];
      const baseline = typeof response?.replacement === "string" ? response.replacement : undefined;
      const keepBaseline = !!baseline && raw[0] === baseline;
      const list: string[] = [...new Set<string>(raw.filter((value): value is string =>
        typeof value === "string" && (/^\p{L}{4,32}$/u.test(value) || (keepBaseline && value === baseline))))].slice(0, 5);
      const replacement = baseline ?? (list.length ? list[0] : undefined);
      edit.proof = response?.proof;
      if (!replacement || request !== revision || !current(edit)) return;
      if (mode === "auto" && !response.manual) apply(edit, replacement);
      else if (list.length >= 2) suggestList(edit, list);
      else suggest(edit, replacement);
    } catch { /* The extension may have been reloaded. Leave the text alone. */ }
  }

  window.addEventListener("keydown", event => {
    if (!event.isTrusted) return;
    if (automatic?.pages && (event.key === "PageDown" || event.key === "PageUp")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const pages = automatic.pages;
      pages.scrollTop += (event.key === "PageDown" ? 1 : -1) * Math.max(20, pages.clientHeight - 24);
      return;
    }
    if (pending?.list && pending.tip.isConnected && !event.isComposing &&
        (event.key === "ArrowDown" || event.key === "ArrowUp") &&
        !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      setActive(pending.list, pending.list.active + (event.key === "ArrowDown" ? 1 : -1));
      return;
    }
    if (event.key === "Control" || event.key === "Shift") return;
    if (event.code === "Period" && event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey &&
        !event.repeat && !event.isComposing && !event.defaultPrevented && event.target instanceof HTMLElement &&
        allowed(event.target)) {
      void checkWord(event.target, event);
      return;
    }
    if (event.code === "Space" && event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey &&
        !event.isComposing && !event.defaultPrevented && !composing && event.target instanceof HTMLElement &&
        (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target.isContentEditable)) {
      if (event.repeat || pending || inline) return;
      const host = event.target;
      if (!allowed(host, true)) {
        const original = revision;
        chrome.runtime.sendMessage({ type: "unsupportedField" }).then(text => {
          if (typeof text !== "string" || original !== revision || document.activeElement !== host || !document.hasFocus()) return;
          unsupported?.remove();
          const tip = unsupported = makeTip(host, text, "");
          tip.setAttribute("data-umb-notice", "");
          window.setTimeout(() => tip.remove(), 3500);
        }).catch(() => {});
        return;
      }
      const active = automatic;
      if (active?.bound) {
        const bound = active.bound;
        if (!boundCurrent(bound, true)) return stopAuto(active);
        if (!active.preview?.hasAttribute("data-umb-preview") || !visible(active.preview) || active.submitted) return;
        const box = active.preview.getBoundingClientRect();
        if (box.top < 0 || box.left < 0 || box.bottom > innerHeight + 1 || box.right > innerWidth + 1 ||
            !active.pages || active.pages.scrollHeight > active.pages.scrollTop + active.pages.clientHeight + 1) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        active.pages = undefined;
        active.submitted = true;
        active.preview.remove();
        active.port?.postMessage({ action: "confirm", field: bound.field, text: bound.draft, context: bound.context.text });
        return;
      }
      // Let the page handle its own shortcut first. Only confirmation consumes it.
      const original = revision;
      window.setTimeout(() => {
        if (event.defaultPrevented || original !== revision || automatic?.bound || pending || !allowed(host, true)) return;
        cancel();
        scheduleAuto(host, performance.now(), 0, true);
      }, 0);
      return;
    }
    undoGesture = event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && event.code === "KeyZ";
    if (event.key.length !== 1 || event.ctrlKey || event.altKey || event.metaKey) previousInput = undefined;
    if (undo && !undoGesture && event.key !== "Control") undo.proof = undefined;
    const plainTab = event.key === "Tab" && !event.defaultPrevented && !event.isComposing &&
      !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
    if (inline && automatic?.bound === inline.bound && visible(inline.tip) &&
        (event.key === "Escape" || (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey))) {
      ignored = Math.min(4, ignored + 1);
    }
    if (inline && plainTab && acceptInline()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (pending && plainTab && pending.tip.isConnected && apply(pending.edit, pending.replacement)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else cancel();
  }, true);
  window.addEventListener("keyup", () => { undoGesture = false; }, true);
  window.addEventListener("compositionstart", event => {
    if (event.target instanceof HTMLElement) markContextUnsafe(event.target);
    undo = undefined; composing = true; cancel(true);
  }, true);
  window.addEventListener("compositionend", event => {
    if (event.target instanceof HTMLElement) markContextUnsafe(event.target);
    composing = false; cancel(true);
  }, true);
  window.addEventListener("blur", () => {
    if (undo) undo.proof = undefined;
    undo = undefined;
    if (!document.hasFocus()) {
      clearPending();
      stopAuto();
      previousInput = undefined;
      if (manual && inline) stopManual();
      else if (manual) manual.suspended = true;
      return;
    }
    cancel(true);
  }, true);
  window.addEventListener("focus", () => {
    const active = manual;
    if (!active) return;
    active.suspended = false;
    if (!boundCurrent(active, true)) return stopManual();
    if (active.result !== undefined && !inline && !showInline(active, active.result)) stopManual();
  }, true);
  for (const name of ["pointerdown", "paste", "drop", "scroll", "resize", "pagehide"]) {
    window.addEventListener(name, event => {
      if ((name === "paste" || name === "drop") && event.target instanceof HTMLElement) markContextUnsafe(event.target);
      // Chrome scrolls a wrapped textarea to the caret just after input.
      if (name === "scroll" && automatic && !automatic.bound && event.target === automatic.host) return;
      if (undo) undo.proof = undefined;
      if (name === "pagehide") undo = undefined;
      cancel(true);
    }, true);
  }
  document.addEventListener("selectionchange", () => {
    if (pending && !current(pending.edit)) cancel();
    if (manual && document.hasFocus() && !boundCurrent(manual, true)) stopManual();
    if (automatic?.bound && !boundCurrent(automatic.bound, true)) stopAuto();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancel(true); });
})();
