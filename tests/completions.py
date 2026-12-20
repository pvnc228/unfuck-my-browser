"""P7 popup, loopback and simulated on-device completions in disposable Chrome."""

import asyncio
import json
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from chrome import remote
from sessions import BASE, launch
from vault import inspect, vault

TIP = "[data-umb-completion-tip]"
HTML = """<form><h2>Topic</h2><div role="log"><p>Old</p><p>First</p>
<p>Second</p><p>Third sk-pretendtoken</p></div>
<textarea name="draft"></textarea><button>Next</button></form>"""


async def manual(root, pw):
    calls = []
    received = asyncio.Event()
    cancelled = asyncio.Event()

    async def receive(reader, writer):
        headers = (await reader.readuntil(b"\r\n\r\n")).lower()
        size = int(headers.split(b"content-length: ")[1].splitlines()[0])
        body = json.loads(await reader.readexactly(size))
        calls.append(body["messages"][0]["content"])
        if not received.is_set():
            received.set()
            try:
                assert await reader.read(1) == b""
            except ConnectionResetError:
                pass
            finally:
                writer.close()
            cancelled.set()
            return
        writer.write(
            b'HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n{"message":{"content":" world"}}'
        )
        await writer.drain()
        writer.close()

    server = await asyncio.start_server(receive, "127.0.0.1", 0)
    origin = "http://127.0.0.1:" + str(server.sockets[0].getsockname()[1])
    package = root / "extension"
    shutil.copytree("dist", package)
    path = package / "manifest.json"
    manifest = json.loads(path.read_text())
    manifest["host_permissions"] = ["http://127.0.0.1/*"]
    manifest["optional_host_permissions"].remove("http://127.0.0.1/*")
    path.write_text(json.dumps(manifest))
    ctx, cdp, options = await launch(pw, root, loopback=True)
    try:
        target, _, attach, evaluate = remote(
            cdp, options.url.removesuffix("options.html"), []
        )
        await options.locator("#ai-kind").select_option("ollama")
        await options.locator("#ai-base").fill(origin)
        await options.locator("#ai-model").fill("fixture")
        await options.locator("#ai-mode").select_option("allow")
        await options.locator("#ai-sites").fill("umb.invalid")
        await options.locator("#ai-context").select_option("page")
        await options.locator("#ai-rules").fill("Briefly")
        await options.locator("#ai-domains").fill(
            "UMB.invalid Formal\nother.invalid Unrelated"
        )
        await options.locator("#ai-save").click()
        await options.locator("#ai-save:enabled").wait_for()
        assert "Briefly" not in await inspect(options)
        page = await ctx.new_page()
        page.set_default_timeout(4000)
        await page.goto(BASE + "manual")
        await page.evaluate("html => document.body.innerHTML=html", HTML)
        field = page.locator("textarea")
        await field.fill("Hello")
        await field.press("End")
        await options.evaluate("chrome.action.openPopup()")
        popup = await attach("popup.html")

        async def click(name):
            await evaluate(popup, f"document.querySelector('#ai-{name}').click()")

        async def wait(expression):
            async with asyncio.timeout(5):
                while not await evaluate(popup, expression):
                    await asyncio.sleep(0.05)

        async def preview():
            await click("complete")
            await wait("!document.querySelector('#ai-send').hidden")
            prompt = await evaluate(popup, "document.querySelector('pre').textContent")
            for marker in [
                "Briefly",
                "Formal",
                "First",
                "Third",
                "Topic",
                "[REDACTED]",
                "Hello",
            ]:
                assert marker in prompt, marker
            for marker in ["Old", "sk-pretend", "Unrelated"]:
                assert marker not in prompt, marker
            return prompt

        await preview()
        await page.evaluate(
            "document.querySelector('[role=log]').replaceWith(document.querySelector('[role=log]').cloneNode(true))"
        )
        await click("send")
        await wait(
            "document.querySelector('#model-popup p').innerText.includes('недоступен')"
        )
        assert not calls
        await page.evaluate("document.querySelector('[role=log]').remove()")
        await click("complete")
        await wait("!document.querySelector('#ai-send').hidden")
        prompt = await evaluate(popup, "document.querySelector('pre').textContent")
        assert "Topic" in prompt and "Third" not in prompt
        await click("cancel")
        await page.evaluate(
            """html => {
            const temp = document.createElement('template');
            temp.innerHTML = html;
            document.querySelector('textarea').before(temp.content.querySelector('[role=log]'));
        }""",
            HTML,
        )
        # Keep the receiver open. Editing must cancel the pending network request.
        pending = await preview()
        await click("send")
        await asyncio.wait_for(received.wait(), 5)
        await field.evaluate("e => e.dispatchEvent(new InputEvent('input', {bubbles:true}))")
        await asyncio.wait_for(cancelled.wait(), 5)
        await wait("document.querySelector('#model-popup p').innerText.includes('недоступен')")
        assert calls == [pending]
        calls.clear()
        expected = await preview()
        await click("send")
        await target("popup.html", False)
        await page.bring_to_front()
        await page.locator(TIP).wait_for()
        assert calls == [expected]
        assert (
            await page.evaluate("new FormData(document.forms[0]).get('draft')")
            == "Hello"
        )
        await page.keyboard.press("Tab")
        assert await field.input_value() == "Hello world"
        await page.keyboard.press("Control+z")
        assert await field.input_value() == "Hello"
        await page.keyboard.press("Tab")
        assert await page.evaluate("document.activeElement.tagName") == "BUTTON"
        await options.evaluate("""() => {
            const kind = document.querySelector('#ai-kind');
            kind.value='builtin'; kind.onchange();
            document.querySelector('#ai-context').value='draft';
            document.querySelector('#ai-save').click();
        }""")
        await options.locator("#ai-save:enabled").wait_for()
        await field.focus()
        await field.press("End")
        await options.evaluate("chrome.action.openPopup()")
        popup = await attach("popup.html")
        await evaluate(
            popup,
            """Object.defineProperty(globalThis, 'LanguageModel', {value:{
            availability: async () => 'available',
            create: async () => ({prompt: async () => ' again', destroy() {}})
        }}); true""",
        )
        await click("complete")
        await wait("!document.querySelector('#ai-send').hidden")
        prompt = await evaluate(popup, "document.querySelector('pre').textContent")
        assert "Topic" not in prompt and "Third" not in prompt
        await click("send")
        await target("popup.html", False)
        await page.bring_to_front()
        await page.locator(TIP).wait_for()
        await page.keyboard.press("Tab")
        assert await field.input_value() == "Hello again"
        assert calls == [expected]
        print(
            ctx.browser.version,
            "popup, context, encrypted rules, masked POST, Tab and undo passed",
        )
    finally:
        server.close()
        await server.wait_closed()
        await ctx.close()


