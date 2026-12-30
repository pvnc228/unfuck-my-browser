"""P25 P24-02: strict host normalization parity and pack/config rejection in isolated Chrome."""

import asyncio
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from sessions import launch

REPO = Path(__file__).resolve().parent.parent
VECTORS = [
    "Example.COM",
    "Bücher.example",
    "xn--bcher-kva.example",
    "sub.example.org",
    "localhost",
    "127.0.0.1",
    "*.example.org",
    "example.*",
    "exa*mple.org",
    'b"d.example.org',
    "b'd.example.org",
    "x<y.example.org",
    "x>y.example.org",
    "%2A.example.org",
    "exa%6Dple.org",
    "exa%2Ample.org",
    "example.org/path",
    "example.org:8080",
    "user@example.org",
    "example.org?x",
    "example.org#x",
    "example.org\\x",
    "example.org;x",
    "example.org,x",
    "example.org|evil",
    "example.org^x",
    "example.org[1]",
    "not valid.example",
    "exa\tmple.org",
    "exa\u0000mple.org",
    "exa\u00a0mple.org",
    "example.org.",
    ".example.org",
    "example..org",
    "-example.org",
    "example-.org",
    "example.org_extra",
    "",
]
VALID = {
    "Example.COM": "example.com",
    "Bücher.example": "xn--bcher-kva.example",
    "xn--bcher-kva.example": "xn--bcher-kva.example",
    "sub.example.org": "sub.example.org",
    "localhost": "localhost",
    "127.0.0.1": "127.0.0.1",
}
IMPORT_ERROR = (
    "Не удалось импортировать набор. Проверьте, что это корректный JSON "
    "umb.site-rules v1 не более 16 КиБ."
)
APPLIED = "Правила добавлены. Всё ещё нужно нажать «Сохранить модель»."
VALIDATION_ERROR = (
    "Проверьте адрес, доступ к сайту API, ключ, модель, сайты, лимиты и обе цены."
)


def node_results(vectors):
    script = f"""
import {{ normalizeHost }} from {json.dumps((REPO / "dist" / "packs.js").as_uri())};
let input = "";
for await (const chunk of process.stdin) input += chunk;
const vectors = JSON.parse(input);
const results = vectors.map(value => {{
    try {{ return {{ accepted: true, normalized: normalizeHost(value) }}; }}
    catch {{ return {{ accepted: false }}; }}
}});
process.stdout.write(JSON.stringify(results));
"""
    completed = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        input=json.dumps(vectors),
        text=True,
        encoding="utf-8",
        capture_output=True,
        cwd=REPO,
        check=True,
    )
    return json.loads(completed.stdout)


