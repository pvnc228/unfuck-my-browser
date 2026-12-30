"""P19.1 live idle-tab cleanup suggestion in disposable Chrome."""

import asyncio
import json
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from chrome import remote

BASE = "https://umb.test/"
OTHER = "https://other.test/"
PAGES = {
    "untouched": "<input>",
    "edited": "<textarea></textarea>",
    "form": "<form><input></form>",
    "form-button": "<form><button>Go</button></form>",
    "combobox": "<div role=\"combobox\">x</div>",
    "combobox-upper": "<div role=\"COMBOBOX\">x</div>",
    "combobox-list": "<div role=\"combobox listbox\">x</div>",
    "textbox-upper": "<div role=\"TEXTBOX\">x</div>",
    "combobox-form": "<form><div role=\"combobox\">x</div></form>",
    "media": "<video muted></video>",
    "frame": "<iframe></iframe>",
    "shadow": "<div></div><script>document.querySelector('div')"
    ".attachShadow({mode:'closed'}).innerHTML='<textarea></textarea>'</script>",
    "exception": "<p>Example</p>",
}


async def run(root, pw):
    package = root / "extension"
    shutil.copytree("dist", package)
    netlog = root / "net.json"
    args = [
        "--disable-background-networking",
        "--enable-unsafe-extension-debugging",
        "--host-resolver-rules=MAP * ~NOTFOUND",
        "--proxy-server=127.0.0.1:1",
        f"--log-net-log={netlog}",
    ]
    ctx = await pw.chromium.launch_persistent_context(
        root / "profile",
        channel="chrome",
        headless=True,
        ignore_default_args=["--disable-extensions"],
        args=args,
        timeout=15000,
    )
    loading_seen = asyncio.Event()
    loading_release = asyncio.Event()
    loading_task = None

    async def fixture(route):
        path = route.request.url.split("?", 1)[0].rstrip("/").split("/")[-1]
        if path == "loading":
            loading_seen.set()
            await loading_release.wait()
        body = PAGES.get(path, "<p>Example</p>")
        await route.fulfill(content_type="text/html", body="<!doctype html>" + body)

    await ctx.route("https://*.test/**", fixture)
    try:
        cdp = await ctx.browser.new_browser_cdp_session()
        loaded = await cdp.send("Extensions.loadUnpacked", {"path": str(package)})
        worker = next(
            (w for w in ctx.service_workers if w.url.endswith("/worker.js")), None
        ) or await ctx.wait_for_event("serviceworker", timeout=8000)
        base = worker.url.removesuffix("worker.js")
        assert base == f"chrome-extension://{loaded['id']}/"
        requests = []
        target, _, attach, evaluate = remote(cdp, base, requests)
        extension_id = base.split("/")[2]

        async def hide_page(page):
            # Playwright pages stay visible in this Chrome build; mark the
            # background-tab document hidden in the content-script world.
            session = await ctx.new_cdp_session(page)
            contexts = []
            session.on(
                "Runtime.executionContextCreated",
                lambda event: contexts.append(event["context"]),
            )
            await session.send("Runtime.enable")
            async with asyncio.timeout(3):
                while True:
                    context = next(
                        (c for c in contexts if extension_id in c.get("origin", "")),
                        None,
                    )
                    if context:
                        break
                    await asyncio.sleep(0.02)
            await session.send(
                "Runtime.evaluate",
                {
                    "contextId": context["id"],
                    "expression": "Object.defineProperty(document, 'hidden', "
                    "{get: () => true, configurable: true})",
                    "returnByValue": True,
                },
            )
            await session.detach()

        async def wait_until(predicate, timeout=8, interval=0.05):
            async with asyncio.timeout(timeout):
                while not await predicate():
                    await asyncio.sleep(interval)

        async def popup_wait(popup, expression, timeout=8):
            async with asyncio.timeout(timeout):
                while not await evaluate(popup, expression):
                    await asyncio.sleep(0.05)

        async def open_popup():
            await worker.evaluate("chrome.action.openPopup()")
            return await attach("popup.html")

        async def close_popup(popup):
            await evaluate(popup, "setTimeout(() => window.close(), 0); true")
            await target("popup.html", False)

        async def create(url):
            tab = await worker.evaluate(
                "async url => await chrome.tabs.create({url, active:false})", url
            )
            return tab["id"]

        async def open_tab(url):
            page = await ctx.new_page()
            await page.goto(url)
            await hide_page(page)
            tab_id = await worker.evaluate(
                "async url => (await chrome.tabs.query({url}))[0].id", url
            )
            return tab_id, page

        async def get_tab(tab_id):
            return await worker.evaluate(
                "async id => await chrome.tabs.get(id)", tab_id
            )

        async def is_discarded(url):
            tabs = await worker.evaluate("chrome.tabs.query({})")
            tab = next((tab for tab in tabs if tab.get("url") == url), None)
            return bool(tab and tab["discarded"])

        async def wait_complete(tab_id):
            async def complete():
                try:
                    tab = await get_tab(tab_id)
                except Exception:
                    return False
                return tab["status"] == "complete" and not tab.get("pendingUrl")

            await wait_until(complete)

        await worker.evaluate(
            "chrome.storage.local.set({automatic:false, seconds:2, language:'en'})"
        )
        active_page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        await active_page.goto(BASE + "active")
        active_id = await worker.evaluate(
            "async () => (await chrome.tabs.query({url:'https://umb.test/active'}))[0].id"
        )
        untouched_id, _ = await open_tab(BASE + "untouched")
        edited_id, edited_page = await open_tab(BASE + "edited")
        await edited_page.wait_for_selector("textarea")
        await edited_page.evaluate(
            """() => {
            const field = document.querySelector('textarea');
            field.value = 'synthetic';
            field.dispatchEvent(new Event('input', {bubbles: true}));
            field.remove();
        }"""
        )
        form_id, _ = await open_tab(BASE + "form")
        form_button_id, _ = await open_tab(BASE + "form-button")
        combobox_id, _ = await open_tab(BASE + "combobox")
        combobox_upper_id, _ = await open_tab(BASE + "combobox-upper")
        combobox_list_id, _ = await open_tab(BASE + "combobox-list")
        textbox_upper_id, _ = await open_tab(BASE + "textbox-upper")
        combobox_form_id, _ = await open_tab(BASE + "combobox-form")
        media_id, _ = await open_tab(BASE + "media")
        frame_id, _ = await open_tab(BASE + "frame")
        shadow_id, _ = await open_tab(BASE + "shadow")
        pinned_id, _ = await open_tab(BASE + "pinned")
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {pinned:true})", pinned_id
        )
        audible_id, _ = await open_tab(BASE + "audible")
        known_ids = {tab["id"] for tab in await worker.evaluate("chrome.tabs.query({})")}
        loading_page = await ctx.new_page()
        loading_id = next(
            tab["id"]
            for tab in await worker.evaluate("chrome.tabs.query({})")
            if tab["id"] not in known_ids
        )
        loading_task = asyncio.create_task(loading_page.goto(BASE + "loading"))
        await asyncio.wait_for(loading_seen.wait(), 5)
        nonweb_id = await create("about:blank")
        discarded_id, _ = await open_tab(BASE + "already")
        exception_id, _ = await open_tab(BASE + "exception")
        exception_host_id, _ = await open_tab(OTHER + "keep")
        await worker.evaluate(
            "async keys => chrome.storage.session.set(keys)",
            {f"tab:{exception_id}": True, "host:other.test": True},
        )
        clean_ids = []
        for index in range(1, 4):
            clean_id, _ = await open_tab(BASE + f"clean{index}")
            clean_ids.append(clean_id)
        for tab_id in [
            untouched_id,
            edited_id,
            form_id,
            form_button_id,
            combobox_id,
            combobox_upper_id,
            combobox_list_id,
            textbox_upper_id,
            combobox_form_id,
            media_id,
            frame_id,
            shadow_id,
            pinned_id,
            audible_id,
            nonweb_id,
            exception_id,
            exception_host_id,
            *clean_ids,
        ]:
            await wait_complete(tab_id)
        for tab_id in [
            form_button_id,
            combobox_id,
            combobox_upper_id,
            combobox_list_id,
            textbox_upper_id,
            combobox_form_id,
        ]:
            probe = await worker.evaluate(
                "async id => await chrome.tabs.sendMessage(id, 'idle', {frameId:0})"
                ".catch(error => 'ERR:' + error)",
                tab_id,
            )
            assert probe is None, (tab_id, probe)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await worker.evaluate(
            "async id => { await chrome.tabs.discard(id); }", discarded_id
        )
        loading = await get_tab(loading_id)
        assert loading["status"] == "loading" or loading.get("pendingUrl"), loading
        await asyncio.sleep(2.3)
        await worker.evaluate(
            """audibleId => {
            globalThis.__discardCalls = [];
            globalThis.__originalDiscard = chrome.tabs.discard.bind(chrome.tabs);
            chrome.tabs.discard = async id => {
                globalThis.__discardCalls.push(id);
                return globalThis.__originalDiscard(id);
            };
            globalThis.__originalQuery = chrome.tabs.query.bind(chrome.tabs);
            chrome.tabs.query = async info => {
                const tabs = await globalThis.__originalQuery(info);
                return tabs.map(tab => tab.id === audibleId ? {...tab, audible:true} : tab)
                    .concat([{
                        id:999999, windowId:999999, index:99, url:'https://umb.test/incognito',
                        title:'Private placeholder', incognito:true, active:false, pinned:false,
                        audible:false, discarded:false, autoDiscardable:true,
                        status:'complete', frozen:false, lastAccessed:Date.now() - 90000
                    }]);
            };
        }""",
            audible_id,
        )
        local_before = await worker.evaluate("chrome.storage.local.get(null)")
        sync_before = await worker.evaluate("chrome.storage.sync.get(null)")
        session_before = await worker.evaluate("chrome.storage.session.get(null)")
        alarms_before = await worker.evaluate("chrome.alarms.getAll()")
        permissions_before = await worker.evaluate("chrome.permissions.getAll()")
        idb_script = """async () => new Promise((resolve, reject) => {
            const request = indexedDB.open('umb-vault', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('sessions');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                const get = db.transaction('sessions').objectStore('sessions').getAll();
                get.onsuccess = () => { db.close(); resolve(get.result.length); };
                get.onerror = () => reject(get.error);
            };
        })"""
        records_before = await worker.evaluate(idb_script)

        popup = await open_popup()
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "!document.querySelector('#cleanup-discard').hidden && "
            "document.querySelector('#cleanup-status').textContent.length > 0",
        )
        status = await evaluate(popup, "document.querySelector('#cleanup-status').textContent")
        assert status.startswith(
            "Automatic discard is off. Idle tabs to discard: 3."
        ), status
        assert "Idle for at least 2 sec" in status and "no edits or interactive content detected" in status, status
        assert "Pages reload when opened." in status, status
        assert await evaluate(
            popup, "document.querySelector('#cleanup-discard').textContent"
        ) == "Discard idle tabs"
        assert await evaluate(popup, "document.querySelector('#notice').textContent") == ""
        await popup_wait(popup, "!document.querySelector('#automatic').disabled")
        await worker.evaluate("""() => {
            globalThis.__originalAlarmCreate = chrome.alarms.create.bind(chrome.alarms);
            chrome.alarms.create = async () => {};
        }""")
        await evaluate(popup, "document.querySelector('#automatic').click()")
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.startsWith('Idle tabs ready to discard: 3.')",
            timeout=4,
        )
        assert await evaluate(popup, "document.querySelector('#automatic').checked")
        await evaluate(popup, "document.querySelector('#automatic').click()")
        await popup_wait(
            popup,
            "document.querySelector('#cleanup-status').textContent.startsWith('Automatic discard is off. Idle tabs to discard: 3.')",
            timeout=4,
        )
        assert not await evaluate(popup, "document.querySelector('#automatic').checked")
        await worker.evaluate("""() => {
            chrome.alarms.create = globalThis.__originalAlarmCreate;
            delete globalThis.__originalAlarmCreate;
        }""")
        assert await evaluate(
            popup,
            "(() => { const button = document.querySelector('#cleanup-discard'); "
            "button.click(); return button.disabled; })()",
        )
        await popup_wait(
            popup,
            "document.querySelector('#notice').textContent.includes('Discarded tabs: 3.') && "
            "document.querySelector('#cleanup').hidden",
        )
        assert await evaluate(
            popup, "document.querySelector('#cleanup-discard').hidden"
        )
        await close_popup(popup)
        for index in range(1, 4):
            assert await is_discarded(BASE + f"clean{index}"), index
        excluded = [
            untouched_id,
            edited_id,
            form_id,
            form_button_id,
            combobox_id,
            combobox_upper_id,
            combobox_list_id,
            textbox_upper_id,
            combobox_form_id,
            media_id,
            frame_id,
            shadow_id,
            pinned_id,
            audible_id,
            loading_id,
            nonweb_id,
            exception_id,
            exception_host_id,
        ]
        for tab_id in excluded:
            assert not (await get_tab(tab_id))["discarded"], tab_id
        active_tab = await get_tab(active_id)
        assert active_tab["active"] and not active_tab["discarded"]
        assert await is_discarded(BASE + "already")
        calls = await worker.evaluate("globalThis.__discardCalls")
        assert sorted(calls) == sorted(clean_ids), calls
        assert await worker.evaluate("chrome.storage.local.get(null)") == local_before
        assert await worker.evaluate("chrome.storage.sync.get(null)") == sync_before
        assert await worker.evaluate("chrome.storage.session.get(null)") == session_before
        assert await worker.evaluate("chrome.alarms.getAll()") == alarms_before
        assert await worker.evaluate("chrome.permissions.getAll()") == permissions_before
        assert await worker.evaluate(idb_script) == records_before

        popup = await open_popup()
        await asyncio.sleep(0.8)
        assert await evaluate(
            popup,
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden && "
            "document.querySelector('#cleanup-status').textContent === '' && "
            "document.querySelector('#cleanup').getBoundingClientRect().height === 0 && "
            "document.querySelector('#notice').getBoundingClientRect().height === 0",
        )
        await close_popup(popup)
        print("P19: manual cleanup, exclusions, reactive copy and no writes", flush=True)

        stale_ids = [(await open_tab(BASE + "stale-old"))[0]]
        stale_ids.append((await open_tab(BASE + "stale-new"))[0])
        for tab_id in stale_ids:
            await wait_complete(tab_id)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {pinned:true})", stale_ids[1]
        )
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await asyncio.sleep(2.3)
        popup = await open_popup()
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.')",
        )
        await evaluate(popup, """(() => {
            window.__portMessages = [];
            window.__port = chrome.runtime.connect({name: 'recommendations'});
            window.__port.onMessage.addListener(message => window.__portMessages.push(message));
            window.__port.postMessage({action: 'inspect'});
            return true;
        })()""")
        await popup_wait(popup, "window.__portMessages.length === 1")
        assert json.loads(await evaluate(popup, "JSON.stringify(window.__portMessages[0])")) == {
            "count": 1, "automatic": False, "seconds": 2,
        }
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {pinned:false})", stale_ids[1]
        )
        await asyncio.sleep(0.4)
        await evaluate(popup, "window.__port.postMessage({action: 'discard'}); true")
        await popup_wait(popup, "window.__portMessages.length === 2")
        assert json.loads(await evaluate(popup, "JSON.stringify(window.__portMessages[1])")) == {
            "discarded": 1, "skipped": 0, "count": 1, "automatic": False, "seconds": 2,
        }
        assert await is_discarded(BASE + "stale-old")
        assert not (await get_tab(stale_ids[1]))["discarded"]
        await evaluate(popup, """(() => {
            window.__port.disconnect();
            window.__missingMessages = [];
            window.__missingPort = chrome.runtime.connect({name: 'recommendations'});
            window.__missingPort.onMessage.addListener(message => window.__missingMessages.push(message));
            window.__missingPort.postMessage({action: 'discard'});
            return true;
        })()""")
        await popup_wait(popup, "window.__missingMessages.length === 1")
        assert json.loads(await evaluate(popup, "JSON.stringify(window.__missingMessages[0])")) == {
            "error": True,
        }
        assert not (await get_tab(stale_ids[1]))["discarded"]
        await evaluate(popup, "window.__missingPort.postMessage({action: 'inspect'}); true")
        await popup_wait(popup, "window.__missingMessages.length === 2")
        assert json.loads(await evaluate(popup, "JSON.stringify(window.__missingMessages[1])")) == {
            "count": 1, "automatic": False, "seconds": 2,
        }
        await evaluate(popup, "window.__missingPort.disconnect(); true")
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.')",
        )
        await close_popup(popup)
        await worker.evaluate("async id => chrome.tabs.remove(id)", stale_ids[1])
        print("P19: discard uses shown snapshot only; missing snapshot refuses and re-inspects", flush=True)

        budget_ids = [
            (await open_tab(BASE + "budget-slow"))[0],
            (await open_tab(BASE + "budget-fast"))[0],
        ]
        for tab_id in budget_ids:
            await wait_complete(tab_id)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await asyncio.sleep(2.3)
        await worker.evaluate(
            """slowId => {
            globalThis.__originalSendMessage = chrome.tabs.sendMessage.bind(chrome.tabs);
            chrome.tabs.sendMessage = (id, message, options) =>
                id === slowId ? new Promise(() => {}) : globalThis.__originalSendMessage(id, message, options);
        }""",
            budget_ids[0],
        )
        popup = await open_popup()
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.')",
            timeout=5,
        )
        assert not (await get_tab(budget_ids[0]))["discarded"]
        await evaluate(popup, "document.querySelector('#cleanup-discard').click()")
        await popup_wait(
            popup,
            "document.querySelector('#notice').textContent.includes('Discarded tabs: 1.') && "
            "document.querySelector('#cleanup').hidden",
            timeout=5,
        )
        await close_popup(popup)
        assert not (await get_tab(budget_ids[0]))["discarded"]
        assert await is_discarded(BASE + "budget-fast")
        await worker.evaluate("""async () => {
            chrome.tabs.sendMessage = globalThis.__originalSendMessage;
            delete globalThis.__originalSendMessage;
        }""")
        await worker.evaluate("async id => chrome.tabs.remove(id)", budget_ids[0])
        print("P19: budget-omitted tab is omitted and never discarded", flush=True)

        changed_page = await ctx.new_page()
        await changed_page.goto(BASE + "changed1")
        await hide_page(changed_page)
        changed_ids = [
            await worker.evaluate(
                "async () => (await chrome.tabs.query({url:'https://umb.test/changed1'}))[0].id"
            ),
            (await open_tab(BASE + "changed2"))[0],
        ]
        for tab_id in changed_ids:
            await wait_complete(tab_id)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await asyncio.sleep(2.3)
        popup = await open_popup()
        await popup_wait(
            popup, "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 2.')"
        )
        await changed_page.evaluate(
            "document.body.innerHTML = '<form><input></form>'"
        )
        await evaluate(popup, "document.querySelector('#cleanup-discard').click()")
        await popup_wait(
            popup,
            "document.querySelector('#notice').textContent.includes('Discarded tabs: 1. Skipped: 1.') && "
            "document.querySelector('#cleanup').hidden",
        )
        await close_popup(popup)
        assert not (await get_tab(changed_ids[0]))["discarded"]
        assert await is_discarded(BASE + "changed2")
        calls = await worker.evaluate("globalThis.__discardCalls")
        assert calls.count(changed_ids[0]) == 0 and calls.count(changed_ids[1]) == 1, calls

        closing_ids = [
            (await open_tab(BASE + "closing1"))[0],
            (await open_tab(BASE + "closing2"))[0],
        ]
        for tab_id in closing_ids:
            await wait_complete(tab_id)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await asyncio.sleep(2.3)
        popup = await open_popup()
        await popup_wait(
            popup, "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 2.')"
        )
        await worker.evaluate(
            "async ids => chrome.tabs.remove(ids)", closing_ids
        )
        await popup_wait(
            popup,
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden && "
            "document.querySelector('#cleanup-status').textContent === ''",
            timeout=5,
        )
        await close_popup(popup)
        popup = await open_popup()
        await asyncio.sleep(0.8)
        assert await evaluate(
            popup,
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden",
        )
        await close_popup(popup)
        print("P19: changed candidate skipped; closed candidates hide live", flush=True)

        reactive_id, _ = await open_tab(BASE + "reactive")
        await wait_complete(reactive_id)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {pinned:true})", reactive_id
        )
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await asyncio.sleep(2.3)
        popup = await open_popup()
        await asyncio.sleep(0.6)
        assert await evaluate(
            popup,
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden",
        )
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {pinned:false})", reactive_id
        )
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.')",
            timeout=4,
        )
        await worker.evaluate(
            "async id => chrome.storage.session.set({['tab:' + id]: true})", reactive_id
        )
        await popup_wait(
            popup,
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden",
            timeout=4,
        )
        await worker.evaluate(
            "async id => chrome.storage.session.remove('tab:' + id)", reactive_id
        )
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.')",
            timeout=4,
        )
        await worker.evaluate("chrome.storage.session.set({'host:umb.test': true})")
        await popup_wait(
            popup,
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden",
            timeout=4,
        )
        await worker.evaluate("chrome.storage.session.remove('host:umb.test')")
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.')",
            timeout=4,
        )
        await worker.evaluate("async id => chrome.tabs.remove(id)", reactive_id)
        await popup_wait(
            popup,
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden",
            timeout=4,
        )
        await close_popup(popup)
        print("P19: opening, exceptions and closing candidates update while open", flush=True)

        vault_id, _ = await open_tab(BASE + "vault")
        await wait_complete(vault_id)
        options = await ctx.new_page()
        await options.goto(base + "options.html")
        await options.locator("#vault > h2").wait_for()
        await options.locator("#vault-password").fill("fictional session passphrase")
        await options.locator("#vault-saved").check()
        await options.locator("#vault-setup").click()
        await options.locator("#vault-lock").wait_for(timeout=15000)
        await options.locator("#vault-lock").click()
        await options.locator("#vault-unlock").wait_for(timeout=5000)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await asyncio.sleep(2.3)

        async def unlock_vault():
            return await options.evaluate(
                """password => new Promise(resolve => {
                const port = chrome.runtime.connect({name: 'vault'});
                port.onMessage.addListener(result => { port.disconnect(); resolve(result); });
                port.onDisconnect.addListener(() => resolve({error: true}));
                port.postMessage({action: 'unlock', password});
            })""",
                "fictional session passphrase",
            )

        popup = await open_popup()
        await asyncio.sleep(0.8)
        assert await evaluate(
            popup,
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden && "
            "document.querySelector('#cleanup-status').textContent === ''",
        )
        assert not (await get_tab(vault_id))["discarded"]
        assert (await unlock_vault()).get("done"), "unlock failed"
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.') && "
            "!!document.querySelector('#vault-lock')",
            timeout=8,
        )
        assert not (await get_tab(vault_id))["discarded"]
        await evaluate(popup, "document.querySelector('#vault-lock').click()")
        await popup_wait(
            popup,
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden && "
            "document.querySelector('#cleanup-status').textContent === ''",
            timeout=8,
        )
        assert not (await get_tab(vault_id))["discarded"]
        assert (await unlock_vault()).get("done"), "second unlock failed"
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.')",
            timeout=8,
        )
        await evaluate(popup, "document.querySelector('#cleanup-discard').click()")
        await popup_wait(
            popup,
            "document.querySelector('#notice').textContent.includes('Discarded tabs: 1.') && "
            "document.querySelector('#cleanup').hidden",
        )
        await close_popup(popup)
        assert await is_discarded(BASE + "vault")
        await options.close()
        print("P19: live lock/unlock hides and restores suggestion; unlocked discard works", flush=True)

        sweep_ids = []
        for index in range(1, 4):
            sweep_id, _ = await open_tab(BASE + f"sweep{index}")
            sweep_ids.append(sweep_id)
        for tab_id in sweep_ids:
            await wait_complete(tab_id)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await asyncio.sleep(2.3)
        await worker.evaluate(
            "chrome.storage.local.set({automatic:true, seconds:2})"
        )
        popup = await open_popup()
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.startsWith('Idle tabs ready to discard:')",
            timeout=3,
        )
        status = await evaluate(popup, "document.querySelector('#cleanup-status').textContent")
        assert status.startswith("Idle tabs ready to discard: 3."), status
        await worker.evaluate(
            "chrome.alarms.create('discard', {when: Date.now() + 100})"
        )
        await evaluate(popup, "document.querySelector('#cleanup-discard').click()")
        await popup_wait(
            popup,
            "document.querySelector('#notice').textContent.startsWith('Discarded tabs:') && "
            "document.querySelector('#cleanup').hidden",
            timeout=8,
        )
        notice = await evaluate(popup, "document.querySelector('#notice').textContent")
        assert "Could not" not in notice, notice
        await close_popup(popup)
        calls = await worker.evaluate("globalThis.__discardCalls")
        for index in range(1, 4):
            assert await is_discarded(BASE + f"sweep{index}"), index
        for tab_id in sweep_ids:
            assert calls.count(tab_id) == 1, (tab_id, calls)
        for tab_id in excluded:
            assert not (await get_tab(tab_id))["discarded"], tab_id
        await worker.evaluate("chrome.storage.local.set({automatic:false})")
        await worker.evaluate("""async () => {
            await chrome.alarms.clear('discard');
            chrome.tabs.discard = globalThis.__originalDiscard;
            delete globalThis.__originalDiscard;
            delete globalThis.__discardCalls;
        }""")
        print("P19: automatic copy and concurrent alarm/manual sweep safe", flush=True)

        await worker.evaluate("chrome.storage.session.remove('captureFailed')")
        lang_id, _ = await open_tab(BASE + "language")
        await wait_complete(lang_id)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await asyncio.sleep(2.3)
        popup_page = await ctx.new_page()
        # Layout-only fixture: P22-03 rejects real recommendations from a tab.
        await popup_page.add_init_script(
            """(() => {
            const connect = chrome.runtime.connect.bind(chrome.runtime);
            chrome.runtime.connect = info => {
                if (info?.name !== 'recommendations') return connect(info);
                const messages = [];
                const disconnects = [];
                return {
                    onMessage: {addListener: fn => messages.push(fn)},
                    onDisconnect: {addListener: fn => disconnects.push(fn)},
                    postMessage(message) {
                        if (message?.action === 'inspect') queueMicrotask(() => {
                            for (const fn of messages) fn({count: 1, automatic: false, seconds: 2});
                        });
                    },
                    disconnect() { for (const fn of disconnects) fn(); }
                };
            };
        })()"""
        )
        console_messages = []
        popup_page.on("console", lambda message: console_messages.append(message.text))
        await popup_page.goto(base + "popup.html")
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        statuses = set()
        buttons = set()
        heights = []
        for code in ["en", "ru", "de", "fr", "it", "es"]:
            await popup_page.evaluate(
                "code => chrome.storage.local.set({language: code})", code
            )
            await popup_page.reload()
            await popup_page.wait_for_function(
                "() => !document.querySelector('#cleanup').hidden && "
                "document.querySelector('#cleanup-status').textContent.length > 0"
            )
            await popup_page.set_viewport_size({"width": 350, "height": 510})
            metrics = await popup_page.evaluate(
                """() => {
                const button = document.querySelector('#cleanup-discard');
                const rect = button.getBoundingClientRect();
                const status = document.querySelector('#cleanup-status');
                const cleanup = document.querySelector('#cleanup');
                const cleanupHeight = cleanup.getBoundingClientRect().height;
                const wasHidden = cleanup.hidden;
                cleanup.hidden = true;
                const baselineHeight = document.documentElement.scrollHeight;
                cleanup.hidden = wasHidden;
                return {
                    lang: document.documentElement.lang,
                    status: status.textContent,
                    button: button.textContent,
                    innerWidth, innerHeight,
                    scrollWidth: document.documentElement.scrollWidth,
                    scrollHeight: document.documentElement.scrollHeight,
                    baselineHeight,
                    cleanupHeight,
                    statusHeight: status.getBoundingClientRect().height,
                    top: rect.top, bottom: rect.bottom,
                    left: rect.left, right: rect.right,
                    visible: !button.hidden && rect.width > 0 && rect.height > 0
                };
            }"""
            )
            assert metrics["lang"] == code, metrics
            assert metrics["scrollWidth"] <= metrics["innerWidth"] + 1, metrics
            assert metrics["cleanupHeight"] <= 130, metrics
            assert metrics["visible"], metrics
            assert 0 <= metrics["top"] and metrics["bottom"] <= metrics["innerHeight"], metrics
            assert 0 <= metrics["left"] and metrics["right"] <= metrics["innerWidth"], metrics
            statuses.add(metrics["status"])
            buttons.add(metrics["button"])
            heights.append((
                code, metrics["scrollHeight"], metrics["baselineHeight"],
                round(metrics["cleanupHeight"], 1), round(metrics["statusHeight"], 1),
                round(metrics["bottom"], 1),
            ))
            await popup_page.set_viewport_size({"width": 320, "height": 510})
            narrow = await popup_page.evaluate(
                "() => ({innerWidth, width: document.documentElement.scrollWidth})"
            )
            assert narrow["width"] <= narrow["innerWidth"] + 1, (code, narrow)
        assert len(statuses) == 6 and len(buttons) == 6, (statuses, buttons)
        await popup_page.evaluate(
            "chrome.storage.local.set({language: 'en'})"
        )
        await popup_page.reload()
        await popup_page.set_viewport_size({"width": 350, "height": 510})
        await popup_page.wait_for_function(
            "() => !document.querySelector('#cleanup').hidden && "
            "document.querySelector('#automatic') && !document.querySelector('#automatic').disabled"
        )
        await popup_page.evaluate("document.activeElement.blur()")
        focused = None
        for _ in range(6):
            await popup_page.keyboard.press("Tab")
            focused = await popup_page.evaluate(
                "() => ({id: document.activeElement.id, "
                "outline: getComputedStyle(document.activeElement).outlineStyle})"
            )
            if focused["id"] == "cleanup-discard":
                break
        assert focused == {"id": "cleanup-discard", "outline": "solid"}, focused
        assert not any(
            "umb.test" in message or "http" in message or "Discard" in message
            for message in console_messages
        ), console_messages
        await popup_page.close()
        await worker.evaluate("async id => chrome.tabs.remove(id)", lang_id)
        print(
            "P19: popup (code, height, baseline, cleanup, status, buttonBottom) at 350px",
            heights,
            flush=True,
        )
        print("P19: six languages, 350/320 layout, keyboard and no console data", flush=True)

        popup_tab = await ctx.new_page()
        await popup_tab.goto(base + "popup.html")
        rejected = await popup_tab.evaluate(
            """() => new Promise(resolve => {
            const messages = [];
            const port = chrome.runtime.connect({name: 'recommendations'});
            port.onDisconnect.addListener(() => resolve({disconnected: true, messages}));
            port.onMessage.addListener(message => messages.push(message));
            port.postMessage({action: 'inspect'});
            setTimeout(() => resolve({disconnected: false, messages}), 1500);
        })"""
        )
        assert rejected == {"disconnected": True, "messages": []}, rejected
        await asyncio.sleep(0.2)
        assert await popup_tab.evaluate(
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden && "
            "document.querySelector('#cleanup-status').textContent === ''"
        )
        await popup_tab.close()
        print("P19: popup.html in a tab cannot open recommendations or render cleanup", flush=True)

        private_page = await ctx.new_page()
        await private_page.add_init_script(
            """(() => {
            window.__connectNames = [];
            const connect = chrome.runtime.connect.bind(chrome.runtime);
            chrome.runtime.connect = (...args) => {
                window.__connectNames.push(args[0]?.name);
                return connect(...args);
            };
            try {
                Object.defineProperty(chrome.extension, 'inIncognitoContext',
                    {get: () => true, configurable: true});
            } catch {}
            chrome.windows.getCurrent = async () => ({incognito: true});
        })()"""
        )
        await private_page.goto(base + "popup.html")
        await asyncio.sleep(0.6)
        assert await private_page.evaluate(
            "document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-discard').hidden && "
            "document.querySelector('#cleanup-status').textContent === '' && "
            "!window.__connectNames.includes('recommendations')"
        ), await private_page.evaluate("window.__connectNames")
        await private_page.close()
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await worker.evaluate("async id => chrome.tabs.remove(id)", audible_id)
        print("P19: private popup does not connect cleanup or render suggestion", flush=True)

        retry_id, _ = await open_tab(BASE + "retry")
        await wait_complete(retry_id)
        await worker.evaluate(
            "async id => chrome.tabs.update(id, {active:true})", active_id
        )
        await asyncio.sleep(2.3)
        popup = await open_popup()
        await popup_wait(
            popup,
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.')",
        )
        sw = await ctx.new_cdp_session(active_page)
        versions = {}
        sw.on(
            "ServiceWorker.workerVersionUpdated",
            lambda event: versions.update({
                version["versionId"]: version["runningStatus"]
                for version in event["versions"]
                if version["scriptURL"] == base + "worker.js"
            }),
        )
        await sw.send("ServiceWorker.enable")
        async with asyncio.timeout(5):
            while "running" not in versions.values():
                await asyncio.sleep(0.05)
        await sw.send("ServiceWorker.stopWorker", {
            "versionId": next(key for key, value in versions.items() if value == "running")
        })
        await asyncio.sleep(0.4)
        assert await evaluate(popup, "!document.querySelector('#cleanup').hidden")
        await evaluate(popup, "document.querySelector('#cleanup-discard').click()")
        await popup_wait(
            popup,
            "document.querySelector('#notice').textContent === "
            "'Could not discard idle tabs. Try again.' && "
            "!document.querySelector('#cleanup').hidden && "
            "document.querySelector('#cleanup-status').textContent.includes('Idle tabs to discard: 1.')",
            timeout=10,
        )
        async def live_worker():
            for candidate in reversed(ctx.service_workers):
                if candidate.url != base + "worker.js":
                    continue
                try:
                    await candidate.evaluate("1 + 1")
                    return candidate
                except Exception:
                    pass
            return await ctx.wait_for_event("serviceworker", timeout=8000)

        worker = await live_worker()
        assert not (await get_tab(retry_id))["discarded"]
        await evaluate(popup, "document.querySelector('#cleanup-discard').click()")
        await popup_wait(
            popup,
            "document.querySelector('#notice').textContent.includes('Discarded tabs: 1.') && "
            "document.querySelector('#cleanup').hidden",
            timeout=8,
        )
        await close_popup(popup)
        assert await is_discarded(BASE + "retry")
        print("P19: worker restart refuses stale discard and re-inspects", flush=True)
    finally:
        loading_release.set()
        if loading_task:
            try:
                await loading_task
            except Exception:
                pass
        await ctx.close()
    data = json.loads(netlog.read_text(encoding="utf-8"))
    events = [e["params"] for e in data["events"] if base in str(e.get("params"))]
    assert not any(
        e.get("url", "").startswith(("http:", "https:", "ws:", "wss:")) for e in events
    )
    assert all(url.startswith(base) for url in requests), requests


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-recommendations-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)
    print("P19.1 recommendations passed", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
