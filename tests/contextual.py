"""P20.3 contextual manual candidate order in isolated offline Chrome."""

import asyncio
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from sessions import BASE, launch
from vault import stop_worker, vault

HTML = "<input id=a><textarea id=b></textarea><div id=d contenteditable></div>"


async def run(root, pw):
    shutil.copytree("dist", root / "extension")
    ctx, _, options = await launch(pw, root)
    try:
        await ctx.set_offline(True)
        requests = []
        ctx.on("request", lambda request: requests.append(request.url))
        await options.evaluate("chrome.storage.local.set({candidates:true, mode:'tab'})")
        await options.wait_for_function(
            "async () => { const s = await chrome.storage.local.get(['candidates','mode']); return s.candidates === true && s.mode === 'tab'; }"
        )
        page = await ctx.new_page()
        page.set_default_timeout(4000)
        await page.goto(BASE + "context")
        await page.evaluate("html => { document.body.innerHTML = html; }", HTML)
        await page.bring_to_front()
        box = page.locator("[role=listbox]")
        attributes = ["role", "aria-expanded", "aria-controls", "aria-activedescendant", "aria-autocomplete"]

        async def set_option(selector, value):
            await options.select_option(selector, value)
            await options.wait_for_function(
                "async ([k,v]) => (await chrome.storage.local.get(k))[k] === v",
                arg=[selector, value],
            )

        async def set_pref(key, value):
            await options.evaluate("([k,v]) => chrome.storage.local.set({[k]:v})", [key, value])
            await options.wait_for_function(
                "async ([k,v]) => (await chrome.storage.local.get(k))[k] === v",
                arg=[key, value],
            )

        async def reset(selector):
            await page.evaluate(
                """sel => {
                const e = document.querySelector(sel);
                if (e.isContentEditable) {
                    e.textContent = '';
                    e.focus();
                    const range = document.createRange();
                    range.selectNodeContents(e);
                    range.collapse(false);
                    const selection = getSelection();
                    selection.removeAllRanges();
                    selection.addRange(range);
                } else {
                    e.value = '';
                    e.focus();
                }
            }""",
                selector,
            )

        async def state(selector):
            return await page.locator(selector).evaluate(
                """e => e.isContentEditable
                ? [e.textContent.replaceAll('\\u00a0',' '), getSelection().anchorOffset, getSelection().focusOffset]
                : [e.value, e.selectionStart, e.selectionEnd]"""
            )

        async def type_pair(selector, prev, word):
            await reset(selector)
            if prev:
                await page.keyboard.type(prev + " ")
                await page.wait_for_timeout(60)
                if await page.locator("[data-umb-correction]").count():
                    await page.keyboard.press("Escape")
                    await page.locator("[data-umb-correction]").wait_for(state="detached")
                await page.wait_for_timeout(40)
            await page.keyboard.type(word)
            await page.keyboard.press("Space")

        async def context_list(selector, prev, word, expected_first, expected_options=None, attempts=25):
            last = None
            for _ in range(attempts):
                await type_pair(selector, prev, word)
                try:
                    await box.wait_for(timeout=1500)
                except Exception:
                    last = await page.locator("[data-umb-correction]").all_text_contents()
                    await page.wait_for_timeout(120)
                    continue
                values = await box.locator("[role=option]").all_text_contents()
                if values and values[0] == expected_first:
                    if expected_options is not None:
                        assert values == expected_options, (selector, word, values)
                    return values
                last = values
                await page.keyboard.press("Escape")
                await box.wait_for(state="detached")
                await page.wait_for_timeout(120)
            raise AssertionError((selector, prev, word, expected_first, last))

        async def expect_no_correction(selector, prev, word):
            await type_pair(selector, prev, word)
            await page.wait_for_timeout(350)
            assert await page.locator("[data-umb-correction]").count() == 0, await state(selector)

        # German gain in an input: waits for the lazy per-worker table load when needed.
        german = await context_list(
            "#a", "du", "kanns", "kannst",
            ["kannst", "banns", "kanas", "kanes", "kann"],
        )
        assert await state("#a") == ["du kanns ", 9, 9]
        await page.keyboard.press("ArrowDown")
        options_ids = await box.locator("[role=option]").evaluate_all("xs => xs.map(x => x.id)")
        assert await page.get_attribute("#a", "aria-activedescendant") == options_ids[1]
        await page.keyboard.press("Tab")
        assert await state("#a") == ["du banns ", 9, 9]
        await page.keyboard.press("Control+z")
        assert await state("#a") == ["du kanns ", 9, 9]
        await context_list("#a", "du", "kanns", "kannst", german)
        await page.keyboard.press("Tab")
        assert await state("#a") == ["du kannst ", 10, 10]
        await page.keyboard.press("Control+z")
        assert await state("#a") == ["du kanns ", 9, 9]
        await context_list("#a", "du", "kanns", "kannst")
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        assert await state("#a") == ["du kanns ", 9, 9]
        for attr in attributes:
            assert await page.get_attribute("#a", attr) is None, attr
        print("contextual: German gain, arrow/Tab/undo/Escape/ARIA in input", flush=True)

        # Russian gain in textarea and contenteditable.
        russian = await context_list("#b", "вы", "видете", "видите", ["видите", "ведете", "видаете", "видеть", "идете"])
        await page.keyboard.press("Tab")
        assert await state("#b") == ["вы видите ", 10, 10]
        await page.keyboard.press("Control+z")
        assert await state("#b") == ["вы видете ", 10, 10]
        await context_list("#d", "вы", "видете", "видите", russian)
        await page.keyboard.press("Tab")
        content = await state("#d")
        assert content[0] == "вы видите " and content[1] == content[2] == len(content[0]), content
        await page.keyboard.press("Control+z")
        content = await state("#d")
        assert content[0] == "вы видете " and content[1] == content[2] == len(content[0]), content
        print("contextual: Russian gain in textarea and contenteditable with undo", flush=True)

        # Veto keeps the closer spelling; the farther candidate stays reachable in the list.
        await context_list(
            "#a", "visto", "perecchie", "parecchie",
            ["parecchie", "petecchie", "orecchie", "parecchio"],
        )
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")

        # No previous word, mixed-language context and names follow the guarded rules.
        await context_list("#a", "", "kanns", "banns", ["banns", "kanas", "kanes", "kann", "kannst"])
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        await context_list("#a", "привет", "kanns", "banns", ["banns", "kanas", "kanes", "kann", "kannst"])
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        await context_list("#a", "frau", "Marija", "Maria", ["Maria", "Harija", "Manija", "Marica", "Marida"])
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        await context_list("#a", "islas de", "Menorca", "Menarca", ["Menarca", "Minorca", "menarca", "memoria"])
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        # Sentence boundary, URL, scheme-less address/path and pasted context abstain (single request, no retry).
        for prev in ["Hello.", "https://example.test", "example.test/du", "example.dev/du"]:
            await type_pair("#a", prev, "kanns")
            await box.wait_for()
            assert (await box.locator("[role=option]").all_text_contents())[0] == "banns", prev
            await page.keyboard.press("Escape")
            await box.wait_for(state="detached")
        # Positive control: normal preceding word still reorders candidates.
        await context_list("#a", "du", "kanns", "kannst", ["kannst", "banns", "kanas", "kanes", "kann"], 1)
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        await reset("#a")
        await page.keyboard.insert_text("du ")
        await page.keyboard.type("kanns ")
        await box.wait_for()
        assert (await box.locator("[role=option]").all_text_contents())[0] == "banns"
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        # A pasted/composed word completed by Space must not become the next request's context.
        for mode in ["paste", "ime"]:
            await reset("#a")
            if mode == "paste":
                await page.keyboard.insert_text("dein")
            else:
                ime = await ctx.new_cdp_session(page)
                await ime.send("Input.imeSetComposition", {"text": "dein", "selectionStart": 4, "selectionEnd": 4})
                await ime.send("Input.insertText", {"text": "dein"})
                await ime.detach()
            await page.keyboard.press("Space")
            await page.wait_for_timeout(80)
            await page.keyboard.type("Freundn ")
            await box.wait_for()
            current = ["Freunde", "Freunden", "Freundin", "Freund", "Freunds"]
            assert await box.locator("[role=option]").all_text_contents() == current, mode
            await page.keyboard.press("Escape")
            await box.wait_for(state="detached")
            # A natively typed predecessor restores contextual ordering.
            await page.keyboard.type("dein ")
            await page.keyboard.type("Freundn ")
            await box.wait_for()
            assert await box.locator("[role=option]").all_text_contents() == [
                "Freund", "Freunde", "Freunden", "Freundin", "Freunds",
            ], mode
            await page.keyboard.press("Escape")
            await box.wait_for(state="detached")
        print("contextual: veto, no context, mixed language, names, sentence/URL/paste abstention", flush=True)

        # Short baseline retention: contextual order does not touch lists with a baseline.
        await context_list("#a", "hello", "usaa", "usa", ["usa", "usaba", "usad", "usada", "usai"])
        await page.keyboard.press("Tab")
        assert (await state("#a"))[0] == "hello usa "
        await page.keyboard.press("Control+z")
        assert (await state("#a"))[0] == "hello usaa "

        # Disabled lists keep the existing silent candidate-only behavior.
        await set_pref("candidates", False)
        await expect_no_correction("#a", "du", "kanns")
        await set_pref("candidates", True)
        await page.wait_for_timeout(120)

        # Auto mode: no automatic edit from a manual list; existing automatic edits remain.
        await set_pref("mode", "auto")
        await context_list("#a", "du", "kanns", "kannst", ["kannst", "banns", "kanas", "kanes", "kann"])
        assert (await state("#a"))[0] == "du kanns "
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        await reset("#a")
        await page.keyboard.type("hlelo ")
        await page.wait_for_function("document.querySelector('#a').value === 'hello '")
        await page.keyboard.press("Control+z")
        assert (await state("#a"))[0] == "hlelo "
        await set_pref("mode", "tab")
        await page.bring_to_front()
        print("contextual: short baseline, disabled lists and auto path", flush=True)

        # Accent shortcut keeps its existing path and ignores context.
        await reset("#a")
        await page.keyboard.type("cafe")
        await page.keyboard.press("Space")
        await page.wait_for_timeout(150)
        await page.keyboard.press("Control+Shift+Period")
        tip = page.locator("html > div[data-umb-correction]")
        await tip.wait_for()
        await page.keyboard.press("Tab")
        assert (await state("#a"))[0] == "café "
        await page.keyboard.press("Control+z")
        assert (await state("#a"))[0] == "cafe "

        # Personal accepted word stays silent even with context.
        added = await vault(options, "dictionary", op="add", word="kanns")
        assert added.get("done") or added.get("data") is not None, added
        await set_pref("candidates", True)
        await expect_no_correction("#a", "du", "kanns")
        await vault(options, "dictionary", op="remove", word="kanns")

        # Learning confirm keeps the candidate-only proof on the reordered replacement.
        await options.select_option("#learning", "confirm")
        await options.locator("#dictionary div:not([inert]) select").wait_for()
        await options.wait_for_function(
            "async () => (await new Promise(resolve => { const p = chrome.runtime.connect({name:'vault'}); p.onMessage.addListener(r => { p.disconnect(); resolve(r); }); p.postMessage({action:'dictionary',op:'list'}); })).data.mode === 'confirm'"
        )
        await page.bring_to_front()
        await context_list("#a", "du", "kanns", "kannst", None, 1)
        await page.keyboard.press("Tab")
        assert (await state("#a"))[0] == "du kannst "
        await page.keyboard.press("Control+z")
        assert (await state("#a"))[0] == "du kanns "
        entries = []
        try:
            async with asyncio.timeout(5):
                while True:
                    entries = (await vault(options, "dictionary", op="list"))["data"]["entries"]
                    if any(e["word"] == "kanns" and e["seen"] == 1 and e["reversals"] == 1 for e in entries):
                        break
                    await asyncio.sleep(0.05)
        except TimeoutError:
            raise AssertionError(entries) from None
        await options.select_option("#learning", "off")
        print("contextual: accent, personal accepted entry and learning proof", flush=True)

        # Previous-word context is not stored anywhere and no external traffic occurs.
        marker = "Kestrelia"
        await type_pair("#a", marker, "kanns")
        await page.wait_for_timeout(150)
        if await page.locator("[data-umb-correction]").count():
            await page.keyboard.press("Escape")
        stored = await options.evaluate(
            """async () => JSON.stringify([
                await chrome.storage.local.get(), await chrome.storage.session.get(), await chrome.storage.sync.get()
            ])"""
        )
        assert marker not in stored
        assert not [url for url in requests if not url.startswith(("chrome-extension://", BASE))]
        print("contextual: no contextual text in storage or external requests", flush=True)

        # Worker restart reloads the table lazily and keeps the current order if data is late.
        await stop_worker(ctx, options)
        await options.evaluate("chrome.runtime.sendMessage({type:'correct',word:'zz',knownOnly:true})")
        async with asyncio.timeout(5):
            while True:
                workers = [w for w in ctx.service_workers if w.url.endswith("/worker.js")]
                if workers:
                    worker = workers[-1]
                    try:
                        await worker.evaluate("1 + 1")
                        break
                    except Exception:
                        pass
                await asyncio.sleep(0.05)
        await worker.evaluate("""() => {
            globalThis.originalFetch = globalThis.fetch.bind(globalThis);
            globalThis.rerankPending = false;
            globalThis.fetch = async (...args) => {
                if (String(args[0]).endsWith("/rerank.bin")) {
                    globalThis.rerankPending = true;
                    await new Promise(resolve => { globalThis.releaseRerank = resolve; });
                }
                return globalThis.originalFetch(...args);
            };
        }""")
        await type_pair("#a", "du", "kanns")
        await box.wait_for()
        assert await worker.evaluate("globalThis.rerankPending === true")
        assert (await box.locator("[role=option]").all_text_contents())[0] == "banns"
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        await worker.evaluate("globalThis.releaseRerank()")
        await page.wait_for_timeout(200)
        assert await box.count() == 0
        await context_list("#a", "du", "kanns", "kannst", ["kannst", "banns", "kanas", "kanes", "kann"])
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        print("contextual: worker restart and delayed table keep current order without a second popup", flush=True)

        # Missing and corrupt tables keep the current order and surface no second popup.
        await stop_worker(ctx, options)
        await options.evaluate("chrome.runtime.sendMessage({type:'correct',word:'zz',knownOnly:true})")
        async with asyncio.timeout(5):
            while True:
                workers = [w for w in ctx.service_workers if w.url.endswith("/worker.js")]
                if workers:
                    worker = workers[-1]
                    try:
                        await worker.evaluate("1 + 1")
                        break
                    except Exception:
                        pass
                await asyncio.sleep(0.05)
        await worker.evaluate("""() => {
            globalThis.originalFetch = globalThis.fetch.bind(globalThis);
            globalThis.fetch = async (...args) => {
                if (String(args[0]).endsWith("/rerank.bin")) return new Response("bad", {status: 200});
                return globalThis.originalFetch(...args);
            };
        }""")
        for _ in range(2):
            await context_list("#a", "du", "kanns", "banns", ["banns", "kanas", "kanes", "kann", "kannst"])
            await page.keyboard.press("Escape")
            await box.wait_for(state="detached")
        await worker.evaluate("""() => {
            globalThis.fetch = async (...args) => {
                if (String(args[0]).endsWith("/rerank.bin")) return new Response("", {status: 404});
                return globalThis.originalFetch(...args);
            };
        }""")
        await stop_worker(ctx, options)
        await options.evaluate("chrome.runtime.sendMessage({type:'correct',word:'zz',knownOnly:true})")
        async with asyncio.timeout(5):
            while True:
                workers = [w for w in ctx.service_workers if w.url.endswith("/worker.js")]
                if workers:
                    worker = workers[-1]
                    try:
                        await worker.evaluate("1 + 1")
                        break
                    except Exception:
                        pass
                await asyncio.sleep(0.05)
        await worker.evaluate("""() => {
            globalThis.originalFetch = globalThis.fetch.bind(globalThis);
            globalThis.fetch = async (...args) => {
                if (String(args[0]).endsWith("/rerank.bin")) return new Response("", {status: 404});
                return globalThis.originalFetch(...args);
            };
        }""")
        await context_list("#a", "du", "kanns", "banns", ["banns", "kanas", "kanes", "kann", "kannst"])
        await page.keyboard.press("Escape")
        await box.wait_for(state="detached")
        print("contextual: missing and corrupt table fall back to current order", flush=True)
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-contextual-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
