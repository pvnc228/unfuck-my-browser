"""Exercise session capture failure warning recovery in a disposable profile."""

import asyncio
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from sessions import BASE, create, launch

NOTICE = "#vault > p[role='status']"


async def storage(page, key):
    return await page.evaluate(
        """async key => (await chrome.storage.session.get(key))[key]""", key
    )


async def wait_storage(page, key, predicate):
    async with asyncio.timeout(8):
        while True:
            value = await storage(page, key)
            if predicate(value):
                return value
            await asyncio.sleep(0.05)


async def message(page, key):
    return await page.evaluate(
        """async key => {
        const { setLanguage, t } = await import('./messages.js');
        const { language } = await chrome.storage.local.get('language');
        setLanguage(typeof language === 'string' ? language : chrome.i18n.getUILanguage());
        return t(key);
    }""",
        key,
    )


async def wait_notice(page, expected):
    async with asyncio.timeout(8):
        while True:
            if await page.locator(NOTICE).text_content() == expected:
                return
            await asyncio.sleep(0.05)


async def fail_once(worker):
    await worker.evaluate(
        """() => {
        const getAll = chrome.windows.getAll.bind(chrome.windows);
        chrome.windows.getAll = async (...args) => {
            chrome.windows.getAll = getAll;
            throw Error('simulated capture failure');
        };
    }"""
    )


async def fail_persistent(worker):
    await worker.evaluate(
        """() => {
        globalThis.originalGetAll = chrome.windows.getAll.bind(chrome.windows);
        chrome.windows.getAll = async () => { throw Error('simulated capture failure'); };
    }"""
    )


async def restore_windows(worker):
    await worker.evaluate(
        "() => { chrome.windows.getAll = globalThis.originalGetAll; }"
    )


async def fixture(ctx, letter):
    async with asyncio.timeout(8):
        while True:
            page = next((p for p in ctx.pages if p.url == BASE + letter), None)
            if page:
                return page
            await asyncio.sleep(0.05)


async def run(root, pw):
    shutil.copytree("dist", root / "extension")
    ctx, _, options = await launch(pw, root)
    worker = ctx.service_workers[0]
    failed_text = await message(options, "vault.captureFailed")
    error_text = await message(options, "vault.error")
    await create(options, "a")
    tab = await fixture(ctx, "a")
    digest = await wait_storage(
        options, "vaultDigest", lambda value: isinstance(value, str) and value
    )
    async with asyncio.timeout(8):
        while not await options.locator("#sessions p[role='status']").text_content():
            await asyncio.sleep(0.05)
    await asyncio.sleep(0.4)
    assert await storage(options, "captureFailed") is False
    assert await options.locator(NOTICE).text_content() == ""
    print("Initial capture has captureFailed false", flush=True)

    await fail_once(worker)
    await tab.reload()
    await wait_storage(options, "captureFailed", lambda value: value is True)
    await wait_notice(options, failed_text)
    assert await storage(options, "vaultDigest") == digest
    print("One-shot getAll failure reports capture failure", flush=True)

    await tab.reload()
    await wait_storage(options, "captureFailed", lambda value: value is False)
    await wait_notice(options, "")
    assert await storage(options, "vaultDigest") == digest
    print("Unchanged snapshot clears failure and warning", flush=True)

    await fail_once(worker)
    await tab.reload()
    await wait_storage(options, "captureFailed", lambda value: value is True)
    await wait_notice(options, failed_text)
    await create(options, "b")
    await fixture(ctx, "b")
    changed = await wait_storage(
        options,
        "vaultDigest",
        lambda value: isinstance(value, str) and value and value != digest,
    )
    await wait_storage(options, "captureFailed", lambda value: value is False)
    await wait_notice(options, "")
    print("Changed snapshot clears failure and warning", flush=True)

    await fail_persistent(worker)
    await tab.reload()
    await wait_storage(options, "captureFailed", lambda value: value is True)
    await wait_notice(options, failed_text)
    await tab.reload()
    await asyncio.sleep(0.6)
    assert await storage(options, "captureFailed") is True
    assert await options.locator(NOTICE).text_content() == failed_text
    print("Persistent failure stays true and visible", flush=True)
    await restore_windows(worker)

    await options.locator("#vault-seconds").fill("1")
    await options.locator("#vault-idle").click()
    await wait_notice(options, error_text)
    await tab.reload()
    await wait_storage(options, "captureFailed", lambda value: value is False)
    assert await options.locator(NOTICE).text_content() == error_text
    assert await storage(options, "vaultDigest") == changed
    print("Capture recovery preserves unrelated notice", flush=True)

    # A delayed failure-flag write must finish before a later recovery clears it.
    await worker.evaluate(
        """() => {
        globalThis.originalSessionSet = chrome.storage.session.set.bind(chrome.storage.session);
        globalThis.slowSetStarted = false;
        globalThis.slowSetCompleted = false;
        chrome.storage.session.set = async items => {
            if (items && items.captureFailed === true) {
                globalThis.slowSetStarted = true;
                await new Promise(resolve => setTimeout(resolve, 500));
                const result = await globalThis.originalSessionSet(items);
                globalThis.slowSetCompleted = true;
                return result;
            }
            return globalThis.originalSessionSet(items);
        };
    }"""
    )
    await fail_once(worker)
    await tab.reload()
    async with asyncio.timeout(8):
        while not await worker.evaluate("globalThis.slowSetStarted === true"):
            await asyncio.sleep(0.05)
    await tab.reload()
    async with asyncio.timeout(8):
        while not await worker.evaluate("globalThis.slowSetCompleted === true"):
            await asyncio.sleep(0.05)
    await wait_storage(options, "captureFailed", lambda value: value is False)
    await asyncio.sleep(0.3)
    assert await storage(options, "captureFailed") is False
    assert await storage(options, "vaultDigest") == changed
    await worker.evaluate("chrome.storage.session.set = globalThis.originalSessionSet; true")
    print("Delayed failure write does not overwrite later recovery", flush=True)
    await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-capture-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