async def run(root, pw):
    package = root / "extension"
    shutil.copytree(REPO / "dist", package)
    ctx, _, options = await launch(pw, root)
    try:
        print(ctx.browser.version, flush=True)
        node = node_results(VECTORS)
        chrome = await options.evaluate(
            """async vectors => {
            const { normalizeHost } = await import("./packs.js");
            return vectors.map(value => {
                try { return {accepted: true, normalized: normalizeHost(value)}; }
                catch { return {accepted: false}; }
            });
        }""",
            VECTORS,
        )
        assert chrome == node, "Chrome and Node normalizeHost differ"
        for index, value in enumerate(VECTORS):
            if value in VALID:
                assert chrome[index] == {
                    "accepted": True,
                    "normalized": VALID[value],
                }, (value, chrome[index])
            else:
                assert chrome[index] == {"accepted": False}, (value, chrome[index])
        print(f"normalizeHost parity: {len(VECTORS)} vectors accepted/rejected identically")
        await options.locator("#ai-domains").wait_for()
        await options.locator("#ai-save:enabled").wait_for()

        async def upload(name, payload):
            await options.set_input_files(
                "#pack-file",
                {"name": name, "mimeType": "application/json", "buffer": payload},
            )

        async def wait_text(selector, text):
            await options.wait_for_function(
                "([selector, text]) => document.querySelector(selector).textContent === text",
                arg=[selector, text],
            )

        async def get_config():
            return await options.evaluate(
                """() => new Promise(resolve => {
                const port = chrome.runtime.connect({name: 'models'});
                port.onMessage.addListener(msg => {
                    port.disconnect();
                    resolve(msg);
                });
                port.postMessage({action: 'get'});
            })"""
            )

        async def save_config(config):
            return await options.evaluate(
                """config => new Promise(resolve => {
                const port = chrome.runtime.connect({name: 'models'});
                port.onMessage.addListener(msg => {
                    port.disconnect();
                    resolve(msg);
                });
                port.postMessage({action: 'save', config});
            })""",
                config,
            )

        initial_domains = await options.input_value("#ai-domains")
        for name, host in [
            ("wildcard.json", "*.example.org"),
            ("quote.json", 'b"d.example.org'),
            ("encoded.json", "exa%6Dple.org"),
        ]:
            await options.evaluate(
                "document.querySelector('#pack-status').textContent = ''"
            )
            await upload(
                name,
                json.dumps(
                    {
                        "format": "umb.site-rules",
                        "version": 1,
                        "name": "Fictional invalid pack",
                        "rules": [
                            {
                                "host": host,
                                "instruction": "Use a concise tone.",
                            }
                        ],
                    }
                ).encode(),
            )
            await wait_text("#pack-status", IMPORT_ERROR)
            assert await options.locator("#pack-preview").is_hidden()
            assert await options.locator("#pack-rules li").count() == 0
            assert await options.locator("#pack-replaced li").count() == 0
            assert await options.input_value("#pack-result") == ""
            assert await options.input_value("#ai-domains") == initial_domains
            await options.evaluate("document.querySelector('#pack-apply').click()")
            assert await options.locator("#pack-preview").is_hidden()
            assert await options.input_value("#ai-domains") == initial_domains
            assert await options.locator("#pack-status").inner_text() == IMPORT_ERROR
        print("Invalid wildcard/quote/encoded packs rejected without preview or apply")

        valid_pack = {
            "format": "umb.site-rules",
            "version": 1,
            "name": "Fictional valid pack",
            "rules": [
                {"host": "Bücher.example", "instruction": "Use fictional examples."},
                {"host": "Example.COM", "instruction": "Keep it short."},
            ],
        }
        expected_domains = (
            "xn--bcher-kva.example Use fictional examples.\n"
            "example.com Keep it short."
        )
        await options.evaluate("document.querySelector('#pack-status').textContent = ''")
        await upload("valid.json", json.dumps(valid_pack).encode())
        await options.locator("#pack-preview").wait_for(state="visible")
        assert await options.locator("#pack-rules li").all_inner_texts() == [
            "xn--bcher-kva.example Use fictional examples.",
            "example.com Keep it short.",
        ]
        assert await options.input_value("#pack-result") == expected_domains
        assert await options.evaluate("document.activeElement.id") == "pack-preview-title"
        await options.click("#pack-apply")
        await options.locator("#pack-preview").wait_for(state="hidden")
        assert await options.input_value("#ai-domains") == expected_domains
        assert await options.locator("#pack-status").inner_text() == APPLIED
        print("Valid IDN/uppercase pack previewed and applied canonically")

        baseline = await get_config()
        base_config = {
            "kind": "builtin",
            "mode": "allow",
            "model": "en",
            "key": "",
            "base": "",
            "sites": "umb.invalid",
            "domains": "",
            "trigger": "manual",
            "context": "draft",
        }
        for bad in [
            {**base_config, "sites": "*.example.org"},
            {**base_config, "sites": 'b"d.example.org'},
            {**base_config, "sites": "exa%6Dple.org"},
            {**base_config, "domains": "*.example.org Use fictional."},
            {**base_config, "domains": 'b"d.example.org Use fictional.'},
            {**base_config, "domains": "exa%6Dple.org Use fictional."},
        ]:
            result = await save_config(bad)
            assert result == {"error": True}, (bad, result)
            after = await get_config()
            assert after["config"] == baseline["config"], "invalid config was saved"
        print("Model port rejected invalid sites/domains without saving")

        await options.select_option("#ai-kind", "builtin")
        await options.select_option("#ai-mode", "allow")
        await options.fill("#ai-model", "en")
        await options.fill("#ai-sites", "*.example.org")
        await options.fill("#ai-domains", 'b"d.example.org Use fictional.')
        await options.click("#ai-save")
        await wait_text("#ai-status", VALIDATION_ERROR)
        after_ui = await get_config()
        assert after_ui["config"] == baseline["config"], "invalid UI save changed config"

        await options.fill("#ai-sites", "umb.invalid")
        await options.fill("#ai-domains", "Example.COM Use concise.\nBücher.example Use examples.")
        await options.click("#ai-save")
        await wait_text("#ai-status", "Сохранено.")
        saved = (await get_config())["config"]
        assert saved["sites"] == "umb.invalid", saved
        assert saved["domains"] == (
            "example.com Use concise.\nxn--bcher-kva.example Use examples."
        ), saved
        print("Options UI rejected wildcard sites/domains and saved valid IDN/uppercase config")
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-packs-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
