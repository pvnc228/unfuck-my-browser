"""Run against a temporary Chrome profile and a disposable copy of dist."""

import asyncio
import json

from pathlib import Path
import shutil
import sys
import tempfile

from playwright.async_api import async_playwright


async def install(page, package, cdp):
    import win32gui
    import win32process

    pid = next(
        p["id"]
        for p in (await cdp.send("SystemInfo.getProcessInfo"))["processInfo"]
        if p["type"] == "browser"
    )
    await page.goto("chrome://extensions/")
    toggle = page.locator("#devMode")
    if not await toggle.evaluate("el => el.checked"):
        await toggle.click()
    await page.locator("#loadUnpacked").click()
    for _ in range(100):
        dialogs = []
        win32gui.EnumWindows(
            lambda h, _: (
                dialogs.append(h)
                if (
                    win32gui.GetWindow(h, 4)
                    and win32process.GetWindowThreadProcessId(win32gui.GetWindow(h, 4))[1] == pid
                    and win32gui.GetClassName(h) == "#32770"
                    and win32gui.IsWindowVisible(h)
                )
                else None
            ),
            None,
        )
        if len(dialogs) == 1:
            dialog = dialogs[0]
            edits = []
            win32gui.EnumChildWindows(
                dialog,
                lambda h, _: (
                    edits.append(h)
                    if win32gui.GetClassName(h) == "Edit" and win32gui.IsWindowVisible(h)
                    else None
                ),
                None,
            )

            if len(edits) == 1:
                win32gui.SendMessage(edits[0], 12, 0, str(package))
                win32gui.PostMessage(dialog, 273, 1, 0)
                return
        await asyncio.sleep(0.1)
    raise RuntimeError("Chrome folder picker unavailable")


