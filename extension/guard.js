(() => {
  let edited = false;
  let since = performance.now();
  document.addEventListener("visibilitychange", () => { since = performance.now(); }, true);
  for (const event of ["beforeinput", "input", "change", "compositionstart", "paste", "drop"]) {
    window.addEventListener(event, () => { edited = true; }, true);
  }
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message !== "idle") return;
    const uncertain = edited || !document.hidden || document.readyState !== "complete" ||
      document.designMode === "on" || window.frames.length ||
      document.querySelector("iframe,frame,embed,object,form,input,textarea,select,[contenteditable],[role~=textbox i],[role~=combobox i],audio,video,canvas");
    if (uncertain) return reply(null);
    const tree = document.createTreeWalker(document, NodeFilter.SHOW_ELEMENT);
    while (tree.nextNode()) {
      if (chrome.dom.openOrClosedShadowRoot(tree.currentNode)) return reply(null);
    }
    reply(performance.now() - since);
  });
})();
