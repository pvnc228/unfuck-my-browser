"""P1 runs after the offline checks in the disposable Chrome profile."""

import asyncio

from playwright.async_api import expect


async def check_tabs(ctx, page, attach, evaluate, target):
    async def fixture(route):
        path = route.request.url.split("/")[-1]
        html = {
            "draft": "<textarea></textarea>",
            "untouched": "<input>",
            "frame": "<iframe></iframe>",
            "shadow": "<div></div><script>document.querySelector('div').attachShadow({mode:'closed'}).innerHTML='<textarea></textarea>'</script>",
            "media": "<video muted></video>",
        }.get(path, "<p>Example</p>")
        await route.fulfill(content_type="text/html", body="<!doctype html>" + html)

    await ctx.route("https://*.test/**", fixture)
    await ctx.set_offline(False)
    js = page.evaluate
    assert await page.is_checked("#automatic") and await page.is_checked("#warnings")
    assert await page.input_value("#duration") == "30"
    await page.uncheck("#automatic")
    await page.select_option("#unit", "1")
    await page.fill("#duration", "2")
    await page.click("form button")
    await expect(page.locator("#notice")).to_have_text("Сохранено")

    async def create(path):
        return await js("async path => (await chrome.tabs.create({url:'https://umb.test/'+path})).id", path)

    draft = await ctx.new_page()
    await draft.goto("https://umb.test/draft")
    await draft.fill("textarea", "synthetic")
    await draft.evaluate("document.querySelector('textarea').remove()")
    untouched = await create("untouched")
    shadow = await create("shadow")
    frame = await create("frame")
    media = await create("media")
    pinned = await create("pinned")
    await js("id => chrome.tabs.update(id,{pinned:true})", pinned)
    first = await create("same#1")
    second = await js("""async () => (await chrome.windows.create({
        url:'https://umb.test/same#1'})).tabs[0].id""")
    badge = "async id => (await chrome.action.getBadgeText({tabId:id})) === "
    await page.wait_for_function(badge + "'2'", arg=first, timeout=6000)
    await js("chrome.action.openPopup()")
    popup = await attach("popup.html")
    async with asyncio.timeout(5):
        while not await evaluate(popup, "document.querySelector('#copies').textContent.endsWith('2')"):
            await asyncio.sleep(.05)
    for name in ["host", "tab", "warnings"]:
        await evaluate(popup, f"document.querySelector('#{name}').click()")
    await page.wait_for_function(badge + "''", arg=first, timeout=6000)
    await evaluate(popup, "setTimeout(() => window.close(), 0); true")
    await page.bring_to_front()
    await target("popup.html", False)
    await page.wait_for_function("document.querySelectorAll('#rules li').length === 2")
    assert set(await js("chrome.storage.session.get(null)")) == {"host:umb.test", f"tab:{second}"}
    await page.reload()
    await page.check("#warnings")
    await page.wait_for_function(badge + "'2'", arg=first, timeout=6000)
    await js("id => chrome.tabs.update(id,{url:'https://umb.test/same#2'})", second)
    await page.wait_for_function(badge + "''", arg=first, timeout=6000)
    print("P1: duplicate badge across windows, popup, switches and fragments", flush=True)
    window = await js("async id => (await chrome.tabs.get(id)).windowId", second)
    await js("windowId => chrome.tabs.create({windowId, url:'about:blank'})", window)
    control = await js("""async () => (await chrome.tabs.create({
        url:'https://control.test/plain', active:false})).id""")
    cdp = await ctx.new_cdp_session(page)
    versions = {}
    cdp.on("ServiceWorker.workerVersionUpdated", lambda e: versions.update({
        v["versionId"]: v["runningStatus"] for v in e["versions"]
        if v["scriptURL"].endswith("/worker.js") and v["scriptURL"].startswith("chrome-extension:")
    }))
    await cdp.send("ServiceWorker.enable")
    async with asyncio.timeout(5):
        while "running" not in versions.values():
            await asyncio.sleep(.05)
    await cdp.send("ServiceWorker.stopWorker", {
        "versionId": next(k for k, v in versions.items() if v == "running")
    })
    await target("worker.js", False)
    await page.check("#automatic")
    await page.wait_for_function("async () => !!(await chrome.alarms.get('discard'))")
    state = "async id => (await chrome.tabs.get(id)).discarded"
    await page.wait_for_function(state, arg=control, timeout=12000)
    assert not await js(state, first)
    await page.locator("#rules li").filter(has_text="umb.test").locator("button").click()
    await page.wait_for_function(state, arg=first, timeout=12000)
    await page.wait_for_function("async id => !(await chrome.tabs.get(id)).active", arg=second)
    for tab in [untouched, shadow, frame, media, pinned, second]:
        assert not await js(state, tab)
    assert not await js("async () => (await chrome.tabs.query({url:'https://umb.test/draft'}))[0].discarded")
    assert set(await js("chrome.storage.local.get(null)")) <= {"automatic", "warnings", "seconds", "language"}
    await js("id => chrome.tabs.update(id,{active:true})", first)
    await page.wait_for_function("""async id => {
        const tab = await chrome.tabs.get(id);
        return !tab.discarded && tab.status === 'complete';
    }""", arg=first, timeout=8000)
    print("P1: alarm discard, reload, exceptions, draft, frame, media and pin", flush=True)
