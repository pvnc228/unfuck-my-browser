"""P18 confirmed single-step agent in disposable Chrome with loopback provider."""

import asyncio
import html
import json
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from chrome import remote
from sessions import BASE, launch
from vault import inspect, vault

REQUEST_MARKER = "FictRequestMark927"
evaluate = None
TITLES = {
    "mail": "Fictional Mail — Inbox",
    "github1": "Fictional GitHub — Pull requests",
    "github2": "Fictional GitHub — Issues",
    "docs": "Fictional Docs",
    "home": "Fictional Home",
    "pinned": "Fictional GitHub Pinned",
    "news1": "Fictional News One",
    "news2": "Fictional News Two",
    "hostile": '<img src=x onerror="window.__pwned=1"> Fictional Hostile',
    "opened": "Fictional Opened",
    "active": "Fictional Active",
}
for index in range(1, 7):
    TITLES[f"bulk{index}"] = f"Fictional Bulk {index}"


class Receiver:
    def __init__(self):
        self.calls = []
        self.responses = asyncio.Queue()
        self.hang_started = asyncio.Event()
        self.hang_cancelled = asyncio.Event()
        self.server = None
        self.origin = ""

    async def start(self):
        self.server = await asyncio.start_server(self.handle, "127.0.0.1", 0)
        self.origin = "http://127.0.0.1:" + str(self.server.sockets[0].getsockname()[1])

    async def stop(self):
        self.server.close()
        await self.server.wait_closed()

    async def handle(self, reader, writer):
        try:
            request = await reader.readline()
            headers = {}
            while line := (await reader.readline()).strip():
                name, value = line.split(b":", 1)
                headers[name.lower()] = value.strip()
            size = int(headers.get(b"content-length", 0))
            body = await reader.readexactly(size)
            content = json.loads(body)["messages"][0]["content"]
            self.calls.append({
                "request": request,
                "headers": headers,
                "body": body,
                "content": content,
            })
            try:
                item = await asyncio.wait_for(self.responses.get(), 5)
            except asyncio.TimeoutError:
                item = "{}"
            if isinstance(item, dict) and item.get("hang"):
                self.hang_started.set()
                try:
                    data = await asyncio.wait_for(reader.read(1), 10)
                    if data == b"":
                        self.hang_cancelled.set()
                except (asyncio.TimeoutError, ConnectionError):
                    pass
                writer.close()
                return
            if isinstance(item, dict) and item.get("redirect"):
                writer.write(
                    b"HTTP/1.1 307 Temporary Redirect\r\nLocation: /second\r\nContent-Length: 0\r\n\r\n"
                )
            elif isinstance(item, dict) and item.get("status"):
                status = int(item["status"])
                writer.write(
                    f"HTTP/1.1 {status} Error\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".encode()
                )
            else:
                payload = json.dumps({"message": {"content": item}}).encode()
                writer.write(
                    b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n"
                    + f"Content-Length: {len(payload)}\r\n\r\n".encode()
                    + payload
                )
            await writer.drain()
            writer.close()
        except (ConnectionError, asyncio.IncompleteReadError, json.JSONDecodeError):
            writer.close()


def worker_of(ctx):
    return [worker for worker in ctx.service_workers if worker.url.endswith("/worker.js")][-1]


async def instrument(ctx, window_id):
    await worker_of(ctx).evaluate(
        """windowId => {
        globalThis.agentWindowId = windowId;
        if (globalThis.instrumented) return;
        globalThis.instrumented = true;
        globalThis.tabCalls = [];
        for (const name of ['create', 'remove', 'update']) {
            const original = chrome.tabs[name].bind(chrome.tabs);
            chrome.tabs[name] = async (...args) => {
                globalThis.tabCalls.push([name, ...args]);
                return original(...args);
            };
        }
        globalThis.fetchCount = 0;
        globalThis.originalFetch = globalThis.fetch.bind(globalThis);
        globalThis.fetch = async (...args) => {
            globalThis.fetchCount++;
            if (globalThis.agentFetchMock) return globalThis.agentFetchMock(...args);
            return globalThis.originalFetch(...args);
        };
        const query = chrome.tabs.query.bind(chrome.tabs);
        chrome.tabs.query = async filter => {
            if (globalThis.incognitoActiveOverride && filter && filter.lastFocusedWindow) {
                return [{id: 999998, windowId: globalThis.agentWindowId,
                    url: 'https://umb.invalid/incognito-fake',
                    title: 'Fictional Incognito Active', incognito: true, active: true,
                    status: 'complete', pinned: false}];
            }
            const result = await query(filter);
            if (filter && typeof filter.windowId === 'number' && filter.windowId === globalThis.agentWindowId) {
                return [...result, {id: 999999, windowId: filter.windowId,
                    url: 'https://umb.invalid/incognito-fake',
                    title: 'Fictional GitHub Incognito', incognito: true, active: false, pinned: false}];
            }
            return result;
        };
    }""",
        window_id,
    )


async def tab_calls(ctx):
    return await worker_of(ctx).evaluate("globalThis.tabCalls || []")


async def reset_tab_calls(ctx):
    await worker_of(ctx).evaluate("globalThis.tabCalls = []")


async def fetch_count(ctx):
    return await worker_of(ctx).evaluate("globalThis.fetchCount || 0")


async def check_prompt(content, request, masked, absent):
    assert content.endswith("\nRequest: " + masked), content[-120:]
    static = content[: -len("\nRequest: " + masked)]
    assert static.startswith("Plan one browser tab action from the user's request.")
    for action in ("open_tab", "close_active_tab", "close_tabs", "switch_tab", "none"):
        assert '"action":"' + action + '"' in static
    for marker in [request, masked, *absent]:
        if marker not in (request, masked):
            assert marker not in content, marker
    for marker in absent:
        assert marker not in static, marker


async def wait(popup, expression, timeout=6):
    async with asyncio.timeout(timeout):
        while not await evaluate(popup, expression):
            await asyncio.sleep(0.05)


async def wait_until(predicate, timeout=6):
    async with asyncio.timeout(timeout):
        while not await predicate():
            await asyncio.sleep(0.05)


async def click(popup, selector):
    await evaluate(popup, f"document.querySelector({json.dumps(selector)}).click(); true")


async def text_of(popup, selector):
    return await evaluate(popup, f"document.querySelector({json.dumps(selector)})?.textContent ?? ''")


async def set_request(popup, value):
    await evaluate(
        popup,
        "(() => { const input = document.querySelector('#agent-request');"
        f"input.value = {json.dumps(value)};"
        "input.dispatchEvent(new Event('input', {bubbles: true})); return true; })()",
    )


async def open_details(popup):
    await evaluate(
        popup,
        "(() => { const details = document.querySelector('#agent');"
        "if (!details.open) details.querySelector('summary').click(); return details.open; })()",
    )


async def start_preview(popup, request):
    await set_request(popup, request)
    await click(popup, "#agent-preview")
    await wait(popup, "!document.querySelector('#agent-send').hidden || "
        "document.querySelector('#agent-status').dataset.state === 'error' || "
        "document.querySelector('#agent-cancel').hidden")


async def prepare(popup, request, reply, terminal="run"):
    await start_preview(popup, request)
    await wait(popup, "!document.querySelector('#agent-send').hidden")
    await click(popup, "#agent-send")
    if terminal == "run":
        await wait(popup, "!document.querySelector('#agent-run').hidden")
    else:
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")


