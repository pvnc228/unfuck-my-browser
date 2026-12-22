"""Run with Playwright's Chromium Headless Shell, which has a private clipboard."""

import asyncio
import ctypes
from pathlib import Path
import sys

from playwright.async_api import async_playwright


async def main():
    sequence = ctypes.windll.user32.GetClipboardSequenceNumber if sys.platform == "win32" else None
    before = sequence() if sequence else None
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        try:
            page = await browser.new_page()
            await page.context.set_offline(True)
            await page.route("https://paste.test/", lambda r: r.fulfill(
                content_type="text/html", body="<textarea>cmopuetr </textarea><input>"))
            await page.goto("https://paste.test/")
            assert "HeadlessChrome" in await page.evaluate("navigator.userAgent")
            await page.evaluate("""() => {
                window.messages = [];
                window.events = [];
                document.addEventListener("input", e => events.push([e.inputType,e.isTrusted]));
                window.chrome = {
                    extension: { inIncognitoContext: false },
                    storage: { local: { get: async () => ({mode:"auto"}), onChanged:{addListener(){}} } },
                    runtime: { id:"fixture", onMessage:{addListener(){}},
                        sendMessage: async () => messages.push("message") }
                };
            }""")
            await page.add_script_tag(path=str(Path("dist/typing.js").resolve()))
            await page.locator("textarea").select_text()
            await page.keyboard.press("Control+c")
            await page.locator("input").focus()
            await page.keyboard.press("Control+v")
            assert await page.input_value("input") == "cmopuetr "
            assert await page.evaluate("events") == [["insertFromPaste", True]]
            assert await page.evaluate("messages") == []
            await page.keyboard.press("Backspace")
            await page.keyboard.press("Space")
            assert await page.evaluate("messages") == ["message"]
            print(browser.version, "trusted paste skipped, typed space forwarded")
        finally:
            await browser.close()
    if sequence:
        assert sequence() == before, "Windows clipboard sequence changed during the test"


if __name__ == "__main__":
    asyncio.run(main())
