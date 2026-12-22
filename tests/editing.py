"""Exercise the unpacked content script on intercepted HTTPS pages."""

async def check_editing(ctx, options, stop_worker):
    page = await ctx.new_page()
    page.set_default_timeout(4000)
    await page.route("https://typing.test/**", lambda route: route.fulfill(
        content_type="text/html", body="""<!doctype html><meta charset=utf-8>
        <input id=a><textarea id=b></textarea>
        <input id=c oninput="this.value=this.value">
        <div id=d contenteditable><b>👋 é&nbsp;</b></div><button>Next</button>"""))
    await page.goto("https://typing.test/edit")
    await page.bring_to_front()
    key = page.keyboard.press
    tip = "html > div"
    assert await options.input_value("#typing") == "tab"

    async def mode(name):
        await options.select_option("#typing", name)
        await options.wait_for_function("async name => (await chrome.storage.local.get('mode')).mode === name", arg=name)
        await page.bring_to_front()

    for field in ["#a", "#b", "#c", "#d"]:
        el = page.locator(field)
        await el.focus()
        await key("End")
        await page.keyboard.type("ghbdtn ")
        await page.wait_for_selector(tip)
        await key("Tab")
        state = """e => e.isContentEditable ?
            [e.textContent.replaceAll('\u00a0',' '),getSelection().anchorOffset,getSelection().focusOffset] :
            [e.value,e.selectionStart,e.selectionEnd]"""
        prefix = "👋 é " if field == "#d" else ""
        end = 7 + len(prefix.encode("utf-16-le")) // 2
        assert (actual := await el.evaluate(state)) == [prefix+"привет ", end, end], (field, actual)
        await key("Control+z")
        assert (actual := await el.evaluate(state)) == [prefix+"ghbdtn ", end, end], (field, actual)
        await key("x")
        assert (await el.evaluate(state))[0] == prefix+"ghbdtn x"
    print("P2: Tab, native undo and caret in four editors", flush=True)

    rich = page.locator("#d")
    await rich.evaluate("e => e.innerHTML = '<b></b>'")
    await rich.focus()
    await page.keyboard.type("ghbdtn ")
    await page.wait_for_selector(tip)
    await rich.evaluate("e => e.prepend(document.createTextNode('abc'))")
    await key("Tab")
    assert (await rich.text_content()).replace("\u00a0", " ") == "abcghbdtn "

    a = page.locator("#a")
    await a.fill("")
    await page.keyboard.type("hlelo ")
    await page.wait_for_selector(tip)
    await key("Escape")
    await key("Tab")
    assert await page.evaluate("document.activeElement.id") == "b"
    await a.fill("")
    await page.keyboard.type("hlelo ")
    await page.wait_for_selector(tip)
    await a.evaluate("e => e.setSelectionRange(0, 3, 'backward')")
    await key("Tab")
    assert await a.input_value() == "hlelo "
    await a.fill("before ")
    await page.keyboard.type("ghbdtn ")
    await page.wait_for_selector(tip)
    await a.evaluate("e => e.value = 'AFTER  ghbdtn '")
    await key("Tab")
    assert await a.input_value() == "AFTER  ghbdtn "
    await mode("auto")
    await a.fill("")
    await page.keyboard.type("hlelo ")
    await page.wait_for_function("document.querySelector('#a').value === 'hello '")
    await key("Control+z")
    assert await a.input_value() == "hlelo "
    await stop_worker()
    await a.fill("")
    await page.keyboard.insert_text("руддщ")
    await key("Space")
    await page.wait_for_function("document.querySelector('#a').value === 'hello '")
    for bad, good in [("првиет","привет"), ("клавитура","клавиатура"), ("Fensetr","Fenster"), ("bnojour","bonjour"),
                      ("maañna","mañana")]:
        await a.fill("")
        await page.keyboard.insert_text(bad)
        await key("Space")
        await page.wait_for_function("word => document.querySelector('#a').value === word+' '", arg=good)
        await key("Control+z")
        assert await a.input_value() == bad+" "
    for bad, good in [("ciaao", "ciao"), ("boon", None), ("cmopuetr", "computer"), ("conpuetr", "computer")]:
        await a.fill("")
        await page.keyboard.type(bad + " ")
        if good is None:
            await page.wait_for_timeout(200)
            assert not await page.locator(tip).count()
            continue
        await page.wait_for_selector(tip)
        assert await a.input_value() == bad + " "
        await key("Tab")
        assert await a.input_value() == good + " "
        assert await a.evaluate("e => e.selectionStart") == len(good) + 1
        await key("Control+z")
        assert await a.input_value() == bad + " "
    for plain, accented in [("deja", "déjà"), ("telephone", "téléphone"), ("cafe", "café"), ("елочка", "ёлочка"), ("schon", "schön"),
                            ("manana", "mañana"), ("ecole", "école"), ("citta", "città")]:
        await a.fill(plain)
        await key("Space")
        if plain not in ("ecole", "citta"):
            await page.wait_for_timeout(200)
            if plain not in ("deja", "telephone"):
                assert not await page.locator(tip).count()
            await key("Control+Shift+Period")
        await page.wait_for_selector(tip)
        assert await a.input_value() == plain + " "
        await key("Tab")
        assert await a.input_value() == accented + " "
        await key("Control+z")
        assert await a.input_value() == plain + " "
    await a.fill("telefono ")
    await key("Control+Shift+Period")
    await page.wait_for_timeout(200)
    assert not await page.locator(tip).count()
    await a.fill("e\u0301cloe")
    await key("Space")
    await page.wait_for_function("document.querySelector('#a').value === 'école '")
    await key("Control+z")
    assert await a.input_value() == "e\u0301cloe "
    assert await a.evaluate("e => e.selectionStart") == 7
    for bad, good in [("спосибо", "спасибо"), ("bautifl", "beautiful"), ("прздик", "праздник")]:
        await a.fill(bad)
        await key("Space")
        await page.wait_for_selector(tip)
        assert await a.input_value() == bad + " "
        await key("Tab")
        assert await a.input_value() == good + " "
    for word in ["yeet", "digga", "helo", "moeto", "neesto", "mlaie"]:
        await a.fill("")
        await page.keyboard.type(word + " ")
        await page.wait_for_selector(tip)
        assert await a.input_value() == word + " "
        await key("Escape")
    samples = []
    for _ in range(25):
        await a.fill("conpuetr")
        await a.evaluate("""e => {
            window.elapsed = new Promise(resolve => {
                e.addEventListener("input", event => {
                    const observer = new MutationObserver(() => {
                        if (!document.querySelector("[data-umb-correction]")) return;
                        observer.disconnect();
                        requestAnimationFrame(() => resolve(performance.now() - event.timeStamp));
                    });
                    observer.observe(document.documentElement, { childList: true });
                }, {once: true});
            });
        }""")
        await key("Space")
        await page.wait_for_selector(tip)
        samples.append(await page.evaluate("window.elapsed"))
        await key("Escape")
    print("P14: warm suggestion median/p95 ms", sorted(samples)[12], sorted(samples)[23], flush=True)
    await a.evaluate("e => e.maxLength = 5")
    await a.fill("")
    await page.keyboard.type("helo ")
    await page.wait_for_timeout(150)
    assert await a.input_value() == "helo "
    await a.evaluate("e => e.removeAttribute('maxlength')")
    await a.fill("before ")
    await a.evaluate("""e => { e.oninput = event => {
        if (event.data === ' ') { e.oninput = null; e.value = 'AFTER  ghbdtn '; }
    }}""")
    await page.keyboard.type("ghbdtn ")
    await page.wait_for_timeout(150)
    assert await a.input_value() == "AFTER  ghbdtn "
    await a.fill("")
    await page.keyboard.insert_text("ghbdtn ")
    await page.wait_for_timeout(150)
    assert await a.input_value() == "ghbdtn "
    await a.fill("")
    ime = await ctx.new_cdp_session(page)
    await ime.send("Input.imeSetComposition", {"text": "cmopuetr ", "selectionStart": 9, "selectionEnd": 9})
    await page.wait_for_timeout(200)
    assert await a.input_value() == "cmopuetr "
    assert not await page.locator(tip).count()
    await ime.send("Input.insertText", {"text": "cmopuetr "})
    await ime.detach()
    await a.fill("")
    await a.dispatch_event("compositionstart")
    await page.keyboard.type("ghbdtn ")
    await a.dispatch_event("compositionend")
    await page.wait_for_timeout(150)
    assert await a.input_value() == "ghbdtn "
    print("P2: Escape, normal Tab, backward selection, automatic, reverse layout, bulk insert and composition guard", flush=True)

    for attrs in ["type=password", "autocomplete=one-time-code", "name=pin", "name=iban",
                  "autocomplete=cc-number", "type=email", "type=tel", "class=cm-editor",
                  "class=xterm", "aria-label=wallet", "placeholder=recovery"]:
        await page.evaluate("attrs => document.body.innerHTML = '<input '+attrs+'>'", attrs)
        await page.locator("input").focus()
        await page.keyboard.type("ghbdtn ")
        await page.wait_for_timeout(100)
        assert (await page.locator("input").input_value()).rstrip() == "ghbdtn", attrs
    await page.evaluate("document.body.innerHTML = '<h1>Restore wallet</h1><input>'")
    await page.locator("input").focus()
    await page.keyboard.type("ghbdtn ")
    await page.wait_for_timeout(150)
    assert await page.locator("input").input_value() == "ghbdtn "
    await mode("off")
    await page.reload()
    await a.focus()
    await page.keyboard.type("ghbdtn ")
    await page.wait_for_timeout(150)
    assert await a.input_value() == "ghbdtn "
    assert set(await options.evaluate("chrome.storage.local.get(null)")) <= {"mode","seconds","automatic","warnings","language"}
    await page.close()
    print("P2: excluded inputs, disabled after reload and preference-only storage", flush=True)
