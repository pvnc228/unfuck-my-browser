"""P25 P24-01: model preview keyboard focus in isolated Chrome with fictional models."""

import asyncio
import json
import shutil
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

from chrome import remote
from sessions import BASE, launch
from vault import vault

REPO = Path(__file__).resolve().parent.parent


def model_config(kind, mode="allow"):
    builtin = kind == "builtin"
    return {
        "kind": kind,
        "mode": mode,
        "model": "en" if builtin else "fixture",
        "key": "",
        "base": "" if builtin else "http://127.0.0.1:11434",
        "sites": "umb.invalid",
        "trigger": "manual",
        "context": "draft",
        "rules": "",
        "domains": "",
    }


async def run(root, pw):
    package = root / "extension"
    shutil.copytree(REPO / "dist", package)
    manifest_path = package / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    manifest["host_permissions"] = ["http://127.0.0.1/*"]
    manifest["optional_host_permissions"].remove("http://127.0.0.1/*")
    manifest_path.write_text(json.dumps(manifest))
    ctx, cdp, options = await launch(pw, root)
    try:
        print(ctx.browser.version, flush=True)
        base = options.url.removesuffix("options.html")
        _, _, attach, evaluate = remote(cdp, base, [])

        async def save_config(kind, mode="allow"):
            result = await options.evaluate(
                """config => new Promise(resolve => {
                const port = chrome.runtime.connect({name: 'models'});
                port.onMessage.addListener(msg => {
                    port.disconnect();
                    resolve(msg);
                });
                port.postMessage({action: 'save', config});
            })""",
                model_config(kind, mode),
            )
            assert result == {"saved": True}, result

        await save_config("builtin")
        page = await ctx.new_page()
        await page.goto(BASE + "focus")
        await page.evaluate("document.body.innerHTML='<textarea></textarea>'")
        await page.locator("textarea").fill("Fictional draft for focus checks")
        await page.locator("textarea").focus()
        await page.bring_to_front()
        await options.evaluate("chrome.action.openPopup()")
        popup = await attach("popup.html")

        async def wait(expression, timeout=6):
            async with asyncio.timeout(timeout):
                while not await evaluate(popup, expression):
                    await asyncio.sleep(0.05)

        async def press(key, code, vk, text=""):
            for kind in ("keyDown", "keyUp"):
                await popup(
                    "Input.dispatchKeyEvent",
                    type=kind,
                    key=key,
                    code=code,
                    text=text if kind == "keyDown" else "",
                    windowsVirtualKeyCode=vk,
                )

        async def enter():
            await press("Enter", "Enter", 13, "\r")

        async def active():
            return await evaluate(
                popup, "document.activeElement?.id || document.activeElement?.tagName"
            )

        async def install_builtin(availability="available"):
            script = """(() => {
                const availability = __AVAILABILITY__;
                globalThis.fictional = {created: 0, destroyed: 0, prompts: 0};
                Object.defineProperty(globalThis, 'LanguageModel', {configurable: true, value: {
                    availability: async () => availability,
                    create: async () => {
                        globalThis.fictional.created++;
                        return {
                            prompt: async () => {
                                globalThis.fictional.prompts++;
                                return 'Fictional completion.';
                            },
                            destroy: () => { globalThis.fictional.destroyed++; }
                        };
                    }
                }});
                return true;
            })()"""
            await evaluate(popup, script.replace("__AVAILABILITY__", json.dumps(availability)))

        async def preview_ready():
            await wait("!document.querySelector('#ai-send').hidden")
            assert await active() == "ai-send", await active()

        async def cancel_ready():
            await wait(
                "document.querySelector('#ai-send').hidden && "
                "document.querySelector('#ai-cancel').hidden && "
                "!document.querySelector('#ai-preview').disabled"
            )

        await wait(
            "document.querySelector('#site-mode').textContent.includes('Chrome') && "
            "!document.querySelector('#ai-preview').disabled"
        )
        await install_builtin("available")

        # Checking access must not steal focus; success moves it to Send and Cancel returns it.
        checking = await evaluate(
            popup,
            """(() => {
            document.querySelector('#options').focus();
            document.querySelector('#ai-preview').click();
            return {
                active: document.activeElement?.id || document.activeElement?.tagName,
                status: document.querySelector('#model-popup p').textContent,
                cancel: !document.querySelector('#ai-cancel').hidden
            };
        })()""",
        )
        assert checking["active"] == "options", checking
        assert "Проверяем доступ" in checking["status"], checking
        assert checking["cancel"], checking
        await preview_ready()
        assert await evaluate(popup, "globalThis.fictional.created") == 1
        await evaluate(popup, "document.querySelector('#ai-cancel').focus(); true")
        await enter()
        await cancel_ready()
        assert await active() == "ai-preview", await active()
        assert await evaluate(popup, "globalThis.fictional.destroyed") == 1

        # Keyboard Enter preview success -> focus Send; Cancel -> focus the invoking preview button.
        await evaluate(popup, "document.querySelector('#ai-preview').focus(); true")
        await enter()
        await preview_ready()
        await evaluate(popup, "document.querySelector('#ai-cancel').focus(); true")
        await enter()
        await cancel_ready()
        assert await active() == "ai-preview", await active()
        assert await evaluate(popup, "globalThis.fictional.destroyed") == 2

        # Complete is tracked as the opener for its own preview and Cancel.
        await evaluate(popup, "document.querySelector('#ai-complete').focus(); true")
        await enter()
        await preview_ready()
        await evaluate(popup, "document.querySelector('#ai-cancel').focus(); true")
        await enter()
        await cancel_ready()
        assert await active() == "ai-complete", await active()
        assert await evaluate(popup, "globalThis.fictional.destroyed") == 3
        print("Built-in preview success, initial checking, Cancel and complete opener passed")

        # Unavailable built-in model returns focus to the re-enabled invoking control.
        await install_builtin("unavailable")
        await evaluate(popup, "document.querySelector('#ai-preview').focus(); true")
        await enter()
        await wait(
            "!document.querySelector('#ai-preview').disabled && "
            "document.querySelector('#model-popup p').textContent.includes('недоступна')"
        )
        assert await active() == "ai-preview", await active()
        assert await evaluate(popup, "globalThis.fictional.created") == 0
        assert await evaluate(popup, "document.querySelector('#ai-send').hidden")

        # Blocked mode off returns focus to the recovered preview/complete opener, never BODY.
        await save_config("builtin", "off")
        await evaluate(popup, "document.querySelector('#ai-preview').focus(); true")
        await enter()
        await wait(
            "!document.querySelector('#ai-preview').disabled && "
            "document.querySelector('#model-popup p').textContent.includes('недоступен')"
        )
        assert await active() == "ai-preview", await active()
        assert await evaluate(popup, "document.querySelector('#ai-send').hidden")
        await evaluate(popup, "document.querySelector('#ai-complete').focus(); true")
        await enter()
        await wait(
            "!document.querySelector('#ai-complete').disabled && "
            "document.querySelector('#model-popup p').textContent.includes('недоступен')"
        )
        assert await active() == "ai-complete", await active()
        assert await active() != "BODY"

        # Non-built-in loopback preview follows the same focus contract without a model call.
        await save_config("ollama", "allow")
        await evaluate(popup, "document.querySelector('#ai-preview').focus(); true")
        await enter()
        await preview_ready()
        assert "127.0.0.1:11434" in await evaluate(
            popup, "document.querySelector('#model-popup p').textContent"
        )
        await evaluate(popup, "document.querySelector('#ai-cancel').focus(); true")
        await enter()
        await cancel_ready()
        assert await active() == "ai-preview", await active()
        await evaluate(popup, "document.querySelector('#ai-complete').focus(); true")
        await enter()
        await preview_ready()
        await evaluate(popup, "document.querySelector('#ai-cancel').focus(); true")
        await enter()
        await cancel_ready()
        assert await active() == "ai-complete", await active()
        print("Unavailable, blocked and loopback preview focus passed")

        # Vault lock resets the popup and destroys its session without forcing focus.
        await save_config("builtin", "allow")
        await install_builtin("available")
        await evaluate(popup, "document.querySelector('#ai-preview').focus(); true")
        await enter()
        await preview_ready()
        assert await evaluate(popup, "globalThis.fictional.created") == 1
        await evaluate(popup, "document.querySelector('#options').focus(); true")
        assert await active() == "options"
        await vault(options, "lock")
        await wait(
            "document.querySelector('#site-mode').textContent.includes('Модель недоступна') && "
            "document.querySelector('#ai-send').hidden && "
            "document.querySelector('#ai-cancel').hidden && "
            "!document.querySelector('#ai-preview').disabled"
        )
        assert await evaluate(popup, "globalThis.fictional.destroyed") == 1
        assert await active() == "options", await active()
        print("Vault lock reset destroyed the session without stealing focus")
    finally:
        await ctx.close()


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-focus-") as directory:
        async with async_playwright() as pw:
            await run(Path(directory), pw)


if __name__ == "__main__":
    asyncio.run(main())
