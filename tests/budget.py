"""P8 Chrome checks. Simulate remote APIs in a disposable extension and profile."""

import asyncio
import json
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright, expect

from sessions import BASE, launch


async def run(root, pw):
    package = root / "extension"
    shutil.copytree("dist", package)
    path = package / "manifest.json"
    manifest = json.loads(path.read_text())
    manifest["host_permissions"] = [
        "https://model.invalid/*",
        "https://openrouter.ai/*",
    ]
    path.write_text(json.dumps(manifest))
    with (package / "worker.js").open("a", encoding="utf-8") as script:
        script.write("""
const original = globalThis.fetch;
globalThis.calls = 0;
globalThis.fetch = async (url, opts) => {
  if (String(url) !== "https://model.invalid/v1/chat/completions") return original(url, opts);
  const number = ++globalThis.calls;
  if (number === 1) await new Promise(resolve => globalThis.finish = resolve);
  if (number === 3) await new Promise((_, reject) => {
    opts.signal.addEventListener("abort", () => { globalThis.interrupted = true; reject(opts.signal.reason); });
  });
  return Response.json({choices:[{message:{content:"reply"}}],
    usage:number === 1 ? {prompt_tokens:2,completion_tokens:3,prompt_tokens_details:{cached_tokens:2}} : undefined});
};
""")
    ctx, _, options = await launch(pw, root)
    try:

        async def prices(route):
            assert route.request.method == "GET"
            assert "authorization" not in route.request.headers
            await route.fulfill(
                json={
                    "data": [
                        {
                            "id": "fixture",
                            "context_length": 1000,
                            "pricing": {
                                "prompt": "0",
                                "completion": "0.000002",
                                "input_cache_read": "0.00000001",
                            },
                        }
                    ]
                }
            )

        await options.route("https://openrouter.ai/api/v1/models", prices)
        await options.locator("#ai-base").fill("https://openrouter.ai/api/v1")
        await options.locator("#ai-model").fill("fixture")
        await options.locator("#ai-inputRate").fill("1")
        await options.locator("#ai-import").click()
        await expect(options.locator("#ai-ceiling")).to_have_value("1000")
        assert await options.locator("#ai-inputRate").input_value() == "1"
        assert await options.locator("#ai-cacheRate").input_value() == "0.01"
        assert await options.locator("#ai-outputRate").input_value() == "2"
        await options.locator("#ai-model").fill("changed")
        assert await options.locator("#ai-ceiling").input_value() == ""
        assert await options.locator("#ai-inputRate").input_value() == ""
        assert await options.locator("#ai-cacheRate").input_value() == ""
        worker = next(w for w in ctx.service_workers if w.url.endswith("/worker.js"))
        url = options.url.replace("options.html", "popup.html")
        clients = [await ctx.new_page(), await ctx.new_page()]
        for client in clients:
            await client.goto(url)
            client.set_default_timeout(5000)
        drafts = [await ctx.new_page(), await ctx.new_page()]
        for tab in drafts:
            await tab.goto(BASE + "draft")
            await tab.evaluate("document.body.innerHTML='<textarea></textarea>'")
            await tab.locator("textarea").fill("fixture")

        async def save(**fields):
            for name, value in fields.items():
                await options.locator("#ai-" + name).fill(value)
            await options.locator("#ai-save").click()
            await options.locator("#ai-save:enabled").wait_for()
            assert await options.locator("#ai-status").inner_text() == "Сохранено."

        async def send(index, expected=None):
            await drafts[index].bring_to_front()
            client = clients[index]
            await client.locator("#ai-preview").evaluate("e => e.click()")
            await client.locator("#ai-send").wait_for()
            await client.locator("#ai-send").evaluate("e => e.click()")
            if expected:
                await (
                    client.locator("#model-popup p")
                    .filter(has_text=expected)
                    .wait_for()
                )

        await options.locator("#ai-mode").select_option("allow")
        await save(
            base="https://model.invalid/v1",
            model="fixture",
            sites="umb.invalid",
            budget="0.003048",
        )
        await send(0, "Расход неизвестен")
        assert await worker.evaluate("calls") == 0
        await save(inputRate="1", cacheRate="0.5", outputRate="2", ceiling="1000")
        # Simulate the origin grant disappearing on the post-reservation check.
        await worker.evaluate("""() => {
            const contains = chrome.permissions.contains.bind(chrome.permissions);
            let checks = 0;
            chrome.permissions.contains = async request => {
                if (request.origins?.includes("https://model.invalid/*") && ++checks === 3) {
                    chrome.permissions.contains = contains;
                    return false;
                }
                return contains(request);
            };
        }""")
        await send(0, "недоступен")
        assert await worker.evaluate("calls") == 0
        # The next attempt needs the entire budget, including the released hold.
        await send(0)
        async with asyncio.timeout(5):
            while not await worker.evaluate("calls"):
                await asyncio.sleep(0.03)
        # Compete with the outstanding popup reservation via the editor.
        await drafts[1].bring_to_front()
        await drafts[1].locator("textarea").press("End")
        chord = "Control+Shift+Space"
        await drafts[1].keyboard.press(chord)
        await drafts[1].locator("[data-umb-preview]").wait_for(timeout=4000)
        await drafts[1].keyboard.press(chord)
        await drafts[1].locator("[data-umb-notice]").wait_for(timeout=4000)
        assert await worker.evaluate("calls") == 1
        await worker.evaluate("finish()")
        await clients[0].locator("pre").filter(has_text="reply").wait_for()
        await save(budget="0.003055", minute="1")
        totals = await options.locator("#ai-totals").inner_text()
        assert "0.000007 USD" in totals and "Сегодня — 1" in totals, totals
        await send(1, "60 секунд")
        await save(minute="", daily="1")
        await send(1, "дневной")
        await save(daily="")
        await send(1, "Ответ модели")
        await send(1, "Бюджета")
        assert await worker.evaluate("calls") == 2
        # The third request has a separate hold. Cancel it before usage arrives.
        await options.locator("#ai-budget").fill("0.006103")
        await options.locator("#ai-trigger").select_option("fixed")
        await options.locator("#ai-auto").check()
        options.once("dialog", lambda dialog: dialog.accept())
        await save()
        await drafts[0].bring_to_front()
        await drafts[0].locator("textarea").press("End")
        await drafts[0].keyboard.insert_text(" interrupted")
        async with asyncio.timeout(5):
            while await worker.evaluate("calls") != 3:
                await asyncio.sleep(0.05)
            await drafts[0].keyboard.press("Escape")
            while not await worker.evaluate("globalThis.interrupted"):
                await asyncio.sleep(0.05)
        await send(1, "Бюджета")
        assert await worker.evaluate("calls") == 3
    finally:
        await ctx.close()

    ctx, _, options = await launch(pw, root)
    try:
        await options.locator("#ai-save:enabled").wait_for()
        totals = await options.locator("#ai-totals").inner_text()
        assert "Сегодня — 3" in totals and "В резерве 0.006096 USD" in totals, totals
        assert await options.locator("#ai-cacheRate").input_value() == "0.5"
        assert await options.locator("#ai-budget").input_value() == "0.006103"
        print(
            ctx.browser.version,
            "two tabs, limits, settlement, missing usage, interrupted automatic send and restart passed",
        )
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-budget-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
