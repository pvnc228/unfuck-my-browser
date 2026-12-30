"""Offline user support, packaged legal documents and a locally intercepted report."""
import asyncio
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright, expect

from chrome import remote
from sessions import launch

REPORT = "https://github.com/pvnc228/unfuck-my-browser/issues/new"


async def run(root, pw):
    package = root / "extension"
    shutil.copytree("dist", package)
    ctx, cdp, page = await launch(pw, root, unlock=False)
    requests = []

    async def intercept(route):
        req = route.request
        requests.append((req.url, req.method, req.headers.get("referer"), req.post_data))
        await route.fulfill(body="Fictional issue form", content_type="text/plain")

    try:
        await ctx.route("http://**/*", intercept)
        await ctx.route("https://**/*", intercept)
        await ctx.set_offline(True)
        base = page.url.removesuffix("options.html")
        _, _, attach, evaluate = remote(cdp, base, [])
        await page.evaluate("chrome.action.openPopup()")
        popup = await attach("popup.html")
        async with ctx.expect_page(timeout=8000) as opened:
            await evaluate(popup, "document.querySelector('#open-help').click()")
        help_page = await opened.value
        await expect(help_page.locator("#help h2")).to_be_focused()
        assert help_page.url == page.url
        await help_page.close()
        await page.bring_to_front()
        await page.set_viewport_size({"width": 320, "height": 640})
        labels = set()
        for code in ["en", "de", "fr", "it", "es", "ru"]:
            await page.evaluate("code => chrome.storage.local.set({language:code})", code)
            await page.reload()
            await page.press('nav [data-section="help"]', "Enter")
            await expect(page.locator("#help h2")).to_be_focused()
            assert await page.locator("html").get_attribute("lang") == code
            await page.press("#faq summary", "Enter")
            await expect(page.locator("#faq h3")).to_have_count(3)
            await expect(page.locator("#faq h3").first).to_be_visible()
            await page.press("#credits summary", "Enter")
            await expect(page.locator("#legal-text")).to_contain_text("pvnc228")
            await expect(page.locator('nav [data-section="help"]')).to_have_attribute("aria-current", "location")
            assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            labels.add(tuple(await page.locator("#help h2, #faq h3, #credits summary, #report-bug").all_text_contents()))
        assert len(labels) == 6 and all(len(row) == 6 for row in labels)
        files = await page.locator("#legal-file option").evaluate_all("xs => xs.map(x => x.value)")
        expected = {"NOTICE.txt", "LICENSE", "ATTRIBUTION.md", "rerank.NOTICE.txt"}
        expected.update(p.name for p in package.glob("*.license"))
        expected.update(p.relative_to(package).as_posix() for p in (package / "notices").rglob("*") if p.is_file())
        assert len(files) == len(expected) and set(files) == expected
        for name in files:
            await page.select_option("#legal-file", name)
            contents = (package / name).read_bytes().decode("utf-8-sig")
            await page.wait_for_function(
                "s => document.querySelector('#legal-text').textContent === s", arg=contents
            )
        await page.select_option("#legal-file", "ATTRIBUTION.md")
        await page.select_option("#legal-file", "NOTICE.txt")
        await expect(page.locator("#legal-text")).to_contain_text("pvnc228")
        await page.press("#credits summary", "Enter")
        await expect(page.locator("#legal-text")).to_be_empty()
        assert requests == []
        await ctx.set_offline(False)
        async with ctx.expect_page() as opened:
            await page.press("#report-bug", "Enter")
        report = await opened.value
        await report.wait_for_load_state()
        assert report.url == REPORT and await report.evaluate("window.opener === null")
        assert requests == [(REPORT, "GET", None, None)], requests
        print(ctx.browser.version, len(files), "documents, popup, six locales, keyboard, offline and intercepted report passed")
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-help-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
