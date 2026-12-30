"""P22-01 protected options fields must not persist in Chrome session files."""

import asyncio
import json
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from sessions import launch

PASSWORD = "P25 fictional vault password"
SITES = "p25privsites.invalid"
DOMAIN_HOST = "p25privdomains.invalid"
DOMAIN = "P25PRIV_DOMAIN_ALPHA"
RULE_ALPHA = "P25PRIV_RULE_ALPHA"
RULE_BETA = "P25PRIV_RULE_BETA"
PRESET = "P25PRIV_PRESET_ALPHA"
PACK_HOST = "p25privpack.invalid"
PACK = "P25PRIV_PACK_ALPHA"
MARKERS = [SITES, RULE_ALPHA, RULE_BETA, DOMAIN_HOST, DOMAIN, PRESET, PACK_HOST, PACK]


def scan(files, base, markers):
    encoded = [(m, m.encode("utf-8"), m.encode("utf-16le")) for m in markers]
    hits = []
    for path in files:
        try:
            data = path.read_bytes()
        except OSError:
            continue
        for marker, utf8, utf16 in encoded:
            if utf8 in data or utf16 in data:
                hits.append((marker, path.relative_to(base).as_posix()))
    return sorted(set(hits))


async def config(page):
    return await page.evaluate(
        """() => new Promise((resolve, reject) => {
        const port = chrome.runtime.connect({name: 'models'});
        port.onDisconnect.addListener(() => reject(Error('Disconnected')));
        port.onMessage.addListener(message => {
            port.disconnect();
            if (message.error) reject(Error('Unavailable'));
            else resolve(message.config);
        });
        port.postMessage({action: 'get'});
    })"""
    )


async def save(page):
    await page.locator("#ai-save").click()
    await page.wait_for_function(
        "() => !document.querySelector('#ai-save').disabled && "
        "document.querySelector('#ai-status').textContent.length > 0"
    )


async def run(root, pw, mode):
    shutil.copytree("dist", root / "extension")
    ctx, _, page = await launch(pw, root, unlock=False, russian=False, profile="profile")
    logs = []
    ctx.on("console", lambda message: logs.append(message.text))
    try:
        await page.locator("#vault-password").fill(PASSWORD)
        await page.locator("#vault-saved").check()
        await page.locator("#vault-setup").click()
        await page.locator("#session-preview").wait_for(timeout=15000)
        await page.locator("#ai-save:enabled").wait_for(timeout=10000)

        attrs = await page.evaluate(
            """() => {
            const ids = ['ai-sites', 'ai-presets', 'ai-rules', 'ai-domains', 'pack-result',
                'ai-base', 'ai-model', 'ai-key', 'ai-minute', 'ai-daily', 'ai-budget',
                'ai-inputRate', 'ai-cacheRate', 'ai-outputRate', 'ai-ceiling'];
            return Object.fromEntries(ids.map(id => {
                const field = document.getElementById(id);
                return [id, field && field.getAttribute('autocomplete')];
            }));
        }"""
        )
        for field in [
            "ai-sites", "ai-presets", "ai-rules", "ai-domains", "pack-result",
            "ai-base", "ai-model", "ai-minute", "ai-daily", "ai-budget",
            "ai-inputRate", "ai-cacheRate", "ai-outputRate", "ai-ceiling",
        ]:
            assert attrs[field] == "off", (field, attrs[field])
        assert attrs["ai-key"] == "new-password", attrs["ai-key"]

        await page.locator("#ai-kind").select_option("builtin")
        await page.locator("#ai-mode").select_option("allow")
        await page.locator("#ai-sites").fill(SITES)
        await page.locator("#ai-rules").fill(RULE_ALPHA)
        await page.locator("#ai-domains").fill(f"{DOMAIN_HOST} {DOMAIN}")
        await page.locator("details:has(#ai-presets) summary").click()
        await page.locator("#ai-presets").fill(f"www.youtube.com {PRESET}\n")
        await save(page)
        saved = await config(page)
        assert saved["kind"] == "builtin" and saved["mode"] == "allow", saved
        assert saved["sites"] == SITES, saved
        assert saved["rules"] == RULE_ALPHA, saved
        assert saved["domains"] == f"{DOMAIN_HOST} {DOMAIN}", saved
        assert saved["presets"].strip() == f"www.youtube.com {PRESET}", saved

        await page.locator("#ai-rules").fill(RULE_BETA)
        await save(page)
        assert (await config(page))["rules"] == RULE_BETA
        await page.reload()
        await page.locator("#ai-save:enabled").wait_for(timeout=15000)
        values = await page.evaluate(
            """() => Object.fromEntries(['ai-sites', 'ai-rules', 'ai-domains', 'ai-presets']
                .map(id => [id, document.getElementById(id).value]))"""
        )
        assert values["ai-sites"] == SITES, values
        assert values["ai-rules"] == RULE_BETA, values
        assert values["ai-domains"] == f"{DOMAIN_HOST} {DOMAIN}", values
        assert values["ai-presets"].strip() == f"www.youtube.com {PRESET}", values

        pack = {
            "format": "umb.site-rules",
            "version": 1,
            "rules": [{"host": PACK_HOST, "instruction": PACK}],
        }
        await page.locator("#pack-file").set_input_files({
            "name": "fictional-pack.json",
            "mimeType": "application/json",
            "buffer": json.dumps(pack).encode(),
        })
        await page.wait_for_function(
            "markers => !document.querySelector('#pack-preview').hidden && "
            "markers.every(marker => document.querySelector('#pack-result').value.includes(marker))",
            arg=[DOMAIN, PACK],
        )
        preview = await page.locator("#pack-result").input_value()
        assert DOMAIN in preview and PACK in preview, preview

        if mode == "lock_before_background":
            await page.locator("#vault-lock").click()
            await page.locator("#vault-unlock").wait_for(timeout=5000)
        other = await ctx.new_page()
        await other.goto("about:blank")
        await other.bring_to_front()
        await page.wait_for_timeout(1400)
        if mode == "lock_after_background":
            await page.bring_to_front()
            await page.locator("#vault-lock").click()
            await page.locator("#vault-unlock").wait_for(timeout=5000)
            await page.wait_for_timeout(500)
    finally:
        await ctx.close()

    profile = root / "profile"
    sessions_dir = profile / "Default" / "Sessions"
    session_files = sorted(
        path for path in sessions_dir.rglob("*") if path.is_file()
    ) if sessions_dir.exists() else []
    assert session_files, f"Chrome wrote no session files in {sessions_dir}"
    all_files = [path for path in profile.rglob("*") if path.is_file()]
    all_hits = scan(all_files, profile, MARKERS)
    session_hits = [hit for hit in all_hits if hit[1].startswith("Default/Sessions/")]
    assert not session_hits, (mode, session_hits)
    assert not all_hits, (mode, all_hits)
    for marker in MARKERS:
        assert not any(marker in log for log in logs), (mode, marker, logs)
    print(
        f"P22-01 session privacy mode={mode} files={len(session_files)} hits=0",
        flush=True,
    )


async def main():
    if not Path("dist").is_dir():
        raise SystemExit("Run from the repository root after building dist.")
    with tempfile.TemporaryDirectory(prefix="umb-session-privacy-") as directory:
        base = Path(directory)
        async with async_playwright() as pw:
            for mode in ("plain", "lock_before_background", "lock_after_background"):
                root = base / mode
                root.mkdir()
                await run(root, pw, mode)
    print("P22-01 session privacy passed", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
