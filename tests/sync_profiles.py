"""Real signed-out Chrome profiles. Only the transport between sync areas is simulated."""

import asyncio
import shutil
import tempfile
from contextlib import AsyncExitStack
from pathlib import Path

from playwright.async_api import async_playwright, expect
from sessions import launch


async def sync(page):
    return await page.evaluate("chrome.storage.sync.get(null)")


async def deliver(page, patch):
    await page.evaluate("patch => chrome.storage.sync.set(patch)", patch)


async def duration(page, seconds):
    await page.select_option("#unit", "1")
    await page.fill("#duration", str(seconds))
    await page.click("form button")
    await expect(page.locator("#interval")).to_have_text(f"{seconds} сек")


async def preview(page, direction, key):
    if not await page.locator("#transfer").evaluate("e => e.open"):
        await page.click("#transfer summary")
    await page.click("#" + direction)
    await page.check(f"#transfer input[value={key}]")


async def push(page, key):
    before = await sync(page)
    await preview(page, "push", key)
    await page.click("#transfer div button")
    await expect(page.locator("#transfer div")).to_have_text("Сохранено в Chrome")
    after = await sync(page)
    assert before.keys() <= after.keys()
    patch = {k: v for k, v in after.items() if before.get(k) != v}
    assert set(patch) == {"umb.v1." + key}
    return patch


async def pull(page, key):
    await preview(page, "pull", key)
    async with page.expect_navigation():
        await page.click("#transfer div button")
    await page.locator("#vault > h2").wait_for()


async def run(root, pw):
    shutil.copytree("dist", root / "extension")
    async with AsyncExitStack() as stack:
        pages = []
        for profile in ("first", "second"):
            ctx, _, page = await launch(pw, root, unlock=False, profile=profile)
            stack.push_async_callback(ctx.close)
            await ctx.set_offline(True)
            await page.evaluate("chrome.storage.local.set({privateMarker:'fictional'})")
            assert await sync(page) == {}
            pages.append(page)
        a, b = pages
        assert a.url == b.url
        print(ctx.browser.version, "two profiles, same extension ID", flush=True)

        # Both profiles publish while disconnected. Deliver only changed keys.
        await duration(a, 41)
        await b.uncheck("#warnings")
        await expect(b.locator("#warnings")).not_to_be_checked()
        first, second = await asyncio.gather(push(a, "seconds"), push(b, "warnings"))
        assert first == {"umb.v1.seconds": 41} and second == {"umb.v1.warnings": False}
        assert await sync(a) == first and await sync(b) == second
        await deliver(a, second)
        await deliver(b, first)
        assert await sync(a) == await sync(b) == first | second
        await expect(a.locator("#warnings")).to_be_checked()
        await expect(b.locator("#duration")).to_have_value("30")
        await pull(a, "warnings")
        await pull(b, "seconds")
        await expect(a.locator("#warnings")).not_to_be_checked()
        await expect(b.locator("#duration")).to_have_value("41")
        print("Disjoint changes merged only after explicit acceptance", flush=True)

        # A newer delivery invalidates an already selected preview.
        await duration(a, 42)
        await deliver(b, await push(a, "seconds"))
        await preview(b, "pull", "seconds")
        await duration(a, 43)
        await deliver(b, await push(a, "seconds"))
        await b.click("#transfer div button")
        await expect(b.locator("#transfer div")).to_contain_text("Проверьте")
        assert await b.evaluate("chrome.storage.local.get('seconds')") == {
            "seconds": 41
        }
        await pull(b, "seconds")
        await expect(b.locator("#duration")).to_have_value("43")
        print("Stale approval refused, fresh preview applied", flush=True)

        # Exercise both possible outcomes without predicting Chrome's winner.
        for left, right, winner in [(51, 52, 0), (61, 62, 1)]:
            await asyncio.gather(duration(a, left), duration(b, right))
            patches = await asyncio.gather(push(a, "seconds"), push(b, "seconds"))
            for page in pages:
                for index in (1 - winner, winner):
                    await deliver(page, patches[index])
            for page, original in zip(pages, (left, right)):
                assert await sync(page) == second | patches[winner]
                assert await page.evaluate("chrome.storage.local.get('seconds')") == {
                    "seconds": original
                }
            await pull(pages[1 - winner], "seconds")
            for page in pages:
                await expect(page.locator("#duration")).to_have_value(
                    str((left, right)[winner])
                )
                await expect(page.locator("#warnings")).not_to_be_checked()
        print("Both same-key delivery orders converged after approval")


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-sync-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
