"""Exercise encrypted session recovery in a temporary unpacked copy with a private test profile."""

import asyncio
import os
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

BASE = "https://umb.invalid/"
FIRST = ["+" + BASE + "a\n-" + BASE + "b", "-" + BASE + "a\n-" + BASE + "c"]


async def launch(pw, root, restore=False, unlock=True, loopback=False, russian=True, profile="profile"):
    args = [
        "--disable-background-networking",
        "--enable-unsafe-extension-debugging",
        "--host-resolver-rules=MAP * ~NOTFOUND" + (", EXCLUDE 127.0.0.1" if loopback else ""),
        "--proxy-server=127.0.0.1:1",
    ]
    ignore = ["--disable-extensions"]
    if restore:
        args += ["--restore-last-session", "--hide-crash-restore-bubble"]
        ignore.append("about:blank")
    ctx = await pw.chromium.launch_persistent_context(
        root / profile,
        channel="chrome",
        headless=True,
        ignore_default_args=ignore,
        args=args,
        timeout=15000,
    )
    await ctx.route(
        BASE + "**", lambda r: r.fulfill(body="fixture", content_type="text/html")
    )
    cdp = await ctx.browser.new_browser_cdp_session()
    loaded = await cdp.send(
        "Extensions.loadUnpacked", {"path": str(root / "extension")}
    )
    if russian:
        worker = next(iter(ctx.service_workers), None) or await ctx.wait_for_event("serviceworker")
        await worker.evaluate("chrome.storage.local.set({language:'ru'})")
    page = await ctx.new_page()
    await page.goto("chrome-extension://" + loaded["id"] + "/options.html")
    page.set_default_timeout(5000)
    await page.locator("#vault > h2").wait_for()
    if unlock:
        await page.locator("#vault-password").fill("fictional session passphrase")
        if await page.locator("#vault-setup").count():
            await page.locator("#vault-saved").check()
            await page.locator("#vault-setup").click()
        else:
            assert (await request(page))["error"]
            await page.locator("#vault-unlock").click()
        await page.locator("#session-preview").wait_for(timeout=15000)
    return ctx, cdp, page


async def crash(ctx, cdp):
    processes = (await cdp.send("SystemInfo.getProcessInfo"))["processInfo"]
    (pid,) = [p["id"] for p in processes if p["type"] == "browser"]
    os.kill(pid, 9)
    async with asyncio.timeout(8):
        while ctx.browser.is_connected():
            await asyncio.sleep(0.05)


async def request(page, action="preview", plan=None):
    return await page.evaluate(
        """msg => new Promise(resolve => {
        const port = chrome.runtime.connect({name:'sessions'});
        port.onMessage.addListener(r => {port.disconnect();resolve(r)});
        port.postMessage(msg);
    })""",
        dict(
            action=action,
            id=plan["selected"]["id"] if plan else "",
            token=plan and plan["token"],
        ),
    )


async def wait_for(page, predicate):
    async with asyncio.timeout(8):
        while True:
            result = await request(page)
            if predicate(result):
                return result
            await asyncio.sleep(0.1)


async def create(page, letters, pin=False):
    return await page.evaluate(
        """async ([letters,pin,base]) => {
        const w = await chrome.windows.create({url:[...letters].map(x=>base+x)});
        if (pin) await chrome.tabs.update(w.tabs[0].id,{pinned:true});
        return w.id;
    }""",
        [letters, pin, BASE],
    )


async def clear(page):
    await page.evaluate(
        """async base => {
        const tabs = await chrome.tabs.query({});
        await chrome.tabs.remove(tabs.filter(t=>t.url.startsWith(base)).map(t=>t.id));
    }""",
        BASE,
    )