async def automatic(root, pw):
    package = root / "extension"
    shutil.copytree("dist", package)
    with (package / "typing.js").open("a", encoding="utf-8") as script:
        script.write("""
Object.defineProperty(globalThis, "LanguageModel", {value: {
  availability: async () => "available",
  create: async () => {
    const state = document.documentElement.dataset;
    if (state.defer === "yes") {
      state.defer = "started";
      await new Promise(resolve => setTimeout(resolve, 600));
      return {destroy() { state.defer = "destroyed"; }};
    }
    return {destroy() {}, async prompt(text) {
    const data = document.documentElement.dataset;
    data.calls = String(Number(data.calls || 0) + 1);
    data.elapsed = String(performance.now() - Number(data.start));
    if (text.endsWith("slow")) {
      await new Promise(resolve => setTimeout(resolve, 1800));
      data.late = "yes";
      return " obsolete";
    }
    return " next";
  }}; }
}});
""")
    ctx, _, options = await launch(pw, root)
    try:
        page = await ctx.new_page()
        page.set_default_timeout(5000)
        await page.goto(BASE + "auto")
        await page.evaluate("html => document.body.innerHTML=html", HTML)
        field = page.locator("textarea")
        tip = page.locator(TIP)

        async def configure(trigger, daily=None):
            assert await options.evaluate(
                """([trigger,daily]) => new Promise(resolve => {
                const port = chrome.runtime.connect({name:'models'});
                port.onMessage.addListener(msg => {port.disconnect();resolve(msg.saved)});
                port.postMessage({action:'save',config:{kind:'builtin',mode:'allow',sites:'umb.invalid',
                  model:'en',key:'',base:'',trigger,context:'chat',daily:daily ?? undefined}});
            })""",
                [trigger, daily],
            )

        async def type_text(value):
            await field.fill("")
            await page.evaluate(
                "document.documentElement.dataset.start=performance.now()"
            )
            await page.keyboard.insert_text(value)

        await configure("fixed")
        await type_text("slow")
        await page.wait_for_function("document.documentElement.dataset.calls==='1'")
        assert float(await page.get_attribute("html", "data-elapsed")) >= 750
        await type_text("fresh")
        await tip.wait_for()
        await page.wait_for_function("document.documentElement.dataset.late==='yes'")
        await page.keyboard.press("Tab")
        assert await field.input_value() == "fresh next"
        await configure("fixed", daily=2)
        await type_text("blocked")
        await asyncio.sleep(1.3)
        assert await page.get_attribute("html", "data-calls") == "2"
        assert await tip.count() == 0
        await configure("fixed")
        await page.evaluate("document.documentElement.dataset.defer='yes'")
        await type_text("abort")
        await page.wait_for_function(
            "document.documentElement.dataset.defer==='started'"
        )
        await page.keyboard.press("Escape")
        await page.wait_for_function(
            "document.documentElement.dataset.defer==='destroyed'"
        )
        assert await tip.count() == 0
        await configure("adaptive")
        await type_text("dismiss")
        await tip.wait_for()
        await page.keyboard.press("Escape")
        await tip.wait_for(state="detached")
        await type_text("second")
        await tip.wait_for()
        await page.keyboard.press("Escape")
        await type_text("backoff")
        await tip.wait_for()
        assert float(await page.get_attribute("html", "data-elapsed")) >= 1450
        await page.keyboard.press("Tab")
        assert await field.input_value() == "backoff next"
        await type_text("dismiss")
        await tip.wait_for()
        assert float(await page.get_attribute("html", "data-elapsed")) < 1400
        await page.keyboard.press("Escape")
        await page.keyboard.press("Shift+Tab")
        assert await field.input_value() == "dismiss"
        await type_text("changed")
        await tip.wait_for()
        await page.evaluate(
            "document.querySelector('[role=log] p:last-child').textContent='Different'"
        )
        await page.keyboard.press("Tab")
        assert await field.input_value() == "changed"
        await configure("fixed")
        await type_text("caret")
        await tip.wait_for()
        await field.evaluate("e => e.setSelectionRange(1,1)")
        await page.keyboard.press("Tab")
        assert await field.input_value() == "caret"
        await type_text("focus")
        await tip.wait_for()
        await page.locator("button").focus()
        await tip.wait_for(state="detached")
        await page.evaluate(
            "document.body.style.height='300vh'; document.body.style.zoom='125%'"
        )
        await type_text("wrapped sentence " * 7)
        await tip.wait_for()
        box = await tip.bounding_box()
        assert box and 0 <= box["x"] <= page.viewport_size["width"] - box["width"]
        await page.evaluate("window.scrollBy(0, 100)")
        await tip.wait_for(state="detached")
        await page.evaluate("window.scrollTo(0, 0)")
        await type_text("disable")
        await tip.wait_for()
        await configure("manual")
        await tip.wait_for(state="detached")
        await configure("fixed")
        await type_text("lock")
        await tip.wait_for()
        await vault(options, "lock")
        await tip.wait_for(state="detached")
        print(
            "Simulated model in Chrome: delayed result, fixed/adaptive, Esc, context, settings and lock passed"
        )
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-inline-") as directory:
        async with async_playwright() as pw:
            await manual(Path(directory) / "manual", pw)
            await automatic(Path(directory) / "automatic", pw)


if __name__ == "__main__":
    asyncio.run(main())
