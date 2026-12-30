"""P16 navigation and upgrade. Optionally pass a previous unpacked build."""

import asyncio
import shutil
import sys
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright, expect

from chrome import remote
from sessions import BASE, launch


async def run(root, pw, previous):
    package = root / "extension"
    shutil.copytree(previous, package)
    ctx, cdp, page = await launch(pw, root)
    try:
        url = page.url
        prefs = dict(
            language="ru",
            dismissed=True,
            seconds=417,
            automatic=False,
            warnings=True,
            mode="auto",
            dictionaries="en,ru",
        )
        await page.evaluate("prefs => chrome.storage.local.set(prefs)", prefs)
        permissions = await page.evaluate("chrome.permissions.getAll()")
        await page.select_option("#ai-kind", "builtin")
        await page.select_option("#ai-mode", "allow")
        await page.fill("#ai-sites", "umb.invalid")
        await page.select_option("#ai-trigger", "fixed")
        await page.click("#ai-save")
        await page.wait_for_selector("#ai-save:enabled")
        await page.click("#vault-lock")
        await page.wait_for_selector("#vault-unlock")
        await page.close()
        manager = await ctx.new_page()
        await manager.goto("chrome://extensions/")
        if not await manager.locator("#devMode").evaluate("el => el.checked"):
            await manager.locator("#devMode").click()
        item = manager.locator("extensions-item").filter(has_text="Unfuck My Browser")
        shutil.copytree("dist", package, dirs_exist_ok=True)
        async with ctx.expect_event("serviceworker", timeout=8000):
            await item.locator("#dev-reload-button").click(timeout=4000)
        page = await ctx.new_page()
        await page.goto(url)
        await page.wait_for_selector("#vault-unlock")
        assert await page.evaluate("chrome.permissions.getAll()") == permissions
        assert (
            await page.evaluate("keys=>chrome.storage.local.get(keys)", list(prefs))
            == prefs
        )
        assert not await page.locator("#preferences details").first.evaluate(
            "e=>e.open"
        )
        _, _, attach, evaluate = remote(cdp, url.removesuffix("options.html"), [])
        site = await ctx.new_page()
        await site.goto(BASE)

        async def shortcut(button, field, expected):
            await site.bring_to_front()
            await page.evaluate("chrome.action.openPopup()")
            popup = await attach("popup.html")
            async with asyncio.timeout(6):
                while not await evaluate(
                    popup, "!!document.querySelector('#site-mode')?.textContent"
                ):
                    await asyncio.sleep(0.05)
            assert expected in await evaluate(
                popup, "document.querySelector('#site-mode').textContent"
            )
            assert (
                await evaluate(popup, "document.querySelector('#hostname').textContent")
                == "umb.invalid"
            )
            assert await evaluate(
                popup,
                "document.querySelector('#ai-send').hidden && !document.querySelector('pre').textContent",
            )
            if button == "open-vault":
                await evaluate(popup, "document.querySelector('#tab').click()")
                await page.wait_for_function("document.querySelector('#rules li')")
            async with ctx.expect_page(timeout=5000) as opened:
                await evaluate(popup, f"document.getElementById('{button}').click()")
            destination = await opened.value
            await destination.wait_for_selector(field, timeout=6000)
            await expect(destination.locator(field)).to_be_focused()
            await expect(destination.locator(field)).to_be_in_viewport()
            assert destination.url == url
            return destination

        locked = await shortcut("open-vault", "#vault-password", "недоступна")
        await locked.fill("#vault-password", "wrong password")
        await locked.click("#vault-unlock")
        await locked.locator("#vault > p:not(:empty)").wait_for(timeout=5000)
        await locked.fill("#vault-password", "fictional session passphrase")
        await locked.press("#vault-unlock", "Enter")
        await locked.wait_for_selector("#ai-save:enabled", timeout=10000)
        await locked.close()
        access = await shortcut("site-access", "#ai-mode", "800")
        await expect(access.locator("#ai-sites")).to_have_value("umb.invalid")
        await expect(access.locator("#ai-trigger")).to_have_value("fixed")
        await access.fill("#ai-sites", "other.invalid")
        for section in ["diagnostics", "help", "models"]:
            await access.press(f'nav [data-section="{section}"]', "Enter")
            await expect(access.locator(f"#{section} h2")).to_be_focused()
        await expect(access.locator("#ai-sites")).to_have_value("other.invalid")
        assert await access.evaluate("chrome.permissions.getAll()") == permissions
        print(
            ctx.browser.version,
            "reload, prefs, vault retry, site, keyboard, unsaved edits passed",
        )
        candidate_labels = set()
        for code in ["en", "ru", "de", "fr", "it", "es"]:
            await access.evaluate(
                "language=>chrome.storage.local.set({language})", code
            )
            await access.reload()
            await access.wait_for_selector("#ai-save:enabled")
            await access.locator("#candidates").wait_for()
            assert not await access.locator("#candidates").is_checked()
            candidate_labels.add(await access.locator("label:has(#candidates)").inner_text())
            for width in [320, 650, 1024]:
                await access.set_viewport_size(dict(width=width, height=720))
                for zoom in [1, 1.5, 2]:
                    await access.evaluate(
                        "z=>document.documentElement.style.zoom=z", zoom
                    )
                    assert await access.evaluate(
                        "document.documentElement.scrollWidth <= innerWidth+1"
                    ), (code, width, zoom)
            await access.evaluate("document.documentElement.style.zoom=1")
            initial = await access.evaluate("devicePixelRatio")
            for zoom in [1.25, 1.5, 2, 1]:
                await access.evaluate(
                    "async z=>chrome.tabs.setZoom((await chrome.tabs.getCurrent()).id,z)",
                    zoom,
                )
                await access.wait_for_function(
                    "z=>Math.abs(devicePixelRatio-z)<.02",
                    arg=zoom * initial,
                    timeout=2500,
                )
                assert await access.evaluate(
                    "document.documentElement.scrollWidth <= innerWidth+1"
                )
        assert len(candidate_labels) == 6, candidate_labels
        print("54 settings layouts and 18 Chrome zoom cases passed")
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-interface-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw, sys.argv[1] if len(sys.argv) > 1 else "dist")


if __name__ == "__main__":
    asyncio.run(main())