async def run(root, pw):
    package = root / "extension"
    shutil.copytree("dist", package)
    ctx, cdp, page = await launch(pw, root)
    print(ctx.browser.version, flush=True)
    # Inject private observations at the API boundary, without opening incognito.
    await ctx.service_workers[0].evaluate(
        """base => {
        const get = chrome.windows.getAll.bind(chrome.windows);
        chrome.windows.getAll = async args => [
            ...await get(args),
            {incognito:true,tabs:[{url:base+'d'}]},
            {tabs:[{url:base+'e',incognito:true},{url:'chrome://settings/'}]}
        ];
    }""",
        BASE,
    )
    await create(page, "ab", True)
    await create(page, "ac")

    plan = await wait_for(page, lambda p: p.get("selected", {}).get("windows") == FIRST)
    assert plan["states"] == [0, 0]
    await page.evaluate("""async () => {
        const db = await new Promise(resolve => {
            const r = indexedDB.open('umb-vault');
            r.onsuccess = () => resolve(r.result);
        });
        await new Promise((resolve,reject) => {
            const tx = db.transaction('sessions','readwrite');
            tx.onabort = resolve;
            tx.oncomplete = reject;
            tx.objectStore('sessions').put({recent:[]},'history').onsuccess = () => tx.abort();
        });
        db.close();
    }""")
    assert (await request(page))["selected"] == plan["selected"]
    print("Atomic rollback, filtered automatic capture", flush=True)
    await asyncio.sleep(2)  # Chrome's own session file is written asynchronously.
    await ctx.close()
    ctx, cdp, page = await launch(pw, root, True)
    native = await wait_for(page, lambda p: p.get("states") == [0, 0])
    assert (
        native["selected"] == plan["selected"]
        and native["target"] == plan["selected"]["id"]
    )
    assert (await request(page, "open", native))["error"]
    print("Native restart preserved pins and shared URL", flush=True)
    await crash(ctx, cdp)
    ctx, cdp, page = await launch(pw, root)
    await clear(page)  # Chrome may bring pinned tabs back even with no restore flag.
    empty = await wait_for(page, lambda p: p.get("states") == [1, 1])
    await create(page, "ab", True)
    assert (await request(page, "open", empty))["error"]
    late = await wait_for(page, lambda p: p.get("states") == [0, 1])
    await clear(page)
    empty = await wait_for(page, lambda p: p.get("states") == [1, 1])
    answers = await asyncio.gather(*(request(page, "open", empty) for _ in range(2)))
    assert sum(bool(a.get("done")) for a in answers) == 1, answers
    await wait_for(page, lambda p: p.get("states") == late["states"])
    await crash(ctx, cdp)
    ctx, cdp, page = await launch(pw, root)
    await clear(page)
    again = await wait_for(page, lambda p: p.get("states") == [1, 1])
    assert again["selected"] == plan["selected"]
    # Force a competing window into the final check-to-create gap.
    worker = ctx.service_workers[0]
    await worker.evaluate("""() => {
        const create = chrome.windows.create.bind(chrome.windows);
        chrome.windows.create = async args => {
            chrome.windows.create = create;
            await create(args);
            return create(args);
        };
    }""")
    assert (await request(page, "open", again))["error"]
    interrupted = await wait_for(page, lambda p: p.get("pending") == 0)
    assert (await request(page, "open", interrupted))["error"]
    await clear(page)
    interrupted = await wait_for(page, lambda p: p.get("states") == [1, 1])
    assert (await request(page, "finish", interrupted))["done"]
    # Hold the real create result until the browser dies, before the pin update.
    await worker.evaluate("""() => {
        const create = chrome.windows.create.bind(chrome.windows);
        chrome.windows.create = async args => {
            await create(args);
            globalThis.createHeld = true;
            return new Promise(() => {});
        };
    }""")
    before = await request(page)
    await page.evaluate(
        """msg => {
        window.testPort = chrome.runtime.connect({name:'sessions'});
        window.testPort.postMessage(msg);
    }""",
        dict(action="open", id=before["selected"]["id"], token=before["token"]),
    )
    async with asyncio.timeout(5):
        while not await worker.evaluate("globalThis.createHeld"):
            await asyncio.sleep(0.05)
    assert (
        await page.evaluate("""async () => {
        const db = await new Promise(resolve => {
            const r = indexedDB.open('umb-vault');
            r.onsuccess = () => resolve(r.result);
        });
        return await new Promise(resolve => {
            const r = db.transaction('sessions').objectStore('sessions').get('history');
            r.onsuccess = () => resolve(r.result.vault.history.pending);
        });
    }""")
        == 0
    )
    await crash(ctx, cdp)
    ctx, cdp, page = await launch(pw, root)
    interrupted = await wait_for(page, lambda p: p.get("pending") == 0)
    assert interrupted["selected"] == plan["selected"]
    assert (await request(page, "open", interrupted))["error"]
    await clear(page)
    interrupted = await wait_for(page, lambda p: p.get("states") == [1, 1])
    assert (await request(page, "finish", interrupted))["done"]
    print(
        "Competing create and crash before pin verification stayed pending", flush=True
    )
    await page.locator("#session-preview").click()
    await page.locator("#session-open").click()
    await wait_for(page, lambda p: p.get("states") == [0, 1])
    await page.locator("#session-preview").click()
    await page.locator("#session-open").click()
    restored = await wait_for(page, lambda p: p.get("states") == [0, 0])
    assert (await request(page, "open", restored))["error"]
    assert (
        await page.evaluate(
            """async base => (await chrome.tabs.query({})).filter(
        t=>t.url.startsWith(base)).length""",
            BASE,
        )
        == 4
    )
    print(
        "Late arrival, concurrent retry, three crashes and options recovery", flush=True
    )
    for i in range(6):
        await create(page, "d")
        await wait_for(
            page, lambda p: len(p.get("choices", [{}])[0].get("windows", [])) == i + 3
        )
    bounded = await request(page)
    assert len(bounded["choices"]) == 6 and bounded["selected"] == plan["selected"]
    await request(page, "finish", bounded)
    assert len((await request(page))["choices"]) == 5
    await ctx.close()
    print("Five recent versions plus protected original", flush=True)


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-session-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
