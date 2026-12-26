"""Exercise vocabulary with native Chrome editing in an isolated profile."""

import asyncio
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from sessions import BASE, launch
from vault import inspect, stop_worker, vault


async def run(root, pw):
    shutil.copytree("dist", root / "extension")
    ctx, _, options = await launch(pw, root)
    await ctx.set_offline(True)
    page = await ctx.new_page()
    await page.goto(BASE + "words")
    await page.evaluate("document.body.innerHTML='<textarea></textarea>'")
    field = page.locator("textarea")
    tip = page.locator("html > div")
    panel = options.locator("#dictionary")

    async def data():
        return (await vault(options, "dictionary", op="list"))["data"]

    async def wait_entry(word, **expected):
        async with asyncio.timeout(5):
            while True:
                for entry in (await data())["entries"]:
                    if entry["word"] == word and expected.items() <= entry.items():
                        return
                await asyncio.sleep(0.05)

    async def type_word(word):
        await page.bring_to_front()
        await field.fill("")
        await field.focus()
        await page.keyboard.type(word + " ")

    async def reverse(word, auto=False):
        await type_word(word)
        if not auto:
            await tip.wait_for(timeout=5000)
            await page.keyboard.press("Tab")
        await page.wait_for_function(
            "word => document.querySelector('textarea').value !== word+' '",
            arg=word,
            timeout=5000,
        )
        await page.keyboard.press("Control+z")
        assert await field.input_value() == word + " "

    async def mode(name):
        await options.select_option("#learning", name)
        await panel.locator("div:not([inert]) select").wait_for()
        assert (await data())["mode"] == name

    assert await data() == dict(mode="off", entries=[])
    await reverse("ghbdtn")
    assert not (await data())["entries"]
    await mode("confirm")
    for n in (1, 2):
        await reverse("ghbdtn")
        await wait_entry("ghbdtn", seen=n, reversals=n, accepted=False)
    await type_word("ghbdtn")
    await tip.wait_for()
    await panel.get_by_text("Обновить").click()
    await panel.get_by_text("Подтвердить").click()
    await wait_entry("ghbdtn", accepted=True)
    await type_word("ghbdtn")
    await asyncio.sleep(0.4)
    assert not await tip.count()
    await panel.get_by_text("Удалить").click()
    await panel.locator("li").wait_for(state="detached")
    await type_word("ghbdtn")
    await tip.wait_for()
    await page.keyboard.press("Tab")
    await page.keyboard.type("x")
    await page.keyboard.press("Control+z")
    await wait_entry("ghbdtn", reversals=0)
    await type_word("maañna")
    await tip.wait_for()
    await page.keyboard.press("Tab")
    await page.keyboard.press("ArrowLeft")
    await page.keyboard.press("Control+z")
    assert await field.input_value() == "maañna "
    await asyncio.sleep(0.2)
    assert (
        next(e for e in (await data())["entries"] if e["word"] == "maañna")["reversals"]
        == 0
    )
    await options.select_option("#typing", "auto")
    await reverse("brwoser", auto=True)
    await wait_entry("brwoser", reversals=1)
    await type_word("brwoser")
    await tip.wait_for()
    assert await field.input_value() == "brwoser "
    await mode("off")
    await reverse("brwoser", auto=True)
    await wait_entry("brwoser", reversals=1)
    await mode("confirm")
    await vault(options, "dictionary", op="remove", word="brwoser")
    await reverse("brwoser", auto=True)
    await wait_entry("brwoser", reversals=1, seen=1)
    await mode("auto")
    await options.select_option("#typing", "auto")
    for n in (1, 2):
        await reverse("hlelo", auto=n == 1)
        await wait_entry("hlelo", seen=n, reversals=n, accepted=n == 2)
    await stop_worker(ctx, options)
    await type_word("hlelo")
    await type_word("Qorvani")
    await wait_entry("Qorvani", seen=1, accepted=False)
    assert "Qorvani" not in await inspect(options)
    assert not await options.evaluate("""async () => JSON.stringify([
        await chrome.storage.local.get(), await chrome.storage.session.get(),
        await chrome.storage.sync.get()]).includes("Qorvani")""")
    await type_word("hlelo")
    await asyncio.sleep(0.4)
    assert await field.input_value() == "hlelo "
    await panel.locator("#new-word").fill("ghbdtn")
    await panel.get_by_text("Добавить").click()
    await wait_entry("ghbdtn", accepted=True)
    before = await data()
    await options.locator("#vault-lock").click()
    await options.locator("#vault-unlock").wait_for()
    assert not await panel.inner_text()
    assert (await vault(options, "dictionary", op="list"))["error"]
    await reverse("ghbdtn", auto=True)
    await stop_worker(ctx, options)
    assert (await vault(options, "dictionary", op="list"))["error"]
    worker = ctx.service_workers[0]
    await worker.evaluate("""() => {
        const original = fetch;
        globalThis.fetch = async (...args) => {
            if (String(args[0]).endsWith("en.aff")) {
                await new Promise(resolve => globalThis.resume = resolve);
            }
            return original(...args);
        };
    }""")
    await type_word("borwser")
    async with asyncio.timeout(5):
        while not await worker.evaluate("!!globalThis.resume"):
            await asyncio.sleep(0.05)
    await options.locator("#vault-password").fill("fictional session passphrase")
    await options.locator("#vault-unlock").click()
    await options.locator("#learning").wait_for()
    await worker.evaluate("globalThis.resume()")
    await page.wait_for_function(
        "document.querySelector('textarea').value === 'browser '", timeout=5000
    )
    assert await data() == before
    await vault(options, "lock")
    await options.locator("#vault-unlock").wait_for()
    await worker.evaluate("""() => {
        const get = chrome.storage.session.get.bind(chrome.storage.session);
        chrome.storage.session.get = async keys => {
            if (keys === "vaultRoot" && !globalThis.hooked) {
                globalThis.hooked = true;
                await new Promise(resolve => globalThis.finishRead = resolve);
            }
            return get(keys);
        };
    }""")
    await type_word("brwoser")
    async with asyncio.timeout(5):
        while not await worker.evaluate("!!globalThis.finishRead"):
            await asyncio.sleep(0.05)
    assert (await vault(options, "unlock", password="fictional session passphrase"))[
        "done"
    ]
    await worker.evaluate("globalThis.finishRead()")
    await page.wait_for_function(
        "document.querySelector('textarea').value === 'browser '", timeout=5000
    )
    assert await data() == before
    await options.select_option("#typing", "tab")
    await options.wait_for_function(
        "async () => (await chrome.storage.local.get('mode')).mode === 'tab'"
    )
    await options.evaluate("chrome.storage.local.set({candidates: true})")
    await options.wait_for_function(
        "async () => (await chrome.storage.local.get('candidates')).candidates === true"
    )
    await asyncio.sleep(0.3)
    await type_word("helo")
    await page.locator("[role=listbox]").wait_for()
    items = page.locator("[role=listbox] [role=option]")
    assert await items.count() == 5
    assert await items.nth(0).text_content() == "hello"
    assert await items.nth(1).text_content() == "belo"
    await page.keyboard.press("ArrowDown")
    await page.keyboard.press("Tab")
    assert await field.input_value() == "belo "
    await page.keyboard.press("Control+z")
    assert await field.input_value() == "helo "
    await wait_entry("helo", seen=1, reversals=1)
    await options.evaluate("chrome.storage.local.set({candidates: false})")
    await ctx.close()
    print(
        "Chrome dictionary, native undo, approval, deletion, worker restart, lock and candidate proof passed"
    )


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-words-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
