"""P9 in a signed-out, offline Chrome profile. No provider or sync account."""

import asyncio
import json
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright, expect
from sessions import launch


async def run(root, pw):
    shutil.copytree("dist", root / "extension")
    ctx, _, page = await launch(pw, root, unlock=False, russian=False)
    try:
        await ctx.set_offline(True)
        print(ctx.browser.version, flush=True)
        await page.set_viewport_size({"width": 360, "height": 720})
        assert await page.locator("#preferences details").first.evaluate("e => e.open")
        assert await page.locator("#warnings").is_checked()
        assert await page.locator("#automatic").is_checked()
        assert await page.locator("#typing").input_value() == "tab"
        assert not await page.locator("#candidates").is_checked()
        await page.locator("#candidates").wait_for()
        selected = page.locator("#editing #dictionaries :checked")
        assert await selected.count() == 6
        await page.click("#dictionaries-pair")
        await page.wait_for_function("() => !document.querySelector('#dictionaries').disabled")
        await page.reload()
        await expect(selected).to_have_count(2)
        assert await selected.evaluate_all("xs => xs.map(x => x.value)") == ["en", "ru"]
        await page.uncheck("#dictionaries input[value=ru]")
        await page.locator("#dictionaries input[value=en]").click()
        await expect(selected).to_have_count(1)
        assert await selected.first.get_attribute("value") == "en"
        assert await page.locator("#dictionaries [role=status]").inner_text()
        await page.click("#dictionaries-all")
        await expect(selected).to_have_count(6)
        other = await ctx.new_page()
        await other.goto(page.url)
        await other.click("#dictionaries-pair")
        await expect(selected).to_have_count(2)
        await other.close()
        await page.bring_to_front()
        await page.click("#dictionaries-all")
        await expect(selected).to_have_count(6)
        await page.locator("#dismiss").press("Enter")
        await page.wait_for_function(
            "async () => (await chrome.storage.local.get('dismissed')).dismissed"
        )
        await page.reload()
        await page.locator("#language").wait_for()
        assert not await page.locator("#preferences details").first.evaluate(
            "e => e.open"
        )
        browser = await page.evaluate("chrome.i18n.getUILanguage().split('-')[0]")
        headings = set()
        vault_labels = set()
        popup = await ctx.new_page()
        popup_url = page.url.replace("options.html", "popup.html")
        popup_labels = set()
        for code in ["de", "es", "it", "fr", "ru", "en", "auto"]:
            async with page.expect_navigation():
                await page.select_option("#language", code)
            await page.locator("#vault > h2").wait_for()
            expected = (
                code
                if code != "auto"
                else browser
                if browser in ["de", "es", "it", "fr", "ru"]
                else "en"
            )
            assert await page.locator("html").get_attribute("lang") == expected
            await popup.goto(popup_url)
            await popup.locator("#vault > h2").wait_for()
            assert await popup.locator("html").get_attribute("lang") == expected
            popup_labels.add(await popup.locator("#ai-preview").inner_text())
            vault_labels.add(await page.locator("#vault-setup").inner_text())
            headings.add(await page.locator("#run").inner_text())
            assert await page.evaluate(
                "document.documentElement.scrollWidth <= innerWidth"
            ), code
            assert await page.locator("#language").input_value() == code
        assert len(headings) == len(vault_labels) == len(popup_labels) == 6, (
            headings,
            vault_labels,
            popup_labels,
        )
        await popup.close()
        await page.bring_to_front()
        await page.locator("#preferences summary").first.press("Enter")
        for value, expected in [
            ("Hello", "Hello world"),
            ("ghbdtn", "привет"),
            ("првиет", "привет"),
        ]:
            await page.fill("#demo", value)
            await page.wait_for_function(
                "s => document.querySelector('details [role=status]').textContent === s",
                arg=expected,
                timeout=30000,
            )
            await page.press("#demo", "Tab")
            assert await page.input_value("#demo") == expected
        await page.uncheck("#dictionaries input[value=ru]")
        await page.wait_for_function(
            "async () => (await chrome.storage.local.get('dictionaries')).dictionaries === 'en,de,fr,es,it'"
        )
        assert (
            await page.evaluate(
                "chrome.runtime.sendMessage({type:'correct',word:'ghbdtn'})",
            )
            is None
        )
        await page.evaluate("chrome.storage.local.set({secret:'fictional-marker'})")
        await page.click("#transfer summary")
        async with page.expect_download() as downloaded:
            await page.click("#export")
        data = json.loads((await (await downloaded.value).path()).read_text())
        assert set(data) == {"version", "settings"} and data["version"] == 2
        assert set(data["settings"]) == {
            "automatic",
            "warnings",
            "seconds",
            "mode",
            "dictionaries",
            "language",
            "candidates",
        }
        assert data["settings"]["candidates"] is False
        assert "fictional-marker" not in str(data)
        data["settings"]["seconds"] = 42
        legacy = {
            "version": 1,
            "settings": {key: value for key, value in data["settings"].items() if key != "candidates"},
        }

        async def upload(obj):
            await page.set_input_files(
                "#transfer input[type=file]",
                {
                    "name": "sample.json",
                    "mimeType": "application/json",
                    "buffer": json.dumps(obj).encode(),
                },
            )

        await upload({**data, "version": 3})
        await expect(page.locator("#transfer [role=status]")).not_to_be_empty()
        assert await page.evaluate("chrome.storage.local.get('seconds')") == {}
        await upload({**data, "settings": data["settings"], "version": 1})
        await expect(page.locator("#transfer [role=status]")).not_to_be_empty()
        assert await page.evaluate("chrome.storage.local.get('seconds')") == {}
        await upload(legacy)
        await page.check("#transfer input[value=seconds]")
        async with page.expect_navigation():
            await page.click("#transfer div button")
        await page.click("#transfer summary")
        assert await page.input_value("#duration") == "42"
        assert not await page.locator("#candidates").is_checked()
        await page.check("#candidates")
        await page.wait_for_function(
            "async () => (await chrome.storage.local.get('candidates')).candidates === true"
        )
        await page.click("#push")
        await page.check("#transfer input[value=seconds]")
        await page.click("#transfer div button")
        await page.wait_for_function(
            "async () => (await chrome.storage.sync.get(null))['umb.v1.seconds'] === 42"
        )
        synced = await page.evaluate("chrome.storage.sync.get(null)")
        assert synced == {"umb.v1.seconds": 42}, synced
        await page.evaluate("chrome.storage.sync.set({'umb.v1.seconds':87})")
        await page.click("#pull")
        await page.check("#transfer input[value=seconds]")
        await page.evaluate("chrome.storage.sync.set({'umb.v1.seconds':88})")
        await page.click("#transfer div button")
        await expect(page.locator("#transfer [role=status]")).not_to_be_empty()
        assert await page.evaluate("chrome.storage.local.get('seconds')") == {
            "seconds": 42
        }
        await page.click("#pull")
        await page.check("#transfer input[value=seconds]")
        async with page.expect_navigation():
            await page.click("#transfer div button")
        await expect(page.locator("#duration")).to_have_value("88")
        await page.click("#transfer summary")
        await page.click("#push")
        await page.check("#transfer input[value=candidates]")
        await page.click("#transfer div button")
        await page.wait_for_function(
            "async () => (await chrome.storage.sync.get('umb.v1.candidates'))['umb.v1.candidates'] === true"
        )
        await page.evaluate("chrome.storage.sync.set({'umb.v1.candidates': false})")
        await page.click("#pull")
        await page.check("#transfer input[value=candidates]")
        async with page.expect_navigation():
            await page.click("#transfer div button")
        assert not await page.locator("#candidates").is_checked()
        other = await ctx.new_page()
        await other.goto(page.url)
        await other.locator("#language").wait_for()
        race = """async seconds => {
          const {apply, local} = await import('./portability.js');
          const before = {...await local(), seconds: 88};
          try {
            await apply('file', ['seconds'], before, {...before, seconds});
            return true;
          } catch { return false; }
        }"""
        results = await asyncio.gather(
            page.evaluate(race, 99), other.evaluate(race, 100)
        )
        assert sorted(results) == [False, True]
        assert (await page.evaluate("chrome.storage.local.get('seconds')"))[
            "seconds"
        ] == (99 if results[0] else 100)
        print(
            "Six locales, Auto, skip, demo, dictionary switch, JSON and local Chrome Sync passed"
        )
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-p9-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