async def run_plan(root, pw):
    global evaluate
    receiver = Receiver()
    await receiver.start()
    package = root / "extension"
    shutil.copytree("dist", package)
    manifest_path = package / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    manifest["host_permissions"] = ["http://127.0.0.1/*", "https://model.invalid/*"]
    manifest["optional_host_permissions"].remove("http://127.0.0.1/*")
    manifest_path.write_text(json.dumps(manifest))
    ctx, cdp, options = await launch(pw, root, loopback=True)
    logs = []
    ctx.on("console", lambda message: logs.append(message.text))
    try:
        print(ctx.browser.version, flush=True)
        base_url = options.url.removesuffix("options.html")
        _, close, attach, evaluate = remote(cdp, base_url, [])
        async def popup_alive():
            targets = (await cdp.send("Target.getTargets"))["targetInfos"]
            return any(target["url"] == base_url + "popup.html" for target in targets)
        window_id = await options.evaluate("chrome.tabs.getCurrent().then(tab => tab.windowId)")
        await instrument(ctx, window_id)

        async def route_fixture(route):
            url = route.request.url
            path = url.split("umb.invalid/", 1)[1].split("?")[0] if "umb.invalid/" in url else ""
            title = TITLES.get(path, "Fictional Fixture " + path)
            body = f"<!doctype html><meta charset='utf-8'><title>{html.escape(title)}</title>"
            body += f"<body>Fictional page {html.escape(path)}"
            if path == "mail":
                body += "<p>FICTIONAL-SELECTION-ONLY-741</p>"
            body += "</body>"
            await route.fulfill(body=body, content_type="text/html")

        await ctx.unroute(BASE + "**")
        await ctx.route(BASE + "**", route_fixture)

        async def save_config(config):
            result = await options.evaluate(
                """config => new Promise(resolve => {
                const port = chrome.runtime.connect({name: 'models'});
                port.onMessage.addListener(message => { port.disconnect(); resolve(message); });
                port.postMessage({action: 'save', config});
            })""",
                config,
            )
            assert result == {"saved": True}, result

        async def ledger():
            return await options.evaluate(
                """() => new Promise(resolve => {
                const port = chrome.runtime.connect({name: 'models'});
                port.onMessage.addListener(message => { port.disconnect(); resolve(message.totals); });
                port.postMessage({action: 'get'});
            })"""
            )

        ollama = {
            "kind": "ollama",
            "base": receiver.origin,
            "model": "fixture",
            "key": "",
            "mode": "allow",
            "sites": "umb.invalid",
            "rules": "FICTIONAL-SITE-RULE-882",
            "domains": "umb.invalid FICTIONAL-DOMAIN-RULE-991",
            "context": "site",
        }
        await save_config(ollama)

        pages = {}
        for name in ["mail", "github1", "github2", "docs", "home"]:
            page = await ctx.new_page()
            await page.goto(BASE + name)
            pages[name] = page
        await pages["mail"].bring_to_front()
        await pages["mail"].evaluate("""() => {
            const p = document.querySelector('p');
            const range = document.createRange();
            range.selectNodeContents(p);
            const selection = getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        }""")

        async def tabs():
            return await options.evaluate(
                """windowId => chrome.tabs.query({windowId}).then(tabs => tabs.map(tab => ({
                id: tab.id, windowId: tab.windowId, url: tab.url, title: tab.title,
                active: tab.active, pinned: tab.pinned === true, incognito: tab.incognito === true
            })))""",
                window_id,
            )

        async def tab_for(path):
            async with asyncio.timeout(5):
                while True:
                    for tab in await tabs():
                        if tab["url"].startswith(BASE + path) and not tab["url"].endswith("/incognito-fake"):
                            return tab
                    await asyncio.sleep(0.05)

        async def activate(tab_id):
            await options.evaluate("id => chrome.tabs.update(id, {active: true})", tab_id)
            async with asyncio.timeout(5):
                while not any(tab["id"] == tab_id and tab["active"] for tab in await tabs()):
                    await asyncio.sleep(0.05)

        async def activate_path(path):
            tab = await tab_for(path)
            await activate(tab["id"])
            return tab

        async def open_popup():
            await options.evaluate("chrome.action.openPopup()")
            send = await attach("popup.html")
            await wait(send, "!!document.querySelector('#agent summary')?.textContent")
            return send

        async def close_current(popup):
            if not await popup_alive():
                return
            try:
                await close(popup, options)
            except Exception:
                pass
            await asyncio.sleep(0.05)

        async def press(popup, key, code, vk, text_key=""):
            for kind in ("keyDown", "keyUp"):
                await popup(
                    "Input.dispatchKeyEvent",
                    type=kind,
                    key=key,
                    code=code,
                    text=text_key if kind == "keyDown" else "",
                    windowsVirtualKeyCode=vk,
                )

        mail_tab = await tab_for("mail")
        popup = await open_popup()
        collapsed = await evaluate(popup, """(() => {
            const details = document.querySelector('#agent');
            const closed = !details.open;
            const height = details.getBoundingClientRect().height;
            const collapsedDocument = document.documentElement.scrollHeight;
            const requestHidden = document.querySelector('#agent-request').getBoundingClientRect().height === 0;
            details.querySelector('summary').click();
            return {closed, height, collapsedDocument, requestHidden, open: details.open,
                expanded: details.getBoundingClientRect().height,
                requestVisible: document.querySelector('#agent-request').getBoundingClientRect().height > 0,
                role: document.querySelector('#agent-status').getAttribute('role'),
                label: document.querySelector('#agent-label').textContent,
                preview: document.querySelector('#agent-preview').textContent};
        })()""")
        assert collapsed["closed"] and collapsed["open"], collapsed
        assert collapsed["expanded"] > collapsed["height"], collapsed
        assert collapsed["height"] <= 20, collapsed
        assert collapsed["collapsedDocument"] <= 600, collapsed
        assert collapsed["requestHidden"] and collapsed["requestVisible"] and collapsed["role"] == "status", collapsed
        assert collapsed["label"] == "Запрос" and collapsed["preview"] == "Показать запрос", collapsed
        await close_current(popup)

        # Non-popup senders cannot open the agent port, including popup.html in a tab.
        options_port = await options.evaluate(
            """(() => new Promise(resolve => {
            const port = chrome.runtime.connect({name: 'agent'});
            port.onDisconnect.addListener(() => resolve('disconnected'));
            port.onMessage.addListener(() => resolve('message'));
            setTimeout(() => resolve('alive'), 1500);
        }))()"""
        )
        assert options_port == "disconnected", options_port
        popup_tab = await ctx.new_page()
        await popup_tab.goto(base_url + "popup.html")
        tab_port = await popup_tab.evaluate(
            """(() => new Promise(resolve => {
            const port = chrome.runtime.connect({name: 'agent'});
            port.onDisconnect.addListener(() => resolve('disconnected'));
            port.onMessage.addListener(() => resolve('message'));
            setTimeout(() => resolve('alive'), 1500);
        }))()"""
        )
        assert tab_port == "disconnected", tab_port
        await popup_tab.close()

        await activate(mail_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        direct = await evaluate(
            popup,
            """(() => new Promise(resolve => {
            const port = chrome.runtime.connect({name: 'agent'});
            port.onMessage.addListener(message => { port.disconnect(); resolve(message); });
            port.postMessage({action: 'preview', request: 'bad \\ud800 request'});
            setTimeout(() => resolve({timeout: true}), 1500);
        }))()""",
        )
        assert direct == {"reason": "request"}, direct
        assert not receiver.calls

        # Simulated incognito popup context and incognito active tab are refused without requests.
        incognito_ui = await evaluate(popup, """(() => {
            const descriptor = Object.getOwnPropertyDescriptor(chrome.extension, 'inIncognitoContext');
            try { Object.defineProperty(chrome.extension, 'inIncognitoContext', {configurable: true, value: true}); }
            catch { return {supported: false}; }
            document.querySelector('#agent-preview').click();
            const result = {supported: true, status: document.querySelector('#agent-status').textContent,
                sendHidden: document.querySelector('#agent-send').hidden,
                cancelHidden: document.querySelector('#agent-cancel').hidden};
            if (descriptor) Object.defineProperty(chrome.extension, 'inIncognitoContext', descriptor);
            else delete chrome.extension.inIncognitoContext;
            return result;
        })()""")
        assert incognito_ui["supported"], incognito_ui
        assert incognito_ui == {"supported": True,
            "status": "Запрос недоступен. Проверьте доступ сайта и API.",
            "sendHidden": True, "cancelHidden": True}, incognito_ui
        assert not receiver.calls
        await worker_of(ctx).evaluate("globalThis.incognitoActiveOverride = true; true")
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Запрос недоступен. Проверьте доступ сайта и API.", status
        assert await evaluate(popup, "document.querySelector('#agent-send').hidden")
        assert not receiver.calls
        await worker_of(ctx).evaluate("globalThis.incognitoActiveOverride = false; true")

        # Preview masks and sends nothing; keyboard Enter previews and Esc cancels.
        await set_request(popup, f"Open fictional docs token=fiction-secret-441 {REQUEST_MARKER}")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        assert not receiver.calls
        assert await text_of(popup, "#agent-preview-text") == "Open fictional docs [REDACTED]"
        preview_status = await text_of(popup, "#agent-status")
        assert "скрыт" in preview_status and "umb.invalid" in preview_status, preview_status
        assert await evaluate(popup, "document.activeElement.id") == "agent-send"
        assert not await evaluate(popup, "document.querySelector('#agent-cancel').hidden")
        await click(popup, "#agent-cancel")
        await wait(popup, "document.querySelector('#agent-send').hidden && document.querySelector('#agent-cancel').hidden")
        assert not receiver.calls
        assert await evaluate(popup, "document.activeElement.id") == "agent-request"

        await set_request(popup, "Open fictional docs")
        await evaluate(popup, "document.querySelector('#agent-request').focus(); true")
        await press(popup, "Enter", "Enter", 13, "\r")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        assert not receiver.calls
        await press(popup, "Escape", "Escape", 27)
        await wait(popup, "document.querySelector('#agent-send').hidden && document.querySelector('#agent-cancel').hidden")
        assert await evaluate(popup, "document.activeElement.id") == "agent-request"

        # None reply plus exact loopback body with no page, selection, rules or metadata.
        receiver.responses.put_nowait('{"action":"none"}')
        await prepare(popup, f"Open fictional docs {REQUEST_MARKER}", None, terminal="terminal")
        assert len(receiver.calls) == 1
        call = receiver.calls[0]
        assert call["request"].startswith(b"POST /api/chat ")
        assert not call["headers"].keys() & {b"cookie", b"referer", b"authorization"}
        body = json.loads(call["body"])
        assert set(body) == {"model", "messages", "options", "stream"}
        assert body["model"] == "fixture" and body["stream"] is False
        assert body["messages"] == [{"role": "user", "content": call["content"]}]
        await check_prompt(
            call["content"],
            f"Open fictional docs {REQUEST_MARKER}",
            f"Open fictional docs {REQUEST_MARKER}",
            ["Fictional Mail", "Fictional GitHub", "Fictional Docs", "FICTIONAL-SELECTION-ONLY-741",
             "FICTIONAL-SITE-RULE-882", "FICTIONAL-DOMAIN-RULE-991", "Site rules", "/mail",
             "umb.invalid"],
        )
        status = await text_of(popup, "#agent-status")
        assert status == "Поддерживаемое действие с вкладками не найдено.", status
        assert await evaluate(popup, "document.activeElement.id") == "agent-status"
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
        assert not await tab_calls(ctx)

        # Disabled model and unadmitted site deny using existing statuses.
        for disabled_config in [{**ollama, "mode": "off"}, {**ollama, "sites": "other.invalid"}]:
            await save_config(disabled_config)
            before_calls = len(receiver.calls)
            await start_preview(popup, "Open fictional docs")
            status = await text_of(popup, "#agent-status")
            assert status == "Запрос недоступен. Проверьте доступ сайта и API.", status
            assert await evaluate(popup, "document.querySelector('#agent-send').hidden")
            assert len(receiver.calls) == before_calls
        await save_config(ollama)

        # Key-containing requests are rejected before any request.
        cloud_key = "fictional-key-718"
        await save_config({
            "kind": "openai", "base": "https://model.invalid/v1", "model": "fixture",
            "key": cloud_key, "mode": "allow", "sites": "umb.invalid",
        })
        before_calls = len(receiver.calls)
        await start_preview(popup, f"Open fictional docs {cloud_key}")
        status = await text_of(popup, "#agent-status")
        assert status == "Запрос содержит сохранённый ключ API. Уберите его и повторите.", status
        assert await evaluate(popup, "document.querySelector('#agent-send').hidden")
        assert len(receiver.calls) == before_calls
        await save_config(ollama)

        # Request bounds are enforced before requests.
        for bad_request in ["   ", "a" * 1025]:
            before_calls = len(receiver.calls)
            await start_preview(popup, bad_request)
            status = await text_of(popup, "#agent-status")
            assert status == "Введите запрос длиной до 1024 символов.", status
            assert len(receiver.calls) == before_calls

        # Provider errors and redirects abort once without retry or fallback.
        for failure_reply in [{"status": 500}, {"redirect": True}]:
            before_calls = len(receiver.calls)
            receiver.responses.put_nowait(failure_reply)
            await prepare(popup, "Open fictional docs", None, terminal="terminal")
            status = await text_of(popup, "#agent-status")
            assert status == ("Не удалось выполнить запрос. Проверьте модель и доступ к сайту и повторите."), status
            assert len(receiver.calls) == before_calls + 1
            assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
            assert not await tab_calls(ctx)

        # open_tab: deterministic preview and exactly one tabs.create call.
        await reset_tab_calls(ctx)
        receiver.responses.put_nowait('{"action":"open_tab","url":"https://umb.invalid/opened"}')
        await prepare(popup, "Open fictional opened", None, terminal="run")
        plan_text = await text_of(popup, "#agent-plan")
        assert "Открыть вкладку: https://umb.invalid/opened · umb.invalid" in plan_text, plan_text
        assert await evaluate(popup, "document.activeElement.id") == "agent-run"
        assert not await tab_calls(ctx)
        await click(popup, "#agent-run")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Открыта вкладка https://umb.invalid/opened", status
        calls = await tab_calls(ctx)
        assert len(calls) == 1 and calls[0][0] == "create", calls
        assert calls[0][1]["url"] == "https://umb.invalid/opened" and calls[0][1]["active"] is True
        assert calls[0][1]["windowId"] == window_id
        opened = await tab_for("opened")
        assert opened["active"]
        await close_current(popup)

        # close_tabs: pinned, non-HTTP and injected incognito tabs stay untouched.
        pinned_page = await ctx.new_page()
        await pinned_page.goto(BASE + "pinned")
        pinned_tab = await tab_for("pinned")
        await options.evaluate("id => chrome.tabs.update(id, {pinned: true})", pinned_tab["id"])
        non_http = await ctx.new_page()
        await non_http.goto("about:blank")
        await non_http.evaluate("document.title = 'Fictional GitHub NonHTTP'")
        await activate_path("mail")
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)
        tab_before = {tab["id"] for tab in await tabs()}
        receiver.responses.put_nowait('{"action":"close_tabs","query":"github"}')
        await prepare(popup, "Close fictional github tabs", None, terminal="run")
        plan_text = await text_of(popup, "#agent-plan")
        assert "Закрыть вкладки (2):" in plan_text, plan_text
        assert "Fictional GitHub — Pull requests" in plan_text and "Fictional GitHub — Issues" in plan_text
        assert "Fictional GitHub Pinned" not in plan_text
        assert "Fictional GitHub Incognito" not in plan_text
        assert "Вкладки закроются без сохранения." in plan_text
        await click(popup, "#agent-run")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Закрыто вкладок: 2", status
        calls = await tab_calls(ctx)
        assert len(calls) == 1 and calls[0][0] == "remove" and isinstance(calls[0][1], list), calls
        assert len(calls[0][1]) == 2
        remaining = {tab["id"]: tab for tab in await tabs()}
        assert pinned_tab["id"] in remaining and remaining[pinned_tab["id"]]["pinned"]
        assert "about:blank" in [tab["url"] for tab in remaining.values()]
        assert non_http.url == "about:blank"
        for removed_id in calls[0][1]:
            assert removed_id in tab_before and removed_id not in remaining
        await close_current(popup)

        # More than five matches refuse without Run or action.
        bulk_pages = []
        for index in range(1, 7):
            page = await ctx.new_page()
            await page.goto(BASE + f"bulk{index}")
            bulk_pages.append(page)
        await activate_path("mail")
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)
        receiver.responses.put_nowait('{"action":"close_tabs","query":"bulk"}')
        await prepare(popup, "Close fictional bulk tabs", None, terminal="terminal")
        status = await text_of(popup, "#agent-status")
        assert status == "Подходит больше 5 вкладок. Уточните запрос.", status
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
        assert not await tab_calls(ctx)
        for page in bulk_pages:
            await page.close()
        await non_http.close()
        await close_current(popup)

        # Pinned active tab is refused; close_active_tab works once.
        await activate(pinned_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        receiver.responses.put_nowait('{"action":"close_active_tab"}')
        await prepare(popup, "Close the active tab", None, terminal="terminal")
        status = await text_of(popup, "#agent-status")
        assert status == "Закреплённые вкладки не закрываются. Снимите закрепление или выберите другой запрос.", status
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
        assert not await tab_calls(ctx)
        if await popup_alive():
            await close(popup, options)
        active_page = await ctx.new_page()
        await active_page.goto(BASE + "active")
        active_tab = await tab_for("active")
        await activate(active_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)
        receiver.responses.put_nowait('{"action":"close_active_tab"}')
        await prepare(popup, "Close active fictional page", None, terminal="run")
        plan_text = await text_of(popup, "#agent-plan")
        assert "Закрыть вкладку: Fictional Active · umb.invalid" in plan_text, plan_text
        assert "Вкладки закроются без сохранения." in plan_text
        await click(popup, "#agent-run")
        async with asyncio.timeout(5):
            while active_tab["id"] in {tab["id"] for tab in await tabs()}:
                await asyncio.sleep(0.05)
        calls = await tab_calls(ctx)
        assert len(calls) == 1 and calls[0][0] == "remove" and calls[0][1] == active_tab["id"], calls
        if await popup_alive():
            status = await text_of(popup, "#agent-status")
            assert status == "Закрыта вкладка Fictional Active · umb.invalid", status
            await close(popup, options)

        # switch_tab: unique match, pinned allowed, already active is a no-op.
        home_tab = await activate_path("home")
        docs_tab = await tab_for("docs")
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)
        receiver.responses.put_nowait('{"action":"switch_tab","query":"docs"}')
        await prepare(popup, "Switch to fictional docs", None, terminal="run")
        plan_text = await text_of(popup, "#agent-plan")
        assert "Перейти к вкладке: Fictional Docs · umb.invalid" in plan_text, plan_text
        await click(popup, "#agent-run")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Открыта вкладка Fictional Docs · umb.invalid", status
        calls = await tab_calls(ctx)
        assert len(calls) == 1 and calls[0] == ["update", docs_tab["id"], {"active": True}], calls
        assert any(tab["id"] == docs_tab["id"] and tab["active"] for tab in await tabs())
        if await popup_alive():
            await close(popup, options)
        await activate(docs_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)
        receiver.responses.put_nowait('{"action":"switch_tab","query":"docs"}')
        await prepare(popup, "Switch to fictional docs", None, terminal="run")
        plan_text = await text_of(popup, "#agent-plan")
        assert "Эта вкладка уже активна." in plan_text, plan_text
        await click(popup, "#agent-run")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Вкладка уже активна: Fictional Docs · umb.invalid", status
        assert not await tab_calls(ctx)
        if await popup_alive():
            await close(popup, options)

        await activate(home_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)
        receiver.responses.put_nowait('{"action":"switch_tab","query":"pinned"}')
        await prepare(popup, "Switch to fictional pinned tab", None, terminal="run")
        await click(popup, "#agent-run")
        async with asyncio.timeout(5):
            while not any(tab["id"] == pinned_tab["id"] and tab["active"] for tab in await tabs()):
                await asyncio.sleep(0.05)
        assert await tab_calls(ctx) == [["update", pinned_tab["id"], {"active": True}]]
        if await popup_alive():
            status = await text_of(popup, "#agent-status")
            assert status == "Открыта вкладка Fictional GitHub Pinned · umb.invalid", status
            await close(popup, options)
        await activate(home_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)

        for query, expected in [
            ("missing", "Подходящие вкладки не найдены. Переформулируйте запрос или сначала откройте вкладку."),
            ("fictional", "Подходит несколько вкладок. Уточните запрос."),
        ]:
            receiver.responses.put_nowait(json.dumps({"action": "switch_tab", "query": query}))
            await prepare(popup, "Switch to " + query, None, terminal="terminal")
            status = await text_of(popup, "#agent-status")
            assert status == expected, status
            assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
            assert not await tab_calls(ctx)

        # Non-HTTP active tabs fail closed before any request.
        await close_current(popup)
        blank = await ctx.new_page()
        await blank.goto("about:blank")
        await blank.evaluate("document.title = 'Fictional Blank'")
        blank_tab = next(tab for tab in await tabs() if tab["url"] == "about:blank")
        await activate(blank_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        await start_preview(popup, "Close active tab")
        status = await text_of(popup, "#agent-status")
        assert status == "Страница недоступна", status
        assert await evaluate(popup, "document.querySelector('#agent-send').hidden")
        await close_current(popup)
        await blank.close()
        await activate_path("home")

        # Malformed, forbidden and unknown proposals never touch tabs or render raw output.
        await activate_path("home")
        popup = await open_popup()
        await open_details(popup)
        snapshot = [(tab["id"], tab["url"], tab["title"]) for tab in await tabs()]
        bad_replies = [
            "RAW_MARKER here is prose",
            '```json\n{"action":"none"}\n```',
            '{"action":"none","extra":"RAW_MARKER"}',
            '{"action":"click","query":"x"}',
            '{"action":"close_active_tab","action":"none"}',
            '{"action":"open_tab","url":"javascript:alert(1)"}',
            '{"action":"open_tab","url":"https://user:pass@example.test/"}',
            '{"action":"close_tabs","query":"' + "a" * 129 + '"}',
        ]
        for bad in bad_replies:
            await reset_tab_calls(ctx)
            receiver.responses.put_nowait(bad)
            await prepare(popup, "Fictional malformed request", None, terminal="terminal")
            status = await text_of(popup, "#agent-status")
            assert status == "Модель не вернула поддерживаемое действие. Вкладки не изменены.", status
            assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
            assert not await tab_calls(ctx)
            agent_text = await text_of(popup, "#agent")
            assert "RAW_MARKER" not in agent_text and "javascript:alert" not in agent_text
            assert [(tab["id"], tab["url"], tab["title"]) for tab in await tabs()] == snapshot

        # Stale plan: target title change drops the plan via tab events.
        docs_page = pages["docs"]
        receiver.responses.put_nowait('{"action":"switch_tab","query":"docs"}')
        await prepare(popup, "Switch to fictional docs", None, terminal="run")
        await docs_page.evaluate("document.title = 'Fictional Docs Renamed'")
        await wait(popup, "document.querySelector('#agent-status').textContent.includes('изменились')")
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
        assert not await tab_calls(ctx)
        await docs_page.evaluate("document.title = 'Fictional Docs'")

        # Stale plan: new matching target appears without activating it, Run requery refuses.
        await close_current(popup)
        news1 = await ctx.new_page()
        await news1.goto(BASE + "news1")
        spare = await ctx.new_page()
        await spare.goto(BASE + "spare")
        await activate(home_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)
        receiver.responses.put_nowait('{"action":"close_tabs","query":"news"}')
        await prepare(popup, "Close fictional news", None, terminal="run")
        await spare.evaluate("document.title = 'Fictional News Two'")
        async with asyncio.timeout(5):
            while not any(tab["title"] == "Fictional News Two" for tab in await tabs()):
                await asyncio.sleep(0.05)
        await click(popup, "#agent-run")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Вкладки, настройки или разрешения изменились. Покажите запрос заново.", status
        assert not await tab_calls(ctx)
        await spare.close()
        await news1.close()

        # Stale plan: active tab change and settings save.
        await close_current(popup)
        await activate(home_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)
        receiver.responses.put_nowait('{"action":"open_tab","url":"https://umb.invalid/after-change"}')
        await prepare(popup, "Open fictional after change", None, terminal="run")
        await activate(docs_tab["id"])
        await wait(popup, "document.querySelector('#agent-status').textContent.includes('изменились')")
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
        assert not await tab_calls(ctx)
        await close_current(popup)
        await activate(home_tab["id"])
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)

        receiver.responses.put_nowait('{"action":"switch_tab","query":"docs"}')
        await prepare(popup, "Switch to fictional docs", None, terminal="run")
        await save_config(ollama)
        await wait(popup, "document.querySelector('#agent-status').textContent.includes('изменились')")
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
        assert not await tab_calls(ctx)

        # Editing the request drops the plan.
        receiver.responses.put_nowait('{"action":"switch_tab","query":"docs"}')
        await prepare(popup, "Switch to fictional docs", None, terminal="run")
        await set_request(popup, "Something else")
        await wait(popup, "document.querySelector('#agent-run').hidden")
        assert await evaluate(popup, "document.querySelector('#agent-cancel').hidden")
        assert await text_of(popup, "#agent-status") == ""
        assert await evaluate(popup, "!document.querySelector('#agent-preview').disabled")
        assert not await tab_calls(ctx)

        # Lock drops the plan with the existing locked status.
        await set_request(popup, "Switch to fictional docs")
        receiver.responses.put_nowait('{"action":"switch_tab","query":"docs"}')
        await prepare(popup, "Switch to fictional docs", None, terminal="run")
        await vault(options, "lock")
        await wait(popup, "document.querySelector('#agent-status').textContent.includes('заблокировано')")
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
        assert not await tab_calls(ctx)
        before_calls = len(receiver.calls)
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "document.querySelector('#agent-status').textContent.includes('заблокировано') && "
            "document.querySelector('#agent-cancel').hidden")
        assert await evaluate(popup, "document.querySelector('#agent-send').hidden")
        assert len(receiver.calls) == before_calls
        assert (await vault(options, "unlock", password="fictional session passphrase")).get("done")
        await asyncio.sleep(0.1)
        await close_current(popup)

        # Permission loss rejects Run before tabs are touched.
        await activate_path("home")
        popup = await open_popup()
        await open_details(popup)
        receiver.responses.put_nowait('{"action":"switch_tab","query":"docs"}')
        await prepare(popup, "Switch to fictional docs", None, terminal="run")
        await worker_of(ctx).evaluate(
            """() => {
            globalThis.originalContains = chrome.permissions.contains.bind(chrome.permissions);
            chrome.permissions.contains = async () => false;
        }"""
        )
        await click(popup, "#agent-run")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Запрос недоступен. Проверьте доступ сайта и API.", status
        assert not await tab_calls(ctx)
        await worker_of(ctx).evaluate("chrome.permissions.contains = globalThis.originalContains; true")
        await close_current(popup)

        # Budget and rate denials stop before any request or tab call and keep the ledger intact.
        await activate_path("home")
        popup = await open_popup()
        await open_details(popup)
        await save_config({
            "kind": "openai", "base": "https://model.invalid/v1", "model": "fixture",
            "key": "fictional-cloud-key", "mode": "allow", "sites": "umb.invalid",
            "budget": 1, "inputRate": 1000000, "outputRate": 2000000, "ceiling": 1000,
        })
        before_calls = len(receiver.calls)
        before_fetch = await fetch_count(ctx)
        ledger_before = await ledger()
        await reset_tab_calls(ctx)
        await prepare(popup, "Open fictional docs", None, terminal="terminal")
        status = await text_of(popup, "#agent-status")
        assert status == "Бюджета на месяц недостаточно для резерва.", status
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
        assert len(receiver.calls) == before_calls and await fetch_count(ctx) == before_fetch
        assert await ledger() == ledger_before
        assert not await tab_calls(ctx)

        await save_config({**ollama, "daily": 1})
        ledger_before = await ledger()
        await reset_tab_calls(ctx)
        await prepare(popup, "Open fictional docs", None, terminal="terminal")
        status = await text_of(popup, "#agent-status")
        assert status == "Достигнут дневной лимит.", status
        assert len(receiver.calls) == before_calls and await fetch_count(ctx) == before_fetch
        assert await ledger() == ledger_before
        assert not await tab_calls(ctx)
        await save_config(ollama)
        await close_current(popup)

        # Post-reservation budget holds are released when no provider request starts.
        cloud_ready = {
            "kind": "openai", "base": "https://model.invalid/v1", "model": "fixture",
            "key": "fictional-cloud-key", "mode": "allow", "sites": "umb.invalid",
            "budget": 1000000, "inputRate": 1000000, "outputRate": 2000000, "ceiling": 1000,
        }
        await save_config(cloud_ready)
        await worker_of(ctx).evaluate(
            """() => {
            globalThis.cloudCalls = [];
            globalThis.cloudMode = 'hold';
            globalThis.cloudResolve = undefined;
            globalThis.agentFetchMock = async (url, opts) => {
                if (String(url) !== 'https://model.invalid/v1/chat/completions') {
                    return globalThis.originalFetch(url, opts);
                }
                globalThis.cloudCalls.push(JSON.parse(opts.body));
                if (globalThis.cloudMode === 'hold') {
                    return new Promise(resolve => {
                        globalThis.cloudResolve = () => resolve(Response.json({
                            choices: [{message: {content: '{"action":"none"}'}}],
                            usage: {prompt_tokens: 10, completion_tokens: 5}
                        }));
                    });
                }
                if (globalThis.cloudMode === 'error') return new Response('', {status: 500});
                return Response.json({choices: [{message: {content: '{"action":"none"}'}}],
                    usage: {prompt_tokens: 10, completion_tokens: 5}});
            };
            globalThis.__permListeners = [];
            const addPermission = chrome.permissions.onRemoved.addListener.bind(chrome.permissions.onRemoved);
            chrome.permissions.onRemoved.addListener = fn => {
                globalThis.__permListeners.push(fn);
                return addPermission(fn);
            };
        }"""
        )
        cloud_fetches = """() => globalThis.cloudCalls.length"""
        install_gate = """() => {
            globalThis.originalContains ||= chrome.permissions.contains.bind(chrome.permissions);
            const original = globalThis.originalContains;
            globalThis.containsGate = {entered: false, used: false, allow: true, release: undefined};
            chrome.permissions.contains = async request => {
                const gate = globalThis.containsGate;
                if (gate && !gate.used && request.origins?.some(origin => origin.includes('model.invalid'))) {
                    gate.used = true;
                    gate.entered = true;
                    await new Promise(resolve => { gate.release = resolve; });
                    if (!gate.allow) return false;
                }
                return original(request);
            };
        }"""
        restore_contains = """() => {
            if (globalThis.originalContains) chrome.permissions.contains = globalThis.originalContains;
            globalThis.containsGate = undefined;
        }"""
        gate_flag = """name => !!globalThis.containsGate?.[name]"""
        release_gate = """() => {
            if (globalThis.containsGate?.release) globalThis.containsGate.release();
        }"""

        await activate_path("home")
        popup = await open_popup()
        await open_details(popup)

        # Simulated permission removal event during preview clears it without requests.
        ledger_before = await ledger()
        await reset_tab_calls(ctx)
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await worker_of(ctx).evaluate(
            "globalThis.__permListeners.at(-1)({origins: ['https://model.invalid/*']}); true"
        )
        await wait(popup, "document.querySelector('#agent-send').hidden && "
            "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Запрос недоступен. Проверьте доступ сайта и API.", status
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden && "
            "document.querySelector('#agent-plan').hidden")
        assert await ledger() == ledger_before
        assert await worker_of(ctx).evaluate(cloud_fetches) == 0
        assert not await tab_calls(ctx)

        await reset_tab_calls(ctx)
        ledger_before = await ledger()
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await worker_of(ctx).evaluate(install_gate)
        await click(popup, "#agent-send")
        await wait_until(lambda: worker_of(ctx).evaluate(gate_flag, "entered"))
        await click(popup, "#agent-cancel")
        await worker_of(ctx).evaluate(release_gate)
        await worker_of(ctx).evaluate(restore_contains)
        assert await ledger() == ledger_before
        assert await worker_of(ctx).evaluate(cloud_fetches) == 0
        assert not await tab_calls(ctx)

        # Lock during the post-preview permission await leaves no hold or quota counts.
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await worker_of(ctx).evaluate(install_gate)
        await click(popup, "#agent-send")
        await wait_until(lambda: worker_of(ctx).evaluate(gate_flag, "entered"))
        await vault(options, "lock")
        await worker_of(ctx).evaluate(release_gate)
        await worker_of(ctx).evaluate(restore_contains)
        await wait_until(lambda: worker_of(ctx).evaluate("globalThis.cloudCalls.length === 0"))
        await wait(popup, "document.querySelector('#agent-status').textContent.includes('заблокировано')")
        await worker_of(ctx).evaluate("chrome.permissions.contains = globalThis.originalContains; true")
        assert (await vault(options, "unlock", password="fictional session passphrase")).get("done")
        assert await ledger() == ledger_before
        assert await worker_of(ctx).evaluate(cloud_fetches) == 0
        assert not await tab_calls(ctx)
        await close_current(popup)
        await activate_path("home")
        popup = await open_popup()
        await open_details(popup)

        # Settings save during the permission await invalidates the old signal before reserve.
        await save_config(cloud_ready)
        ledger_before = await ledger()
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await worker_of(ctx).evaluate(install_gate)
        await click(popup, "#agent-send")
        await wait_until(lambda: worker_of(ctx).evaluate(gate_flag, "entered"))
        await save_config(ollama)
        await worker_of(ctx).evaluate(release_gate)
        await worker_of(ctx).evaluate(restore_contains)
        await wait(popup, "document.querySelector('#agent-status').textContent.includes('изменились')")
        assert await ledger() == ledger_before
        assert await worker_of(ctx).evaluate(cloud_fetches) == 0
        assert not await tab_calls(ctx)

        # Permission loss during the await denies with no request or ledger change.
        await save_config(cloud_ready)
        ledger_before = await ledger()
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await worker_of(ctx).evaluate(install_gate)
        await click(popup, "#agent-send")
        await wait_until(lambda: worker_of(ctx).evaluate(gate_flag, "entered"))
        await worker_of(ctx).evaluate("globalThis.containsGate.allow = false; true")
        await worker_of(ctx).evaluate(release_gate)
        await worker_of(ctx).evaluate(restore_contains)
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Запрос недоступен. Проверьте доступ сайта и API.", status
        assert await ledger() == ledger_before
        assert await worker_of(ctx).evaluate(cloud_fetches) == 0
        assert not await tab_calls(ctx)

        # Tab change during the await invalidates the preview before reserve.
        homes = pages["home"]
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await worker_of(ctx).evaluate(install_gate)
        await click(popup, "#agent-send")
        await wait_until(lambda: worker_of(ctx).evaluate(gate_flag, "entered"))
        await homes.evaluate("document.title = 'Fictional Home Changed'")
        await worker_of(ctx).evaluate(release_gate)
        await worker_of(ctx).evaluate(restore_contains)
        await wait(popup, "document.querySelector('#agent-status').textContent.includes('изменились')")
        await homes.evaluate("document.title = 'Fictional Home'")
        assert await ledger() == ledger_before
        assert await worker_of(ctx).evaluate(cloud_fetches) == 0
        assert not await tab_calls(ctx)

        # Cancel, lock, tab change, removal event or permission loss while the
        # reservation write is pending releases the hold and starts no request.
        pause_reserve = """() => {
            globalThis.originalContains ||= chrome.permissions.contains.bind(chrome.permissions);
            const api = crypto.subtle;
            if (!globalThis.originalEncrypt) globalThis.originalEncrypt = api.encrypt.bind(api);
            const original = globalThis.originalEncrypt;
            globalThis.reservePaused = false;
            globalThis.reserveRelease = undefined;
            api.encrypt = async (algorithm, ...args) => {
                if (globalThis.pauseReserveWrite &&
                    new TextDecoder().decode(algorithm.additionalData) === 'model/v1') {
                    globalThis.pauseReserveWrite = false;
                    globalThis.reservePaused = true;
                    await new Promise(resolve => { globalThis.reserveRelease = resolve; });
                }
                return original(algorithm, ...args);
            };
        }"""
        restore_encrypt = """() => {
            if (globalThis.originalEncrypt) crypto.subtle.encrypt = globalThis.originalEncrypt;
        }"""
        await worker_of(ctx).evaluate(pause_reserve)
        async def same_ledger():
            return await ledger() == ledger_before
        for mode in ("cancel", "lock", "tab", "event", "permission", "permission-error"):
            await save_config(cloud_ready)
            ledger_before = await ledger()
            await set_request(popup, "Open fictional docs")
            await click(popup, "#agent-preview")
            await wait(popup, "!document.querySelector('#agent-send').hidden")
            await reset_tab_calls(ctx)
            await worker_of(ctx).evaluate(
                "globalThis.reservePaused = false; globalThis.reserveRelease = undefined; "
                "globalThis.pauseReserveWrite = true; true"
            )
            await click(popup, "#agent-send")
            await wait_until(lambda: worker_of(ctx).evaluate("globalThis.reservePaused === true"))
            if mode == "cancel":
                await click(popup, "#agent-cancel")
            elif mode == "lock":
                await vault(options, "lock")
            elif mode == "tab":
                await homes.evaluate("document.title = 'Fictional Home Changed'")
            elif mode == "event":
                await worker_of(ctx).evaluate(
                    "globalThis.__permListeners.at(-1)({origins: ['https://model.invalid/*']}); true"
                )
            elif mode == "permission":
                await worker_of(ctx).evaluate("chrome.permissions.contains = async () => false; true")
            else:
                await worker_of(ctx).evaluate(
                    "chrome.permissions.contains = async () => "
                    "{ throw new Error('fictional permission failure'); }; true"
                )
            await worker_of(ctx).evaluate("globalThis.reserveRelease(); true")
            if mode == "lock":
                await wait(popup, "document.querySelector('#agent-status').textContent.includes('заблокировано')")
                assert (await vault(options, "unlock", password="fictional session passphrase")).get("done")
                await close_current(popup)
                await activate_path("home")
                popup = await open_popup()
                await open_details(popup)
            else:
                await wait(popup, "document.querySelector('#agent-cancel').hidden && "
                    "!document.querySelector('#agent-preview').disabled && "
                    "document.querySelector('#agent-send').hidden && "
                    "document.querySelector('#agent-run').hidden")
                if mode == "tab":
                    await homes.evaluate("document.title = 'Fictional Home'")
                if mode in ("event", "permission"):
                    status = await text_of(popup, "#agent-status")
                    assert status == "Запрос недоступен. Проверьте доступ сайта и API.", (mode, status)
                if mode == "permission-error":
                    status = await text_of(popup, "#agent-status")
                    assert status == "Не удалось выполнить запрос. Проверьте модель и доступ к сайту и повторите.", status
                if mode in ("permission", "permission-error"):
                    assert await evaluate(popup, "document.querySelector('#agent-plan').hidden")
                    await worker_of(ctx).evaluate(
                        "chrome.permissions.contains = globalThis.originalContains; true"
                    )
            await wait_until(same_ledger)
            assert await ledger() == ledger_before, (mode, ledger_before, await ledger())
            assert await worker_of(ctx).evaluate(cloud_fetches) == 0
            assert not await tab_calls(ctx)
        assert await worker_of(ctx).evaluate(
            "chrome.permissions.contains({origins: ['https://model.invalid/*']})"
        )

        # Tab change during the post-reserve permission await releases the hold.
        await save_config(cloud_ready)
        ledger_before = await ledger()
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await reset_tab_calls(ctx)
        await worker_of(ctx).evaluate(
            "globalThis.reservePaused = false; globalThis.reserveRelease = undefined; "
            "globalThis.pauseReserveWrite = true; true"
        )
        await click(popup, "#agent-send")
        await wait_until(lambda: worker_of(ctx).evaluate("globalThis.reservePaused === true"))
        await worker_of(ctx).evaluate(
            """() => {
            globalThis.originalContains ||= chrome.permissions.contains.bind(chrome.permissions);
            const original = globalThis.originalContains;
            globalThis.postCheckEntered = false;
            globalThis.postCheckRelease = undefined;
            chrome.permissions.contains = async request => {
                globalThis.postCheckEntered = true;
                await new Promise(resolve => { globalThis.postCheckRelease = resolve; });
                return original(request);
            };
        }"""
        )
        await worker_of(ctx).evaluate("globalThis.reserveRelease(); true")
        await wait_until(lambda: worker_of(ctx).evaluate("globalThis.postCheckEntered === true"))
        await homes.evaluate("document.title = 'Fictional Home Changed'")
        await wait(popup, "document.querySelector('#agent-status').textContent.includes('изменились')")
        await worker_of(ctx).evaluate("globalThis.postCheckRelease(); true")
        await wait_until(same_ledger)
        assert await ledger() == ledger_before
        assert await worker_of(ctx).evaluate(cloud_fetches) == 0
        assert not await tab_calls(ctx)
        await worker_of(ctx).evaluate(
            "chrome.permissions.contains = globalThis.originalContains; true"
        )
        await homes.evaluate("document.title = 'Fictional Home'")
        await worker_of(ctx).evaluate(restore_encrypt)

        # A successful cloud request settles once; a provider error keeps the existing hold.
        await save_config(cloud_ready)
        await worker_of(ctx).evaluate("globalThis.cloudMode = 'hold'; true")
        ledger_before = await ledger()
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await click(popup, "#agent-send")
        await wait_until(lambda: worker_of(ctx).evaluate("typeof globalThis.cloudResolve === 'function'"))
        in_flight = await ledger()
        assert in_flight["day"] == ledger_before["day"] + 1
        assert in_flight["week"] == ledger_before["week"] + 1
        assert in_flight["month"] == ledger_before["month"] + 1
        assert in_flight["held"] == ledger_before["held"] + 3048
        assert in_flight["spent"] == ledger_before["spent"]
        await worker_of(ctx).evaluate("globalThis.cloudResolve(); true")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Поддерживаемое действие с вкладками не найдено.", status
        async def settled():
            totals = await ledger()
            return totals["held"] == ledger_before["held"] and totals["spent"] == ledger_before["spent"] + 20
        await wait_until(settled)
        totals = await ledger()
        assert totals["day"] == ledger_before["day"] + 1
        assert totals["week"] == ledger_before["week"] + 1
        assert totals["month"] == ledger_before["month"] + 1
        assert await worker_of(ctx).evaluate(cloud_fetches) == 1
        body = await worker_of(ctx).evaluate("globalThis.cloudCalls[0]")
        assert body["messages"] == [{"role": "user", "content": body["messages"][0]["content"]}]

        ledger_before = await ledger()
        await worker_of(ctx).evaluate("globalThis.cloudMode = 'error'; true")
        await prepare(popup, "Open fictional docs", None, terminal="terminal")
        status = await text_of(popup, "#agent-status")
        assert status == "Не удалось выполнить запрос. Проверьте модель и доступ к сайту и повторите.", status
        totals = await ledger()
        assert totals["day"] == ledger_before["day"] + 1
        assert totals["week"] == ledger_before["week"] + 1
        assert totals["month"] == ledger_before["month"] + 1
        assert totals["held"] == ledger_before["held"] + 3048
        assert totals["spent"] == ledger_before["spent"]
        assert await worker_of(ctx).evaluate(cloud_fetches) == 2
        await worker_of(ctx).evaluate(restore_contains)
        await worker_of(ctx).evaluate("globalThis.agentFetchMock = null; globalThis.cloudResolve = undefined; true")
        await save_config(ollama)
        await close_current(popup)

        # Simulated built-in model: availability gate, plan, Run and cancellation.
        await activate_path("home")
        await save_config({"kind": "builtin", "mode": "allow", "sites": "umb.invalid",
            "model": "ru", "key": "", "base": ""})
        popup = await open_popup()
        await open_details(popup)
        await evaluate(popup, """(() => {
            globalThis.created = 0;
            Object.defineProperty(globalThis, 'LanguageModel', {configurable: true, value: {
                availability: async () => 'unavailable',
                create: async () => { globalThis.created++; return {prompt: async () => '{}', destroy() {}}; }
            }});
            return true;
        })()""")
        before_calls = len(receiver.calls)
        before_fetch = await fetch_count(ctx)
        await start_preview(popup, "Switch to fictional docs")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && !document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Встроенная модель Chrome недоступна для этого языка или устройства.", status
        assert await evaluate(popup, "document.querySelector('#agent-send').hidden && globalThis.created === 0")
        assert len(receiver.calls) == before_calls and await fetch_count(ctx) == before_fetch
        await close_current(popup)

        await save_config({"kind": "builtin", "mode": "allow", "sites": "umb.invalid",
            "model": "en", "key": "", "base": ""})
        await activate_path("home")
        popup = await open_popup()
        await open_details(popup)
        await evaluate(popup, """(() => {
            globalThis.promptCalls = [];
            globalThis.destroyed = 0;
            globalThis.fictionalReply = '{"action":"switch_tab","query":"docs"}';
            Object.defineProperty(globalThis, 'LanguageModel', {configurable: true, value: {
                availability: async options => options.expectedOutputs[0].languages[0] === 'en' ? 'available' : 'unavailable',
                create: async () => ({
                    prompt: async text => { globalThis.promptCalls.push(text); return globalThis.fictionalReply; },
                    destroy: () => { globalThis.destroyed++; }
                })
            }});
            return true;
        })()""")
        before_calls = len(receiver.calls)
        before_fetch = await fetch_count(ctx)
        await set_request(popup, "Switch to fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        assert len(receiver.calls) == before_calls and await fetch_count(ctx) == before_fetch
        assert "Chrome" in await text_of(popup, "#agent-status")
        await reset_tab_calls(ctx)
        await click(popup, "#agent-send")
        await wait(popup, "!document.querySelector('#agent-run').hidden")
        assert await evaluate(popup, "(globalThis.promptCalls || []).length") == 1
        assert await evaluate(popup, "globalThis.destroyed") == 1
        prompt_text = await evaluate(popup, "globalThis.promptCalls[0]")
        await check_prompt(prompt_text, "Switch to fictional docs", "Switch to fictional docs",
            ["Fictional Docs", "Fictional Home", "umb.invalid", "FICTIONAL-SITE-RULE-882"])
        assert len(receiver.calls) == before_calls and await fetch_count(ctx) == before_fetch
        assert "Перейти к вкладке: Fictional Docs · umb.invalid" in await text_of(popup, "#agent-plan")
        await click(popup, "#agent-run")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        assert await tab_calls(ctx) == [["update", docs_tab["id"], {"active": True}]]
        await close_current(popup)
        await activate(home_tab["id"])
        popup = await open_popup()
        await open_details(popup)

        # Cancel while the built-in prompt is pending destroys the session and drops the plan.
        await evaluate(popup, """(() => {
            globalThis.promptStarted = false;
            globalThis.destroyed = 0;
            globalThis.finishPrompt = undefined;
            Object.defineProperty(globalThis, 'LanguageModel', {configurable: true, value: {
                availability: async () => 'available',
                create: async () => ({
                    prompt: () => { globalThis.promptStarted = true;
                        return new Promise(resolve => { globalThis.finishPrompt = resolve; }); },
                    destroy: () => { globalThis.destroyed++; }
                })
            }});
            return true;
        })()""")
        await reset_tab_calls(ctx)
        await set_request(popup, "Open fictional opened")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await click(popup, "#agent-send")
        await wait(popup, "globalThis.promptStarted === true")
        await click(popup, "#agent-cancel")
        await wait(popup, "document.querySelector('#agent-cancel').hidden")
        assert await evaluate(popup, "globalThis.destroyed === 1")
        await evaluate(popup, "globalThis.finishPrompt && globalThis.finishPrompt('{\"action\":\"open_tab\",\"url\":\"https://umb.invalid/cancelled\"}'); true")
        await asyncio.sleep(0.2)
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden")
        assert not await tab_calls(ctx)
        assert not any(tab["url"] == BASE + "cancelled" for tab in await tabs())
        await close_current(popup)

        # Popup close cancels in-flight provider work.
        await save_config(ollama)
        await activate_path("home")
        popup = await open_popup()
        await open_details(popup)
        receiver.responses.put_nowait({"hang": True})
        receiver.hang_started.clear()
        receiver.hang_cancelled.clear()
        before_calls = len(receiver.calls)
        await reset_tab_calls(ctx)
        await set_request(popup, "Open fictional hang")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        await click(popup, "#agent-send")
        await asyncio.wait_for(receiver.hang_started.wait(), 5)
        assert len(receiver.calls) == before_calls + 1
        await close(popup, options)
        await asyncio.wait_for(receiver.hang_cancelled.wait(), 5)
        assert len(receiver.calls) == before_calls + 1
        assert not await tab_calls(ctx)

        # Inert rendering of hostile titles, no markup or script execution.
        hostile_page = await ctx.new_page()
        await hostile_page.goto(BASE + "hostile")
        await activate((await tab_for("hostile"))["id"])
        popup = await open_popup()
        await open_details(popup)
        await wait(popup, "document.querySelector('#agent-status').textContent === ''")
        assert await evaluate(popup, "document.querySelector('#agent-run').hidden && "
            "document.querySelector('#agent-plan').hidden")
        await reset_tab_calls(ctx)
        receiver.responses.put_nowait('{"action":"close_tabs","query":"hostile"}')
        await prepare(popup, "Close the fictional tab", None, terminal="run")
        plan = await evaluate(popup, """(() => {
            const box = document.querySelector('#agent-plan');
            return {text: box.textContent, images: box.querySelectorAll('img').length,
                script: box.querySelectorAll('script').length, pwned: globalThis.__pwned === undefined,
                html: box.innerHTML};
        })()""")
        assert plan["images"] == 0 and plan["script"] == 0 and plan["pwned"], plan
        assert '<img src=x onerror="window.__pwned=1"> Fictional Hostile' in plan["text"], plan["text"]
        assert "&lt;img" in plan["html"] and "<img" not in plan["html"], plan["html"]
        hostile_prompt = receiver.calls[-1]["content"]
        for marker in ["<img", "onerror", "Fictional Hostile", "umb.invalid", "hostile"]:
            assert marker not in hostile_prompt, marker
        await click(popup, "#agent-cancel")
        await asyncio.sleep(0.1)
        await options.evaluate("id => chrome.tabs.remove(id)", (await tab_for("hostile"))["id"])
        await hostile_page.close()
        await close_current(popup)

        # Bidi controls in titles cannot reorder the displayed host in preview, plan or status.
        bidi_page = await ctx.new_page()
        await bidi_page.goto(BASE + "bidi")
        bidi_title = "Fictional Bidi \u202e@evil.test"
        await bidi_page.evaluate("title => { document.title = title; }", bidi_title)
        await activate((await tab_for("bidi"))["id"])
        popup = await open_popup()
        await open_details(popup)
        await reset_tab_calls(ctx)
        await set_request(popup, "Close fictional bidi tab")
        await click(popup, "#agent-preview")
        await wait(popup, "!document.querySelector('#agent-send').hidden")
        preview = await evaluate(popup, """(() => {
            const status = document.querySelector('#agent-status');
            const bdis = [...status.querySelectorAll('bdi')];
            return {values: bdis.map(node => node.textContent),
                styles: bdis.map(node => getComputedStyle(node).unicodeBidi),
                text: status.textContent};
        })()""")
        assert "umb.invalid" in preview["values"], preview
        assert preview["styles"] and all("isolate" in style for style in preview["styles"]), preview
        assert preview["text"].startswith("umb.invalid →"), preview
        receiver.responses.put_nowait('{"action":"close_tabs","query":"bidi"}')
        await click(popup, "#agent-send")
        await wait(popup, "!document.querySelector('#agent-run').hidden")
        plan = await evaluate(popup, """(() => {
            const item = document.querySelector('#agent-plan li');
            const bdis = item ? [...item.querySelectorAll('bdi')] : [];
            return {tags: item ? [...item.children].map(node => node.tagName) : [],
                values: bdis.map(node => node.textContent),
                styles: bdis.map(node => getComputedStyle(node).unicodeBidi)};
        })()""")
        assert plan["tags"] == ["BDI", "BDI"], plan
        assert plan["values"] == [bidi_title, "umb.invalid"], plan
        assert all("isolate" in style for style in plan["styles"]), plan
        await click(popup, "#agent-cancel")
        receiver.responses.put_nowait('{"action":"close_active_tab"}')
        await prepare(popup, "Close active bidi tab", None, terminal="run")
        heading = await evaluate(popup, """(() => {
            const bdis = [...document.querySelectorAll('#agent-plan strong bdi')];
            return {values: bdis.map(node => node.textContent),
                styles: bdis.map(node => getComputedStyle(node).unicodeBidi)};
        })()""")
        assert heading["values"] == [bidi_title, "umb.invalid"], heading
        assert all("isolate" in style for style in heading["styles"]), heading
        await click(popup, "#agent-cancel")
        receiver.responses.put_nowait('{"action":"switch_tab","query":"bidi"}')
        await prepare(popup, "Switch to fictional bidi tab", None, terminal="run")
        await click(popup, "#agent-run")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        done = await evaluate(popup, """(() => {
            const status = document.querySelector('#agent-status');
            const bdis = [...status.querySelectorAll('bdi')];
            return {values: bdis.map(node => node.textContent),
                styles: bdis.map(node => getComputedStyle(node).unicodeBidi),
                text: status.textContent};
        })()""")
        assert done["values"] == [bidi_title, "umb.invalid"], done
        assert all("isolate" in style for style in done["styles"]), done
        assert done["text"] == f"Вкладка уже активна: {bidi_title} · umb.invalid", done
        assert not await tab_calls(ctx)
        await close_current(popup)
        await bidi_page.close()

        # Long URL wraps at 320 px and under zoom without horizontal overflow.
        await activate_path("home")
        popup = await open_popup()
        await open_details(popup)
        long_url = "https://umb.invalid/long/" + "a" * 180
        receiver.responses.put_nowait(json.dumps({"action": "open_tab", "url": long_url}))
        await prepare(popup, "Open fictional long url", None, terminal="run")
        layout = await evaluate(popup, """(() => {
            document.body.style.width = '320px';
            const box = document.querySelector('#agent');
            const narrow = [box.scrollWidth, box.clientWidth];
            document.documentElement.style.zoom = '1.5';
            const zoomed = [box.scrollWidth, box.clientWidth];
            document.documentElement.style.zoom = '1';
            document.body.style.width = '';
            return {narrow, zoomed};
        })()""")
        assert layout["narrow"][0] <= layout["narrow"][1] + 1, layout
        assert layout["zoomed"][0] <= layout["zoomed"][1] + 1, layout
        await click(popup, "#agent-cancel")

        # No persistence in extension storage, IndexedDB or logs.
        stored = await options.evaluate(
            """async () => ({
            local: await chrome.storage.local.get(null),
            session: await chrome.storage.session.get(null),
            sync: await chrome.storage.sync.get(null)
        })"""
        )
        stored_text = json.dumps(stored)
        for marker in [REQUEST_MARKER, "Fictional Mail", "Fictional GitHub", "Open fictional docs"]:
            assert marker not in stored_text, marker
        for container in stored.values():
            for key in container:
                assert not any(word in key.lower() for word in ["agent", "plan", "request", "prompt"]), key
        vault_raw = await inspect(options)
        assert REQUEST_MARKER not in vault_raw
        for marker in ["Fictional Mail", "Fictional GitHub", "Open fictional docs"]:
            assert marker not in vault_raw, marker
        assert await evaluate(popup, "localStorage.length === 0")
        await close_current(popup)
        print("Loopback provider, tab actions, stale, budget, builtin, UI and privacy passed", flush=True)
    finally:
        await receiver.stop()
        await ctx.close()

    for line in logs:
        assert REQUEST_MARKER not in line
    for path in (root / "profile").rglob("*"):
        if path.is_file():
            data = path.read_bytes()
            assert REQUEST_MARKER.encode() not in data and REQUEST_MARKER.encode("utf-16le") not in data, path.name
    print("No request marker in console or closed profile", flush=True)


async def missing_grant(root, pw):
    """Production manifest without a provider origin grant denies before requests."""
    global evaluate
    shutil.copytree("dist", root / "extension")
    ctx, _, options = await launch(pw, root, loopback=True)
    try:
        result = await options.evaluate(
            """() => new Promise(resolve => {
            const port = chrome.runtime.connect({name: 'models'});
            port.onMessage.addListener(message => {port.disconnect(); resolve(message)});
            port.postMessage({action: 'save', config: {kind: 'ollama', base: 'http://127.0.0.1:11434',
                key: '', model: 'fixture', mode: 'allow', sites: 'umb.invalid'}});
        })"""
        )
        assert result == {"saved": True}, result
        page = await ctx.new_page()
        await page.goto(BASE + "mail")
        await page.bring_to_front()
        cdp = await ctx.browser.new_browser_cdp_session()
        _, _, attach, evaluate = remote(cdp, options.url.removesuffix("options.html"), [])
        await options.evaluate("chrome.action.openPopup()")
        popup = await attach("popup.html")
        await wait(popup, "!!document.querySelector('#agent summary')?.textContent")
        await open_details(popup)
        await set_request(popup, "Open fictional docs")
        await click(popup, "#agent-preview")
        await wait(popup, "document.querySelector('#agent-cancel').hidden && "
            "!document.querySelector('#agent-preview').disabled")
        status = await text_of(popup, "#agent-status")
        assert status == "Запрос недоступен. Проверьте доступ сайта и API.", status
        assert await evaluate(popup, "document.querySelector('#agent-send').hidden")
        assert not await evaluate(popup, "chrome.permissions.contains({origins: ['http://127.0.0.1/*']})")
        print("Production manifest denied preview without provider origin grant", flush=True)
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-agent-") as directory:
        root = Path(directory)
        async with async_playwright() as pw:
            await missing_grant(root / "optional", pw)
            await run_plan(root / "run", pw)


if __name__ == "__main__":
    asyncio.run(main())
