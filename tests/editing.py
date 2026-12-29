"""Exercise the unpacked content script on intercepted HTTPS pages."""

import asyncio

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
    print("P2: excluded inputs, disabled after reload and preference-only storage", flush=True)

    async def candidates_setting(value):
        await options.wait_for_function("() => !document.querySelector('#candidates').disabled")
        if value:
            await options.check("#candidates")
        else:
            await options.uncheck("#candidates")
        await options.wait_for_function(
            "async value => (await chrome.storage.local.get('candidates')).candidates === value",
            arg=value,
        )
        await page.bring_to_front()
        await page.wait_for_timeout(100)

    await mode("tab")
    await candidates_setting(True)
    assert await options.locator("#candidates").is_checked()
    for preset, expected in [("pair", "en,ru"), ("all", "en,ru,de,fr,es,it")]:
        await options.click("#dictionaries-" + preset)
        await options.wait_for_function(
            "async v => (await chrome.storage.local.get('dictionaries')).dictionaries === v",
            arg=expected,
        )
        result = await options.evaluate("chrome.runtime.sendMessage({type:'correct',word:'coffe'})")
        assert result == ("coffee" if preset == "pair" else None), result
        await page.bring_to_front()
        await a.fill("")
        await a.focus()
        await page.keyboard.type("coffe ")
        if preset == "pair":
            await page.locator("[data-umb-correction]").wait_for()
            await page.keyboard.press("Tab")
            assert await a.input_value() == "coffee "
            await page.keyboard.press("Control+z")
            assert await a.input_value() == "coffe "
        else:
            await page.wait_for_timeout(150)
            assert await page.locator("[data-umb-correction]").count() == 0
            assert await a.input_value() == "coffe "
    box = page.locator("[role=listbox]")
    attribute_names = ["role", "aria-expanded", "aria-controls", "aria-activedescendant", "aria-autocomplete"]

    await a.fill("")
    await a.focus()
    await page.keyboard.type("helo ")
    await box.wait_for()
    assert await box.get_attribute("role") == "listbox"
    assert await box.get_attribute("aria-label") == "Варианты исправления"
    keys = box.locator("[aria-hidden=true]")
    assert await keys.inner_text() == "↑ ↓ · Tab ✓ · Esc ×"
    assert await keys.evaluate("e => getComputedStyle(e).pointerEvents") == "none"
    items = box.locator("[role=option]")
    count = await items.count()
    assert count == 5, count
    texts = await items.all_text_contents()
    assert texts[:2] == ["hello", "belo"], texts
    ids = [await items.nth(i).get_attribute("id") for i in range(count)]
    assert all(ids) and len(set(ids)) == count
    assert await a.get_attribute("role") == "combobox"
    assert await a.get_attribute("aria-expanded") == "true"
    assert await a.get_attribute("aria-controls") == await box.get_attribute("id")
    assert await a.get_attribute("aria-autocomplete") == "list"
    assert await a.get_attribute("aria-activedescendant") == ids[0]
    assert await items.nth(0).get_attribute("aria-selected") == "true"
    for i in range(1, count):
        assert await items.nth(i).get_attribute("aria-selected") is None
    assert await box.evaluate("e => getComputedStyle(e).pointerEvents") == "none"
    for i in range(count):
        assert await items.nth(i).evaluate("e => getComputedStyle(e).pointerEvents") == "none"
    assert await page.evaluate("""() => {
        const option = document.querySelector("[role=option]");
        const rect = option.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return hit !== option && !option.contains(hit);
    }""") is True
    assert await a.evaluate("e => [e.selectionStart, e.selectionEnd, document.activeElement === e]") == [5, 5, True]
    await page.keyboard.press("ArrowDown")
    assert await a.get_attribute("aria-activedescendant") == ids[1]
    assert await items.nth(1).get_attribute("aria-selected") == "true"
    assert await items.nth(0).get_attribute("aria-selected") is None
    for _ in range(10):
        await page.keyboard.press("ArrowDown")
    assert await a.get_attribute("aria-activedescendant") == ids[-1]
    await page.keyboard.press("ArrowUp")
    assert await a.get_attribute("aria-activedescendant") == ids[-2]
    assert await a.evaluate("e => [e.selectionStart, e.selectionEnd]") == [5, 5]
    await page.evaluate("""() => {
        window.escapePrevented = null;
        window.addEventListener("keydown", event => {
            if (event.key === "Escape") window.escapePrevented = event.defaultPrevented;
        }, { once: true });
    }""")
    await page.keyboard.press("Escape")
    await box.wait_for(state="detached")
    assert await page.evaluate("window.escapePrevented") is False
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr
    await page.keyboard.press("Tab")
    assert await page.evaluate("document.activeElement.id") == "b"
    await a.focus()

    await a.fill("")
    await page.keyboard.type("helo ")
    await box.wait_for()
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Tab")
    assert await a.input_value() == "belo "
    assert await a.evaluate("e => [e.selectionStart, e.selectionEnd]") == [5, 5]
    assert await box.count() == 0
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr
    await page.keyboard.press("Control+z")
    assert await a.input_value() == "helo "

    await a.fill("")
    await page.keyboard.insert_text("maaña")
    await page.keyboard.press("Space")
    await box.wait_for()
    items = box.locator("[role=option]")
    assert await items.count() >= 2
    assert await items.nth(0).text_content() == "amaña"
    assert await a.get_attribute("aria-activedescendant") == await items.nth(0).get_attribute("id")
    await page.keyboard.press("Escape")
    await box.wait_for(state="detached")
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr

    await a.fill("")
    await page.keyboard.type("conpuetr ")
    single = page.locator("html > div[data-umb-correction]:not([role=listbox])")
    await single.wait_for()
    assert await box.count() == 0
    await page.keyboard.press("Tab")
    assert await a.input_value() == "computer "
    await page.keyboard.press("Control+z")
    assert await a.input_value() == "conpuetr "

    await a.fill("")
    await a.evaluate("e => e.maxLength = 5")
    await page.keyboard.type("helo ")
    await box.wait_for()
    await page.keyboard.press("Tab")
    await page.wait_for_timeout(120)
    assert await a.input_value() == "helo "
    assert await box.count() == 0
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr
    await a.evaluate("e => e.removeAttribute('maxlength')")

    await a.fill("")
    await page.keyboard.type("helo ")
    await box.wait_for()
    await page.evaluate("""() => {
        window.tabPrevented = null;
        window.addEventListener("keydown", event => {
            if (event.key === "Tab") window.tabPrevented = event.defaultPrevented;
        });
    }""")
    await page.keyboard.press("Shift+Tab")
    await box.wait_for(state="detached")
    assert await page.evaluate("window.tabPrevented") is False
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr

    for name in ["pointerdown", "paste", "drop", "scroll", "resize"]:
        await a.fill("")
        await a.focus()
        await page.keyboard.type("helo ")
        await box.wait_for()
        await page.evaluate("name => window.dispatchEvent(new Event(name))", name)
        await box.wait_for(state="detached")
        for attr in attribute_names:
            assert await a.get_attribute(attr) is None, (name, attr)

    await a.fill("")
    await page.keyboard.type("helo ")
    await box.wait_for()
    await a.dispatch_event("compositionstart")
    await box.wait_for(state="detached")
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr
    await a.dispatch_event("compositionend")

    await a.fill("")
    await page.keyboard.type("helo ")
    await box.wait_for()
    await a.evaluate("e => e.setSelectionRange(0, 0)")
    await box.wait_for(state="detached")
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr

    await a.fill("")
    await a.focus()
    await page.keyboard.type("helo ")
    await box.wait_for()
    await page.locator("button").focus()
    await box.wait_for(state="detached")
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr

    await a.fill("")
    await a.focus()
    await page.keyboard.type("helo ")
    await box.wait_for()
    await options.evaluate("chrome.storage.local.set({candidates: false})")
    await box.wait_for(state="detached")
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr
    assert not await options.locator("#candidates").is_checked()
    await options.evaluate("chrome.storage.local.set({candidates: true})")
    await options.wait_for_function("() => document.querySelector('#candidates').checked")
    await page.bring_to_front()

    await page.evaluate("""() => {
        const field = document.createElement("input");
        field.id = "conflict";
        field.setAttribute("role", "textbox");
        field.setAttribute("aria-label", "page field");
        field.setAttribute("aria-expanded", "false");
        field.setAttribute("aria-controls", "page-list");
        field.setAttribute("aria-activedescendant", "page-option");
        field.setAttribute("aria-autocomplete", "both");
        document.body.append(field);
    }""")
    conflict = page.locator("#conflict")
    await conflict.focus()
    await page.keyboard.type("helo ")
    await box.wait_for()
    assert await conflict.get_attribute("role") == "textbox"
    assert await conflict.get_attribute("aria-expanded") == "false"
    assert await conflict.get_attribute("aria-controls") == "page-list"
    assert await conflict.get_attribute("aria-activedescendant") == "page-option"
    assert await conflict.get_attribute("aria-autocomplete") == "both"
    live = page.locator("html > div[role=status]")
    await live.wait_for()
    assert await live.text_content() == "hello"
    await page.keyboard.press("ArrowDown")
    assert await live.text_content() == "belo"
    await page.keyboard.press("Escape")
    await box.wait_for(state="detached")
    await live.wait_for(state="detached")
    assert await conflict.get_attribute("role") == "textbox"
    assert await conflict.get_attribute("aria-expanded") == "false"
    assert await conflict.get_attribute("aria-controls") == "page-list"
    assert await conflict.get_attribute("aria-activedescendant") == "page-option"
    assert await conflict.get_attribute("aria-autocomplete") == "both"

    labels = {
        "en": "Spelling suggestions",
        "ru": "Варианты исправления",
        "de": "Korrekturvorschläge",
        "fr": "Suggestions de correction",
        "es": "Sugerencias de corrección",
        "it": "Suggerimenti di correzione",
    }
    for code, label in labels.items():
        await options.evaluate("code => chrome.storage.local.set({language: code})", code)
        await page.wait_for_timeout(50)
        await page.bring_to_front()
        await a.fill("")
        await a.focus()
        await page.keyboard.type("helo ")
        await box.wait_for()
        assert await box.get_attribute("aria-label") == label, (
            code,
            await box.get_attribute("aria-label"),
        )
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
    await options.evaluate("chrome.storage.local.set({language: 'ru'})")
    await page.wait_for_timeout(50)
    await page.bring_to_front()

    await page.set_viewport_size({"width": 320, "height": 600})
    await a.fill("")
    await a.focus()
    await page.keyboard.type("helo ")
    await box.wait_for()
    bounds = await box.bounding_box()
    assert bounds and bounds["x"] >= 0 and bounds["y"] >= 0
    assert bounds["x"] + bounds["width"] <= 321 and bounds["y"] + bounds["height"] <= 601, bounds
    assert await box.locator("[role=option]").count() == 5
    await page.keyboard.press("Escape")
    await box.wait_for(state="detached")
    await page.set_viewport_size({"width": 1280, "height": 720})

    async def reset_field(selector):
        field = page.locator(selector)
        if selector == "#d":
            await field.evaluate("""e => {
                e.textContent = '';
                e.focus();
                const range = document.createRange();
                range.selectNodeContents(e);
                range.collapse(false);
                const selection = getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
            }""")
        else:
            await field.fill("")
            await field.focus()

    async def field_state(selector):
        return await page.locator(selector).evaluate("""e => e.isContentEditable ?
            [e.textContent.replaceAll('\u00a0',' '),getSelection().anchorOffset,getSelection().focusOffset] :
            [e.value,e.selectionStart,e.selectionEnd]""")

    async def type_space(selector, word):
        await reset_field(selector)
        await page.keyboard.type(word)
        await page.keyboard.press("Space")

    # Short-baseline regression: candidates off and on both default to usa.
    await candidates_setting(False)
    assert not await options.locator("#candidates").is_checked()
    await type_space("#a", "usaa")
    single = page.locator("html > div[data-umb-correction]:not([role=listbox])")
    await single.wait_for()
    assert await box.count() == 0
    await page.keyboard.press("Tab")
    assert await a.input_value() == "usa "
    await page.keyboard.press("Control+z")
    assert await a.input_value() == "usaa "

    await candidates_setting(True)
    await type_space("#a", "usaa")
    await box.wait_for()
    items = box.locator("[role=option]")
    assert await items.all_text_contents() == ["usa", "usaba", "usad", "usada", "usai"]
    assert await items.nth(0).get_attribute("aria-selected") == "true"
    assert await a.get_attribute("aria-activedescendant") == await items.nth(0).get_attribute("id")
    assert await a.evaluate("e => [e.selectionStart, e.selectionEnd]") == [5, 5]
    await page.keyboard.press("Tab")
    assert await a.input_value() == "usa "
    await page.keyboard.press("Control+z")
    assert await a.input_value() == "usaa "

    await type_space("#a", "usaa")
    await box.wait_for()
    items = box.locator("[role=option]")
    await page.keyboard.press("ArrowDown")
    assert await items.nth(1).get_attribute("aria-selected") == "true"
    assert await a.get_attribute("aria-activedescendant") == await items.nth(1).get_attribute("id")
    await page.keyboard.press("Tab")
    assert await a.input_value() == "usaba "
    await page.keyboard.press("Control+z")
    assert await a.input_value() == "usaa "

    await type_space("#a", "usaa")
    await box.wait_for()
    await page.keyboard.press("Escape")
    await box.wait_for(state="detached")
    assert await a.input_value() == "usaa "
    for attr in attribute_names:
        assert await a.get_attribute(attr) is None, attr
    await page.keyboard.press("Tab")
    assert await page.evaluate("document.activeElement.id") == "b"
    await a.focus()

    for selector, expected in [("#b", "textarea"), ("#d", "contenteditable")]:
        await type_space(selector, "usaa")
        await box.wait_for()
        items = box.locator("[role=option]")
        assert (await items.all_text_contents())[0] == "usa", selector
        assert await items.nth(0).get_attribute("aria-selected") == "true", selector
        await page.keyboard.press("Tab")
        assert (await field_state(selector)) == ["usa ", 4, 4], selector
        await page.keyboard.press("Control+z")
        assert (await field_state(selector)) == ["usaa ", 5, 5], selector

    # Short baseline plus exactly one alternative.
    await type_space("#a", "oooh")
    await box.wait_for()
    items = box.locator("[role=option]")
    assert await items.all_text_contents() == ["ooh", "pooh"]
    assert await items.nth(0).get_attribute("aria-selected") == "true"
    await page.keyboard.press("ArrowDown")
    assert await items.nth(1).get_attribute("aria-selected") == "true"
    await page.keyboard.press("Escape")
    await box.wait_for(state="detached")
    assert await a.input_value() == "oooh "
    await type_space("#a", "oooh")
    await box.wait_for()
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Tab")
    assert await a.input_value() == "pooh "
    await page.keyboard.press("Control+z")
    assert await a.input_value() == "oooh "
    await type_space("#a", "oooh")
    await box.wait_for()
    await page.keyboard.press("Tab")
    assert await a.input_value() == "ooh "

    await candidates_setting(False)
    await type_space("#a", "oooh")
    await single.wait_for()
    await page.keyboard.press("Tab")
    assert await a.input_value() == "ooh "
    await page.keyboard.press("Control+z")
    assert await a.input_value() == "oooh "
    await candidates_setting(True)

    # Ordinary longer words keep their existing list/default behavior.
    await type_space("#a", "helo")
    await box.wait_for()
    items = box.locator("[role=option]")
    assert await items.nth(0).text_content() == "hello"
    assert await items.nth(0).get_attribute("aria-selected") == "true"
    await page.keyboard.press("Tab")
    assert await a.input_value() == "hello "
    await page.keyboard.press("Control+z")
    assert await a.input_value() == "helo "

    # Three-letter input still cannot trigger ordinary correction.
    await reset_field("#a")
    await page.keyboard.type("usa")
    await page.keyboard.press("Space")
    await page.wait_for_timeout(250)
    assert await a.input_value() == "usa "
    assert await page.locator("[data-umb-correction]").count() == 0

    # Delayed replies are discarded after Escape or a field change.
    worker = next(iter(ctx.service_workers), None) or await ctx.wait_for_event("serviceworker", timeout=5000)

    async def busy_worker():
        return asyncio.create_task(worker.evaluate("""() => new Promise(resolve => {
            const end = performance.now() + 700;
            while (performance.now() < end) {}
            resolve(true);
        })"""))

    await reset_field("#a")
    busy = await busy_worker()
    await asyncio.sleep(0.06)
    await page.keyboard.type("usaa")
    await page.keyboard.press("Space")
    await page.keyboard.press("Escape")
    await busy
    await page.wait_for_timeout(450)
    assert await a.input_value() == "usaa "
    assert await page.locator("[data-umb-correction]").count() == 0

    await reset_field("#a")
    busy = await busy_worker()
    await asyncio.sleep(0.06)
    await page.keyboard.type("usaa")
    await page.keyboard.press("Space")
    await a.evaluate("e => e.value = 'usaa x'")
    await busy
    await page.wait_for_timeout(450)
    assert await a.input_value() == "usaa x"
    assert await page.locator("[data-umb-correction]").count() == 0
    await reset_field("#a")
    print("P20.3: short-baseline default/list/Tab/undo/arrows/Escape, fields, auto, stale and disabled", flush=True)

    await mode("auto")
    await a.fill("")
    await a.focus()
    await page.keyboard.type("hlelo ")
    await page.wait_for_function("document.querySelector('#a').value === 'hello '")
    assert await box.count() == 0
    await page.keyboard.press("Control+z")
    await a.fill("")
    await page.keyboard.type("helo ")
    await box.wait_for()
    assert await a.input_value() == "helo "
    await page.keyboard.press("Escape")
    await box.wait_for(state="detached")
    await a.fill("")
    await page.keyboard.type("usaa ")
    await box.wait_for()
    items = box.locator("[role=option]")
    assert await items.nth(0).text_content() == "usa"
    assert await items.nth(0).get_attribute("aria-selected") == "true"
    assert await a.input_value() == "usaa "
    await page.keyboard.press("Tab")
    assert await a.input_value() == "usa "
    await page.keyboard.press("Control+z")
    assert await a.input_value() == "usaa "
    await mode("tab")
    await a.fill("")
    await a.focus()
    print("P20.3: candidate listbox, keys, ARIA restore, IME, blur, settings, locale and auto path", flush=True)
    await page.close()
