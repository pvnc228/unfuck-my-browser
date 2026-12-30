"""Exercise dynamic UI errors in a temporary Chrome profile without a provider."""

import asyncio
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright, expect

from sessions import BASE, launch

LANGS = ("ru", "de", "fr", "es", "it", "en")
BAD = {"name": "invalid.json", "mimeType": "application/json", "buffer": b"{"}


async def check(root, pw):
    shutil.copytree("dist", root / "extension")
    ctx, _, page = await launch(pw, root)
    try:
        popup = await ctx.new_page()
        field = await ctx.new_page()
        accessibility = await ctx.new_cdp_session(field)
        await field.goto(BASE)
        await field.evaluate('document.body.innerHTML = `<input type="password">`')
        rows = []
        for lang in (*LANGS, "auto"):
            await page.evaluate("language => chrome.storage.local.set({language})", lang)
            await page.reload()
            await page.wait_for_selector("#ai-save:enabled")
            await popup.goto(page.url.replace("options.html", "popup.html"))
            await popup.click("#ai-preview")
            popup_error = popup.locator("#model-popup p")
            await expect(popup_error).to_have_text(await page.evaluate(
                "async () => (await import('./messages.js')).t('inline.denied')"))
            await field.bring_to_front()
            await field.locator("input").press("Control+Shift+Space")
            tip = field.locator("[data-umb-notice]")
            await tip.wait_for()
            # The inline notice renders inside a closed shadow root.
            tree = await accessibility.send("Accessibility.getFullAXTree")
            expected = await page.evaluate(
                "async () => (await import('./messages.js')).t('inline.field')")
            assert any(expected in node.get("name", {}).get("value", "") for node in tree["nodes"]), lang
            await tip.evaluate("el => el.remove()")
            await page.bring_to_front()
            if lang == "auto":
                break
            await page.locator("#preferences input[type=file]").set_input_files(BAD)
            transfer = page.locator("#preferences div[role=status]")
            await expect(transfer).not_to_be_empty()
            await page.locator("#pack-file").set_input_files(BAD)
            pack = page.locator("#pack-status")
            await expect(pack).not_to_be_empty()
            errors = [await el.text_content() for el in (popup_error, transfer, pack)]
            for selector, value in (("#duration", ""), ("#ai-minute", "0"),
                                    ("#ai-daily", "10000001"), ("#ai-budget", "0.0000001"),
                                    ("#ai-inputRate", "-1"), ("#ai-cacheRate", "-1"),
                                    ("#ai-outputRate", "-1"), ("#ai-ceiling", "1.5")):
                target = page.locator(selector)
                await target.fill(value)
                idle = selector == "#duration"
                await page.click("form button" if idle else "#ai-save")
                await expect(target).to_be_focused()
                message = await page.locator("#notice" if idle else "#ai-status").inner_text()
                label = await target.evaluate("el => el.labels[0].textContent.trim()")
                assert message.startswith(label + " — ") and "{" not in message, message
                errors.append(message)
                await target.fill("30" if idle else "")
            rows.append(errors)
        assert all(len(set(column)) == len(LANGS) for column in zip(*rows))
        await page.click("#vault-lock")
        vault_errors = set()
        for lang in LANGS:
            await page.evaluate("language => chrome.storage.local.set({language})", lang)
            await page.reload()
            await page.fill("#vault-password", "incorrect fictional passphrase")
            await page.click("#vault-unlock")
            notice = page.locator("#vault > p")
            await expect(notice).to_have_text(await page.evaluate(
                "async () => (await import('./messages.js')).t('vault.error')"))
            vault_errors.add(await notice.inner_text())
        assert len(vault_errors) == len(LANGS)
        print(ctx.browser.version, "six locales and Auto, inline, popup, imports, numeric inputs and vault passed")
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory() as folder:
        async with async_playwright() as pw:
            await check(Path(folder), pw)


if __name__ == "__main__":
    asyncio.run(main())
