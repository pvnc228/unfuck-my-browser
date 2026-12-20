"""Opt-in real Chrome inference. Downloads several GB once to a disposable profile."""

import argparse
import asyncio
import shutil
import tempfile
import time
from pathlib import Path

from playwright.async_api import async_playwright

from chrome import remote


async def run(pw, root, mode):
    pkg = root / "extension"
    shutil.copytree("dist", pkg, dirs_exist_ok=True)
    ctx = await pw.chromium.launch_persistent_context(
        root / "profile",
        channel="chrome",
        headless=True,
        ignore_default_args=True,
        args=[
            "--user-data-dir=" + str(root / "profile"),
            "--remote-debugging-pipe",
            "--no-first-run",
            "--no-default-browser-check",
            "--enable-unsafe-extension-debugging",
            "--headless=new",
            "--enable-gpu",
            "about:blank",
        ],
        timeout=20000,
    )
    try:
        cdp = await ctx.browser.new_browser_cdp_session()
        ext = await cdp.send("Extensions.loadUnpacked", {"path": str(pkg)})
        base = "chrome-extension://" + ext["id"] + "/"
        worker = next(iter(ctx.service_workers), None) or await ctx.wait_for_event("serviceworker")
        await worker.evaluate("chrome.storage.local.set({language:'ru'})")
        options = await ctx.new_page()
        await options.goto(base + "options.html")
        options.set_default_timeout(15000)
        await asyncio.sleep(6)
        print(
            mode,
            ctx.browser.version,
            next(
                item["id"]
                for item in (await cdp.send("SystemInfo.getProcessInfo"))["processInfo"]
                if item["type"] == "browser"
            ),
            flush=True,
        )
        options.on(
            "console",
            lambda msg: (
                print(msg.text, flush=True)
                if msg.text.startswith("Model progress")
                else None
            ),
        )
        state = await options.evaluate(
            """async install=> {
            const l=[{type:'text',languages:['en']}], opts={expectedInputs:l,expectedOutputs:l};

            let status=await LanguageModel.availability(opts);
            if(install){
              for(let i=0;i<20&&status==='unavailable';i++){
                await new Promise(r=>setTimeout(r,1000));
                status=await LanguageModel.availability(opts);
              }
              const session=await LanguageModel.create({...opts,signal:AbortSignal.timeout(1200000),
                monitor(m){
                  let last=-1;
                  m.addEventListener('downloadprogress',e=>{
                    const p=Math.floor(e.loaded*10);
                    if(p!==last){last=p;console.log('Model progress '+p*10)}
                  });
                }
              });
              session.destroy();
            }
            return await LanguageModel.availability(opts);
        }""",
            mode == "install",
        )
        print("state", state, flush=True)
        assert state == "available"
        await options.locator("#vault-password").fill(
            "only a fictional temporary passphrase"
        )
        if await options.locator("#vault-setup").count():
            await options.locator("#vault-saved").check()
            await options.locator("#vault-setup").click()
        else:
            await options.locator("#vault-unlock").click()
        await options.locator("#ai-save:enabled").wait_for()
        if mode == "install":
            await options.select_option("#ai-kind", "builtin")
            await options.locator("#ai-model").fill("en")
            await options.select_option("#ai-mode", "allow")
            await options.locator("#ai-sites").fill("umb.invalid")
            await options.locator("#ai-save").click()
            await options.locator("#ai-save:enabled").wait_for()
            assert await options.locator("#ai-status").inner_text() == "Сохранено."
            return
        assert await options.locator("#ai-kind").input_value() == "builtin"
        await options.close()
        await ctx.route(
            "https://umb.invalid/**",
            lambda r: r.fulfill(body="<textarea></textarea>", content_type="text/html"),
        )
        page = await ctx.new_page()
        await page.goto("https://umb.invalid/test")
        start = time.monotonic()
        await page.locator("textarea").fill("Reply with just the word BLUE.")
        await asyncio.sleep(
            max(0, (0 if mode == "early" else 8) - (time.monotonic() - start))
        )
        _, _, attach, evaluate = remote(cdp, base, [])
        worker = next(w for w in ctx.service_workers if w.url == base + "worker.js")
        await worker.evaluate("chrome.action.openPopup()")
        popup = await attach("popup.html")

        async def wait(expr):
            async with asyncio.timeout(75):
                while not await evaluate(popup, expr):
                    await asyncio.sleep(0.1)

        t = time.monotonic()
        await evaluate(popup, "document.querySelector('#ai-preview').click()")
        await wait(
            "!document.querySelector('#ai-send').hidden || !document.querySelector('#ai-preview').disabled"
        )
        ready = time.monotonic() - t
        if await evaluate(popup, "!document.querySelector('#ai-send').hidden"):
            assert await evaluate(
                popup,
                "document.querySelector('pre').textContent==='Reply with just the word BLUE.' && document.querySelector('#model-popup p').textContent.includes('Chrome')",
            )
            await evaluate(popup, "document.querySelector('#ai-send').click()")
            await wait("!document.querySelector('#ai-preview').disabled")
        success = await evaluate(
            popup,
            "document.querySelector('#model-popup p').textContent==='Ответ Chrome' && !!document.querySelector('pre').textContent.trim()",
        )
        expected = await evaluate(
            popup, "document.querySelector('pre').textContent.trim()==='BLUE'"
        )
        print(
            mode,
            "preview",
            round(ready, 2),
            "total",
            round(time.monotonic() - t, 2),
            "reply",
            success,
            "exact",
            expected,
            flush=True,
        )
        return success
    finally:
        await ctx.close()


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--download-model",
        action="store_true",
        required=True,
        help="Allow the Chrome component download in a temporary profile",
    )
    parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="umb-builtin-") as directory:
        async with async_playwright() as pw:
            root = Path(directory).resolve()
            await run(pw, root, "install")
            results = [await run(pw, root, mode) for mode in ("focus", "early") * 3]
            assert all(results), results


if __name__ == "__main__":
    asyncio.run(main())
