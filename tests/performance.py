"""Compare disposable headless Chrome profiles. Print synthetic aggregates only."""

import argparse
import asyncio
import json
import math
from pathlib import Path
from statistics import median
import tempfile
import time

from playwright.async_api import async_playwright
import psutil


async def sample(cdp):
    processes = (await cdp.send("SystemInfo.getProcessInfo"))["processInfo"]
    rss = sum(psutil.Process(p["id"]).memory_info().rss for p in processes)
    return time.monotonic(), rss / 2**20, {p["id"]: p["cpuTime"] for p in processes}


async def idle(cdp):
    await asyncio.sleep(3)
    start, _, before = await sample(cdp)
    await asyncio.sleep(3)
    end, rss, after = await sample(cdp)
    if before.keys() != after.keys():
        raise RuntimeError("Chrome processes changed during idle sampling")
    cpu = sum(after[k] - before[k] for k in after)
    return round(rss, 1), round(100 * cpu / (end - start), 2)


async def measure(page, correction, loaded):
    expected = ("hello " if loaded else "hlelo ") if correction else "x"
    await page.evaluate("""expected => {
        const field = document.querySelector("input");
        field.focus();
        field.value = expected === "x" ? "" : "hlelo";
        window.elapsed = new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Error("missing edit")), 10000);
            field.addEventListener("input", event => {
                const start = event.timeStamp;
                function frame() {
                    if (field.value !== expected) return requestAnimationFrame(frame);
                    clearTimeout(timer);
                    resolve(performance.now() - start);
                }
                requestAnimationFrame(frame);
            }, {once:true});
        });
    }""", expected)
    await page.keyboard.press("Space" if correction else "x")
    return round(await page.evaluate("window.elapsed"), 2)


def stats(values):
    return [round(median(values), 2), sorted(values)[math.ceil(.95 * len(values)) - 1]]


async def run(pw, root, package, trial, cold):
    ctx = await pw.chromium.launch_persistent_context(
        root, channel="chrome", headless=True, ignore_default_args=["--disable-extensions"],
        args=["--enable-unsafe-extension-debugging", "--disable-background-networking",
              "--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=127.0.0.1:1"],
    )
    try:
        cdp = await ctx.browser.new_browser_cdp_session()
        if package:
            loaded = await cdp.send("Extensions.loadUnpacked", {"path": str(package.resolve())})
            url = f"chrome-extension://{loaded['id']}/worker.js"
            worker = next((w for w in ctx.service_workers if w.url == url), None)
            if not worker:
                worker = await ctx.wait_for_event("serviceworker", predicate=lambda w: w.url == url)
            await worker.evaluate("chrome.storage.local.set({mode:'auto'})")
        await ctx.set_offline(True)
        await ctx.route("https://bench.test/**", lambda route: route.fulfill(
            content_type="text/html", body="<input>"))
        page = ctx.pages[0]
        await page.goto("https://bench.test/0")
        if cold:
            await page.bring_to_front()
            print(json.dumps(dict(chrome=ctx.browser.version, trial=trial, umb=bool(package),
                                  first_space_ms=await measure(page, True, package))), flush=True)
            return
        for count in (1, 10, 50):
            for i in range(len(ctx.pages), count):
                tab = await ctx.new_page()
                await tab.goto(f"https://bench.test/{i}")
            await page.bring_to_front()
            assert len(ctx.pages) == count
            row = dict(chrome=ctx.browser.version, trial=trial, umb=bool(package), tabs=count)
            if count == 1:
                row["first_ms"] = [await measure(page, kind, package) for kind in (False, True)]
            for kind, name in enumerate(("typing_ms", "space_ms")):
                row[name] = stats([await measure(page, kind, package) for _ in range(25)])
            row["rss_mib"], row["cpu_pct"] = await idle(cdp)
            print(json.dumps(row), flush=True)
    finally:
        await ctx.close()


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--package", type=Path, default=Path("dist"))
    parser.add_argument("--trials", type=int, default=3)
    parser.add_argument("--cold", action="store_true", help="Space as the first key in a new profile")
    args = parser.parse_args()
    if args.trials < 1:
        parser.error("--trials must be positive")
    async with async_playwright() as pw:
        for trial in range(1, args.trials + 1):
            for package in ([None, args.package] if trial % 2 else [args.package, None]):
                with tempfile.TemporaryDirectory(prefix="umb-perf-") as root:
                    await run(pw, root, package, trial, args.cold)


if __name__ == "__main__":
    asyncio.run(main())
