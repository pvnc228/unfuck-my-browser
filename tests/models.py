"""P6 network boundary, real Chrome popup and synthetic HTTP receiver."""

import asyncio
import json
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from chrome import remote
from sessions import BASE, launch
from vault import inspect, vault


async def run(root, pw):
    calls = []

    async def receive(reader, writer):
        request = await reader.readline()
        headers = {}
        while line := (await reader.readline()).strip():
            name, value = line.split(b":", 1)
            headers[name.lower()] = value.strip()
        body = await reader.readexactly(int(headers.get(b"content-length", 0)))
        calls.append((request, headers, body))
        if len(calls) == 3:
            writer.write(
                b'HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n{"message":{"content":""}}'
            )
        elif len(calls) == 1:
            writer.write(
                b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n"
                b'Connection: close\r\n\r\n{"message":{"content":"fixture reply"}}'
            )
        else:
            writer.write(
                b"HTTP/1.1 307 Temporary Redirect\r\nLocation: /second\r\nContent-Length: 0\r\n\r\n"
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
        print(ctx.browser.version, flush=True)
        _, _, attach, evaluate = remote(
            cdp, options.url.removesuffix("options.html"), []
        )
        await options.locator("#ai-kind").select_option("anthropic")
        await options.locator("#ai-model").fill("fixture")
        marker = "fictional-test-key-718"
        logs = []
        ctx.on("console", lambda message: logs.append(message.text))
        await options.locator("#ai-key").fill(marker)
        await options.locator("#ai-save").click()
        await options.locator("#ai-key[placeholder*=Сохранён]").wait_for()
        assert await options.locator("#ai-key").input_value() == ""
        assert marker not in await inspect(options)
        await options.locator("#ai-save").click()
        await options.locator("#ai-save:enabled").wait_for()
        assert "Сохранён" in await options.locator("#ai-key").get_attribute(
            "placeholder"
        )
        page = await ctx.new_page()
        await page.goto(BASE + "draft")
        await page.evaluate("document.body.innerHTML='<textarea></textarea>'")
        field = page.locator("textarea")
        await field.fill("Hello sk-test_example")
        await field.focus()
        await options.evaluate("chrome.action.openPopup()")
        popup = await attach("popup.html")

        async def click(name):
            await evaluate(popup, f"document.querySelector('#ai-{name}').click()")

        async def wait(expression):
            async with asyncio.timeout(6):
                while not await evaluate(popup, expression):
                    await asyncio.sleep(0.05)

        async def denied():
            await wait(
                "document.querySelector('#model-popup p').innerText.includes('недоступен')"
            )

        async def preview():
            await click("preview")
            await wait("!document.querySelector('#ai-send').hidden")
            assert (
                await evaluate(popup, "document.querySelector('pre').textContent")
                == "Hello [REDACTED]"
            )

        async def save(sites):
            await options.evaluate(
                """([origin,sites]) => {
                const el = name => document.querySelector('#ai-'+name);
                el('kind').value='ollama';el('kind').onchange();
                el('model').value='fixture';el('base').value=origin;
                el('mode').value='allow';el('sites').value=sites;
                el('save').click();
            }""",
                [origin, sites],
            )
            await options.locator("#ai-save:enabled").wait_for()
            assert await options.locator("#ai-status").inner_text() == "Сохранено."

        await click("preview")
        await denied()
        await wait("document.querySelector('#site-mode').textContent === 'Модель выключена'")
        await save("other.invalid")
        await wait("document.querySelector('#site-mode').textContent === 'Сайт запрещён'")
        await click("preview")
        await denied()
        await save("umb.invalid")
        await wait("document.querySelector('#site-mode').textContent === 'Вручную'")
        await field.evaluate("e => e.name='otp'")
        await click("preview")
        await denied()
        assert await evaluate(
            popup, "document.querySelector('#model-popup p').innerText.includes('поле')"
        )
        await field.evaluate("e => e.name='draft'")
        await preview()
        await click("cancel")
        await preview()
        await field.evaluate("e => e.value+='a'")
        await click("send")
        await denied()
        assert not calls
        await field.evaluate("e => e.value=e.value.slice(0,-1)")
        # Pause the synthetic budget write, then the active-tab query in a second trial.
        worker_url = options.url.removesuffix("options.html") + "worker.js"
        worker = next(w for w in ctx.service_workers if w.url == worker_url)
        for pause_query in (False, True):
            await preview()
            await worker.evaluate("""pause_query => {
                delete globalThis.resumeWrite;
                const api = crypto.subtle;
                const encrypt = api.encrypt.bind(api);
                api.encrypt = async (algorithm, ...args) => {
                    if (new TextDecoder().decode(algorithm.additionalData) === "model/v1") {
                        api.encrypt = encrypt;
                        const pause = () => new Promise(resolve => { globalThis.resumeWrite = resolve });
                        if (pause_query) {
                            const query = chrome.tabs.query.bind(chrome.tabs);
                            chrome.tabs.query = async filter => {
                                if (filter.lastFocusedWindow) {
                                    chrome.tabs.query = query;
                                    await pause();
                                }
                                return query(filter);
                            };
                        } else await pause();
                    }
                    return encrypt(algorithm, ...args);
                };
            }""", pause_query)
            await click("send")
            async with asyncio.timeout(5):
                while not await worker.evaluate("!!globalThis.resumeWrite"):
                    await asyncio.sleep(.02)
            await field.evaluate("e => e.value+='a'")
            await worker.evaluate("globalThis.resumeWrite()")
            await wait("document.querySelector('#model-popup p').innerText.includes('недоступен') || "
                       "document.querySelector('pre').textContent === 'fixture reply'")
            assert not calls, "stale draft reached receiver"
            await denied()
            totals = await options.evaluate("""() => new Promise(resolve => {
                const port = chrome.runtime.connect({name:'models'});
                port.onMessage.addListener(r => {port.disconnect();resolve(r.totals)});
                port.postMessage({action:'get'});
            })""")
            assert totals["day"] == 0 and totals["held"] == 0
            await field.evaluate("e => e.value=e.value.slice(0,-1)")
        await preview()
        await click("send")
        await wait("document.querySelector('pre').textContent === 'fixture reply'")
        [(request, headers, body)] = calls
        assert request.startswith(b"POST /api/chat ")
        assert not headers.keys() & {b"cookie", b"referer", b"authorization"}
        assert b"sk-test" not in body and b"umb.invalid" not in body
        assert json.loads(body)["messages"] == [
            {"role": "user", "content": "Hello [REDACTED]"}
        ]
        await preview()
        await click("send")
        await denied()
        assert len(calls) == 2
        await preview()
        await click("send")
        await wait(
            "document.querySelector('#model-popup p').textContent === 'Пустой ответ модели'"
        )
        assert await evaluate(popup, "document.querySelector('#ai-send').hidden")
        await preview()
        await save("other.invalid")
        await denied()
        await save("umb.invalid")
        await preview()
        await page.evaluate("history.pushState(null, '', '/changed')")
        await click("send")
        await denied()
        # Real availability first. A synthetic implementation tests the success path without a download.
        print(
            "Prompt API:",
            await evaluate(
                popup, "globalThis.LanguageModel?.availability() ?? 'absent'"
            ),
        )
        await options.evaluate("""() => {
            const kind = document.querySelector('#ai-kind');
            kind.value='builtin';kind.onchange();
            document.querySelector('#ai-save').click();
        }""")
        await options.locator("#ai-save:enabled").wait_for()
        await evaluate(
            popup,
            """Object.defineProperty(globalThis, 'LanguageModel', {value:{
            availability: async options => options.expectedOutputs[0].languages[0]==='en' ? 'available' : 'unavailable',
            create: async () => ({prompt: async text => 'fixture '+text, destroy: () => {globalThis.destroyed=true}})
        }}); true""",
        )
        await preview()
        await click("send")
        await wait(
            "globalThis.destroyed && document.querySelector('pre').textContent === 'fixture Hello [REDACTED]'"
        )
        await preview()
        await vault(options, "lock")
        await wait("document.querySelector('#ai-send').hidden")
        await click("complete")
        await wait(
            "document.querySelector('#model-popup p').innerText.includes('заблокировано')"
        )
        assert len(calls) == 3
        assert origin not in await inspect(options)
        print(
            "Offline, allowlist, OTP, cancel, stale draft, masked POST, redirect, settings and lock passed"
        )
    finally:
        server.close()
        await server.wait_closed()
        await ctx.close()

    assert all(marker not in line for line in logs)
    for path in (root / "profile").rglob("*"):
        if path.is_file():
            data = path.read_bytes()
            assert marker.encode() not in data and marker.encode("utf-16le") not in data, path.name
    print("No literal test key in browser console or closed profile")


async def missing_grant(root, pw):
    """Use the production manifest and exercise a stored setting without its host grant."""
    shutil.copytree("dist", root / "extension")
    ctx, cdp, options = await launch(pw, root, loopback=True)
    try:
        _, _, attach, evaluate = remote(
            cdp, options.url.removesuffix("options.html"), []
        )
        assert not await options.evaluate(
            "chrome.permissions.contains({origins:['http://127.0.0.1/*']})"
        )
        result = await options.evaluate("""() => new Promise(resolve => {
            const port = chrome.runtime.connect({name:'models'});
            port.onMessage.addListener(msg => {port.disconnect();resolve(msg)});
            port.postMessage({action:'save',config:{kind:'ollama',base:'http://127.0.0.1:11434',
                key:'', model:'fixture', mode:'allow', sites:'umb.invalid'}});
        })""")
        assert result == {"saved": True}
        page = await ctx.new_page()
        await page.goto(BASE + "draft")
        await page.evaluate("document.body.innerHTML='<textarea></textarea>'")
        await page.locator("textarea").fill("ordinary draft")
        await options.evaluate("chrome.action.openPopup()")
        popup = await attach("popup.html")
        await evaluate(popup, "document.querySelector('#ai-preview').click()")
        async with asyncio.timeout(5):
            while not await evaluate(
                popup,
                "document.querySelector('#model-popup p').innerText.includes('недоступен')",
            ):
                await asyncio.sleep(0.05)
        assert await evaluate(
            popup,
            "document.querySelector('pre').textContent === '' && document.querySelector('#ai-send').hidden",
        )
        assert await evaluate(
            popup, "document.querySelector('#site-mode').textContent === 'Нужен доступ к API'"
        )
        print("Production manifest denied preview without host grant")
    finally:
        await ctx.close()


async def preparation(root, pw):
    """Instrument only the disposable isolated world. No model or API grant needed."""
    package = root / "extension"
    shutil.copytree("dist", package)
    with (package / "typing.js").open("a", encoding="utf-8") as script:
        script.write("""
;(() => {
  const state = () => document.documentElement.dataset;
  const connect = chrome.runtime.connect.bind(chrome.runtime);
  chrome.runtime.connect = options => {
    const port = connect(options);
    if (options.name === "prepare-model") {
      port.onDisconnect.addListener(() => state().closed = "yes");
    }
    return port;
  };
  Object.defineProperty(globalThis, "LanguageModel", { value: {
    availability: async () => { state().checked = "yes"; return "available"; },
    create: ({signal}) => new Promise(resolve => {
      state().started = "yes";
      signal.addEventListener("abort", () => {
        state().aborted = "yes";
        resolve({destroy() { state().destroyed = "yes"; }});
      });
    })
  }});
})();
""")
    ctx, cdp, options = await launch(pw, root)
    try:
        _, close_popup, attach, evaluate = remote(
            cdp, options.url.removesuffix("options.html"), []
        )
        page = await ctx.new_page()
        page.set_default_timeout(5000)
        await page.goto(BASE + "warm")
        await page.evaluate(
            "document.body.innerHTML='<textarea></textarea><input type=password>'"
        )

        async def configure(mode="allow", sites="umb.invalid", kind="builtin"):
            saved = await options.evaluate(
                """([mode,sites,kind]) => new Promise(resolve => {
                const port = chrome.runtime.connect({name:'models'});
                port.onMessage.addListener(msg => {port.disconnect();resolve(msg.saved)});
                port.postMessage({action:'save',config:{kind,mode,sites,model:'en',key:'',
                    base:kind==='ollama'?'http://127.0.0.1:11434':''}});
            })""",
                [mode, sites, kind],
            )
            assert saved

        async def focus(allowed):
            await page.evaluate("""() => {
                document.querySelector('input').focus();
                const data = document.documentElement.dataset;
                for (const key of Object.keys(data)) delete data[key];
                document.querySelector('textarea').focus();
            }""")
            await page.locator(
                "html[data-started]" if allowed else "html[data-closed]"
            ).wait_for()
            if not allowed:
                assert await page.locator("html").get_attribute("data-checked") is None

        async def cancelled():
            await page.locator("html[data-aborted][data-destroyed]").wait_for()

        await focus(False)
        await configure(kind="ollama")
        await focus(False)
        await configure(sites="other.invalid")
        await focus(False)
        await configure()
        await focus(True)
        await page.locator("input").focus()
        await cancelled()
        await page.locator("textarea").evaluate(
            "el => el.value='Hello sk-test_example'"
        )
        await focus(True)
        await options.evaluate("chrome.action.openPopup()")
        popup = await attach("popup.html")
        await evaluate(popup, "document.querySelector('#ai-preview').click()")
        async with asyncio.timeout(5):
            while not await evaluate(
                popup,
                "document.querySelector('#model-popup p').textContent.includes('Подготавливаем')",
            ):
                await asyncio.sleep(0.05)
        assert await evaluate(
            popup,
            "document.querySelector('#ai-send').hidden && document.querySelector('pre').textContent === 'Hello [REDACTED]'",
        )
        await configure(mode="off")
        await cancelled()
        async with asyncio.timeout(5):
            while not await evaluate(
                popup, "!document.querySelector('#ai-preview').disabled"
            ):
                await asyncio.sleep(0.05)
        assert await evaluate(
            popup,
            "document.querySelector('#ai-send').hidden && !document.querySelector('pre').textContent",
        )
        await close_popup(popup, options)
        await page.bring_to_front()
        await focus(False)
        await configure()
        await focus(True)
        await vault(options, "lock")
        await cancelled()
        await focus(False)
        print(
            "Simulated preparation in Chrome: provider, site, field change, Offline and lock passed"
        )
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-model-") as directory:
        async with async_playwright() as pw:
            await preparation(Path(directory) / "preparation", pw)
            await missing_grant(Path(directory) / "optional", pw)
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