async def run(root):
    package = root / "extension"
    shutil.copytree("dist", package)
    netlog = root / "net.json"
    args = [
        "--disable-background-networking",
        "--host-resolver-rules=MAP * ~NOTFOUND",
        "--proxy-server=127.0.0.1:1",
        f"--log-net-log={netlog}",
    ]
    testing = len(sys.argv) > 1
    if testing:
        args += [f"--disable-extensions-except={package}", f"--load-extension={package}"]
    async with async_playwright() as pw:
        ctx = await pw.chromium.launch_persistent_context(
            root / "profile",
            executable_path=sys.argv[1] if testing else None,
            channel=None if testing else "chrome",
            headless=False,
            ignore_default_args=["--disable-extensions"],
            args=args,
        )
        try:
            print(ctx.browser.version, flush=True)
            page = ctx.pages[0]
            cdp = await ctx.browser.new_browser_cdp_session()
            if not testing:
                await install(page, package, cdp)
            worker = next(iter(ctx.service_workers), None) or await ctx.wait_for_event(
                "serviceworker", timeout=8000
            )
            base = worker.url.removesuffix("worker.js")
            assert base.startswith("chrome-extension://")
            await ctx.set_offline(True)
            requests = []
            ctx.on("request", lambda r: requests.append(r.url))

            async def target(path, present=True):
                async with asyncio.timeout(6):
                    while True:
                        targets = (await cdp.send("Target.getTargets"))["targetInfos"]
                        found = next((t["targetId"] for t in targets if t["url"] == base + path), None)
                        if bool(found) == present:
                            return found
                        await asyncio.sleep(0.05)

            async def attach(path):
                tid = await target(path)
                sid = (await cdp.send("Target.attachToTarget", {"targetId": tid}))["sessionId"]
                pending = {}

                def receive(event):
                    if event["sessionId"] != sid:
                        return
                    msg = json.loads(event["message"])
                    if msg.get("method") == "Network.requestWillBeSent":
                        requests.append(msg["params"]["request"]["url"])
                    if "id" in msg:
                        pending[msg["id"]].set_result(msg)

                cdp.on("Target.receivedMessageFromTarget", receive)

                async def send(method, **params):
                    n = len(pending) + 1
                    pending[n] = asyncio.get_running_loop().create_future()
                    await cdp.send(
                        "Target.sendMessageToTarget",
                        {
                            "sessionId": sid,
                            "message": json.dumps({"id": n, "method": method, "params": params}),
                        },
                    )
                    result = await asyncio.wait_for(pending[n], 5)
                    assert "error" not in result, result
                    return result["result"]

                await send("Network.enable")
                return send

            async def evaluate(send, expression):
                result = await send(
                    "Runtime.evaluate", expression=expression, returnByValue=True, awaitPromise=True
                )
                assert "exceptionDetails" not in result, result
                return result["result"].get("value")

            async def key(send, name):
                for event in ("keyDown", "keyUp"):
                    await send(
                        "Input.dispatchKeyEvent",
                        type=event,
                        key=name,
                        code=name,
                        text="\r" if name == "Enter" and event == "keyDown" else "",
                        windowsVirtualKeyCode=9 if name == "Tab" else 13,
                    )

            await attach("worker.js")
            await worker.evaluate("chrome.action.openPopup()")
            popup = await attach("popup.html")

            async def focus(send, button):
                await key(send, "Tab")
                assert await evaluate(
                    send,
                    f"document.activeElement.id === '{button}' && "
                    "getComputedStyle(document.activeElement).outlineStyle === 'solid'",
                )

            async def check_options(expected="ok"):
                await page.locator("#run").focus()
                await page.keyboard.press("Enter")
                await page.wait_for_selector(f"output[data-state={expected}]", timeout=6500)
                text = await page.locator("output").inner_text()
                assert text.endswith("8") if expected == "ok" else "Повторите" in text

            await focus(popup, "warnings")
            await focus(popup, "automatic")
            await focus(popup, "run")
            await key(popup, "Enter")
            async with asyncio.timeout(6):
                while not await evaluate(popup, "document.querySelector('output').innerText.endsWith('3')"):
                    await asyncio.sleep(0.05)
            await focus(popup, "options")
            await key(popup, "Enter")
            await target("options.html")
            async with asyncio.timeout(5):
                while not any(p.url == base + "options.html" for p in ctx.pages):
                    await asyncio.sleep(0.05)
            page = next(p for p in ctx.pages if p.url == base + "options.html")
            await page.wait_for_url(base + "options.html")
            await attach("options.html")
            await target("popup.html", False)
            await page.wait_for_function("document.hasFocus()")
            await page.keyboard.press("Tab")
            assert await page.evaluate(
                "document.activeElement.id === 'warnings' && getComputedStyle(document.activeElement).outlineStyle === 'solid'"
            )
            await check_options()
            assert base + "generated/umb_wasm_bg.wasm" in requests
            assert all(url.startswith(base) for url in requests)
            print("C/G: popup 3, options 8, offline, keyboard, only packaged resources")

            sw = await ctx.new_cdp_session(page)
            versions = {}

            def update(event):
                for v in event["versions"]:
                    if v["scriptURL"] == base + "worker.js":
                        versions[v["versionId"]] = v["runningStatus"]

            sw.on("ServiceWorker.workerVersionUpdated", update)
            await sw.send("ServiceWorker.enable")

            async def stop():
                old = await evaluate(await attach("worker.js"), "performance.timeOrigin")
                async with asyncio.timeout(5):
                    while "running" not in versions.values():
                        await asyncio.sleep(0.05)
                version = next(k for k, v in versions.items() if v == "running")
                await sw.send("ServiceWorker.stopWorker", {"versionId": version})
                await target("worker.js", False)
                return old

            old = await stop()
            await check_options()
            assert await evaluate(await attach("worker.js"), "performance.timeOrigin") > old
            other = await ctx.new_page()
            await other.goto(base + "popup.html")
            old = await stop()

            async def send(client, text):
                return await client.evaluate(
                    """async text => {
                    const id = crypto.randomUUID();
                    const r = await chrome.runtime.sendMessage({type:'count',id,text});
                    return [id === r.id, r.count];
                }""",
                    text,
                )

            assert await asyncio.gather(send(page, "Привет 👋"), send(other, "UMB")) == [[True, 8], [True, 3]]
            assert await evaluate(await attach("worker.js"), "performance.timeOrigin") > old
            print("D: worker stopped and replaced twice, concurrent IDs matched")
            assert await page.evaluate("""chrome.runtime.sendMessage({
                type:'count',id:crypto.randomUUID(),text:42})""") == {"error": "invalid"}
            await other.close()
            await page.bring_to_front()
            await page.evaluate("chrome.action.openPopup()")
            popup = await attach("popup.html")
            debugger = await attach("worker.js")
            await debugger("Debugger.enable")
            await debugger("Debugger.pause")
            await focus(popup, "warnings")
            await focus(popup, "automatic")
            await focus(popup, "run")
            await key(popup, "Enter")
            assert await evaluate(popup, "document.querySelector('output').dataset.state") == "pending"
            await page.bring_to_front()
            await target("popup.html", False)
            await debugger("Debugger.resume")
            await debugger("Debugger.disable")
            await page.evaluate("chrome.action.openPopup()")
            popup = await attach("popup.html")
            await focus(popup, "warnings")
            await focus(popup, "automatic")
            await focus(popup, "run")
            await key(popup, "Enter")
            async with asyncio.timeout(6):
                while not await evaluate(popup, "document.querySelector('output').innerText.endsWith('3')"):
                    await asyncio.sleep(0.05)
            await page.bring_to_front()
            await target("popup.html", False)
            print("E: invalid message rejected, popup closed pending, reopened successfully")

            manager = await ctx.new_page()
            await manager.goto("chrome://extensions/")
            if not await manager.locator("#devMode").evaluate("el => el.checked"):
                await manager.locator("#devMode").click()
            item = manager.locator("extensions-item").filter(has_text="Unfuck My Browser")
            binary = package / "generated/umb_wasm_bg.wasm"
            content = binary.read_bytes()
            for state in ("error", "ok"):
                await page.close()
                if state == "error":
                    binary.unlink()
                else:
                    binary.write_bytes(content)
                async with ctx.expect_event("serviceworker", timeout=8000):
                    await item.locator("#dev-reload-button").click(timeout=4000)
                page = await ctx.new_page()
                await page.goto(base + "options.html")
                await check_options(state)
            print("F: error without WASM, 8 after restoring and reloading")
            from tabs import check_tabs
            await check_tabs(ctx, page, attach, evaluate, target)
            from editing import check_editing
            sw = await ctx.new_cdp_session(page)
            versions.clear()
            sw.on("ServiceWorker.workerVersionUpdated", update)
            await sw.send("ServiceWorker.enable")
            await check_editing(ctx, page, stop)
        finally:
            await ctx.close()
    data = json.loads(netlog.read_text(encoding="utf-8"))
    events = [e["params"] for e in data["events"] if base in str(e.get("params"))]
    assert not any(e.get("url", "").startswith(("http:", "https:", "ws:", "wss:")) for e in events)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="umb-test-") as directory:
        asyncio.run(run(Path(directory)))
