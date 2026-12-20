"""Exercise the unpacked extension using disposable profiles and fictional credentials."""

import asyncio
import json
import shutil
import subprocess
import tempfile
import winreg
from pathlib import Path

from playwright.async_api import async_playwright

from sessions import BASE, crash, create, launch, request, wait_for

PASSWORD = "fictional vault password"
NEW = "fictional replacement password"
BACKUP = "fictional backup password"


async def vault(page, action, **args):
    async with asyncio.timeout(15):
        return await page.evaluate(
            """msg => new Promise(resolve => {
            const port = chrome.runtime.connect({name:'vault'});
            port.onMessage.addListener(r => {port.disconnect();resolve(r)});
            port.postMessage(msg);
        })""",
            dict(action=action, **args),
        )


async def inspect(page, operation="read"):
    return await page.evaluate(
        """async operation => {
        const db = await new Promise(resolve => {
            const r = indexedDB.open('umb-vault');
            r.onsuccess = () => resolve(r.result);
        });
        const tx = db.transaction('sessions','readwrite');
        const store = tx.objectStore('sessions');
        const r = store.get('history');
        let result;
        r.onsuccess = () => {
            const record = r.result;
            result = JSON.stringify(record) ?? '';
            if (operation === 'tamper') {
                window.original = record;
                const changed = structuredClone(record);
                changed.vault.keys.publicKey = changed.vault.keys.publicKey.slice(1);
                store.put(changed,'history');
            }
            if (operation === 'restore') store.put(window.original,'history');
        };
        await new Promise(resolve => tx.oncomplete = resolve);
        db.close();
        return result;
    }""",
        operation,
    )


async def stop_worker(ctx, page):
    sw = await ctx.new_cdp_session(page)
    running = asyncio.Event()
    stopped = asyncio.Event()
    version = None

    def update(event):
        nonlocal version
        for v in event["versions"]:
            if v["versionId"] == version and v["runningStatus"] == "stopped":
                stopped.set()
            if (
                v["scriptURL"].endswith("/worker.js")
                and v["runningStatus"] == "running"
            ):
                version = v["versionId"]
                running.set()

    sw.on("ServiceWorker.workerVersionUpdated", update)
    await sw.send("ServiceWorker.enable")
    await asyncio.wait_for(running.wait(), 5)
    await sw.send("ServiceWorker.stopWorker", {"versionId": version})
    await asyncio.wait_for(stopped.wait(), 5)
    await sw.detach()


async def wait_capture(page, previous):
    async with asyncio.timeout(6):
        while True:
            data = await inspect(page)
            if data and json.loads(data)["vault"]["history"]["recent"][0:1] != previous:
                return json.loads(data)["vault"]["history"]["recent"][0:1]
            await asyncio.sleep(0.1)


def instrument_idle(package):
    worker = package / "worker.js"
    worker.write_text(
        """
        const listen = chrome.idle.onStateChanged.addListener.bind(chrome.idle.onStateChanged);
        chrome.idle.onStateChanged.addListener = fn => {
            globalThis.testIdle = fn;
            listen(fn);
        };
    """
        + worker.read_text()
    )


async def password_run(root, pw):
    shutil.copytree("dist", root / "extension")
    instrument_idle(root / "extension")
    ctx, cdp, page = await launch(pw, root, unlock=False)
    await create(page, "a")
    await asyncio.sleep(0.6)
    assert not await inspect(page)
    await page.locator("#vault-password").fill(PASSWORD)
    recovery = await page.locator("#vault-key").inner_text()
    await page.locator("#vault-setup").click()
    assert not await inspect(page)
    await page.locator("#vault-saved").check()
    await page.locator("#vault-setup").click()
    await page.locator("#session-preview").wait_for(timeout=15000)
    assert len(recovery) == 44
    plan = await wait_for(page, lambda p: p.get("selected"))
    assert plan["selected"]["windows"] == ["-" + BASE + "a"]
    words = (await vault(page, "dictionary", op="add", word="Qorvani"))["data"]
    raw = await inspect(page)
    assert "Qorvani" not in raw
    assert all(value not in raw for value in (PASSWORD, recovery, "umb.invalid"))
    await stop_worker(ctx, page)
    assert (await request(page))["selected"] == plan["selected"]
    popup = await ctx.new_page()
    await popup.goto(page.url.replace("options.html", "popup.html"))
    await popup.locator("#vault-lock").click()
    await page.locator("#vault-unlock").wait_for()
    assert recovery not in await page.locator("#vault").inner_text()
    assert (await request(page))["error"]
    assert (await vault(page, "unlock", password=NEW))["error"]
    assert (await vault(page, "recover", recovery="A" * 43 + "=", password=NEW))[
        "error"
    ]
    await popup.close()
    fixture = next(t for t in ctx.pages if t.url == BASE + "a")
    await fixture.bring_to_front()
    await fixture.evaluate("document.body.innerHTML='<textarea></textarea>'")
    await fixture.locator("textarea").focus()
    await fixture.keyboard.type("ghbdtn ")
    await fixture.wait_for_selector("html > div", timeout=6000)
    await fixture.keyboard.press("Tab")
    assert await fixture.locator("textarea").input_value() == "привет "
    assert (await request(page))["error"]
    await crash(ctx, cdp)
    ctx, cdp, page = await launch(pw, root, unlock=False)
    assert (await request(page))["error"]
    previous = json.loads(await inspect(page))["vault"]["history"]["recent"][:1]
    worker = ctx.service_workers[0]
    await worker.evaluate("""() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function(...args) {
            IDBObjectStore.prototype.put = put;
            const result = put.apply(this, args);
            globalThis.interrupted = true;
            globalThis.testIdle("locked");
            return result;
        };
    }""")
    for letter in "bcdefg":
        await create(page, letter)
        previous = await wait_capture(page, previous)
    assert await worker.evaluate("globalThis.interrupted")
    assert "umb.invalid" not in await inspect(page)
    await crash(ctx, cdp)
    ctx, cdp, page = await launch(pw, root, unlock=False)
    assert (await request(page))["error"]
    assert (await vault(page, "recover", recovery=recovery, password=NEW))["done"]
    p = await request(page)
    assert p["selected"] == plan["selected"] and len(p["choices"]) == 6
    assert BASE + "g" in str(p["choices"])
    print(
        "Worker restart, manual lock, two crashes, locked retention and recovery key",
        flush=True,
    )
    await vault(page, "lock")
    assert (await vault(page, "unlock", password=PASSWORD))["error"]
    assert (await vault(page, "unlock", password=NEW))["done"]
    assert (await vault(page, "export", backup=NEW))["error"]
    await page.locator("#vault-backup").fill(BACKUP)
    async with page.expect_download() as download:
        await page.locator("#vault-export").click()
    file = (await (await download.value).path()).read_text()
    assert "umb.invalid" not in file and NEW not in file and "Qorvani" not in file
    await vault(page, "lock")
    await inspect(page, "tamper")
    tampered = await inspect(page)
    await create(page, "z")
    await asyncio.sleep(0.7)
    assert await inspect(page) == tampered
    assert (await vault(page, "unlock", password=NEW))["error"]
    await inspect(page, "restore")
    assert (await vault(page, "unlock", password=NEW))["done"]
    await vault(page, "idle", idle=30)
    worker = ctx.service_workers[0]
    await worker.evaluate("chrome.idle.queryState = async () => 'idle'")
    assert (await request(page))["error"]
    await worker.evaluate("chrome.idle.queryState = async () => 'active'")
    assert not (await vault(page, "status"))["unlocked"]
    await worker.evaluate("""() => {
        const derive = crypto.subtle.deriveBits.bind(crypto.subtle);
        crypto.subtle.deriveBits = async (...args) => {
            globalThis.waiting = true;
            await new Promise(resolve => globalThis.resume = resolve);
            return derive(...args);
        };
    }""")
    pending = asyncio.create_task(vault(page, "unlock", password=NEW))
    async with asyncio.timeout(4):
        while not await worker.evaluate("globalThis.waiting"):
            await asyncio.sleep(0.05)
    await worker.evaluate("globalThis.testIdle('idle')")
    await worker.evaluate("globalThis.resume()")
    assert (await pending)["error"] and not (await vault(page, "status"))["unlocked"]
    await worker.evaluate("""() => {
        const set = chrome.storage.session.set.bind(chrome.storage.session);
        chrome.storage.session.set = async values => {
            if (values.vaultRoot) {
                globalThis.held = true;
                await new Promise(resolve => globalThis.release = resolve);
            }
            return set(values);
        };
        delete crypto.subtle.deriveBits;
    }""")
    pending = asyncio.create_task(vault(page, "unlock", password=NEW))
    async with asyncio.timeout(5):
        while not await worker.evaluate("globalThis.held"):
            await asyncio.sleep(0.05)
    locking = asyncio.create_task(vault(page, "lock"))
    await asyncio.sleep(0.2)
    await worker.evaluate("globalThis.release()")
    assert (await pending)["error"] and (await locking)["done"]
    assert not (await vault(page, "status"))["unlocked"]
    await ctx.close()
    print(
        "Substitution rejected, simulated idle and pending unlock cancellation",
        flush=True,
    )
    legacy = root / "legacy"
    shutil.copytree("dist", legacy / "extension")
    ctx, _, page = await launch(pw, legacy, unlock=False)
    old_file = await page.evaluate(
        """async password => {
        const c = await import("./crypto.js");
        return JSON.stringify(await c.wrap(password, "backup/v1", {recent:[]}));
    }""",
        BACKUP,
    )
    assert (
        await vault(
            page,
            "import",
            mode="password",
            password=PASSWORD,
            recovery=await page.locator("#vault-key").inner_text(),
            backup=BACKUP,
            file=old_file,
        )
    )["done"]
    assert (await vault(page, "dictionary", op="list"))["data"] == dict(
        mode="off", entries=[]
    )
    await ctx.close()
    clean = root / "clean"
    shutil.copytree("dist", clean / "extension")
    ctx, _, page = await launch(pw, clean, unlock=False)
    args = dict(
        mode="password",
        password=PASSWORD,
        backup=BACKUP,
        file=file,
        recovery=await page.locator("#vault-key").inner_text(),
    )
    for change in (dict(backup=NEW), dict(file=file[:-8] + 'AAAAAA"}}')):
        assert (await vault(page, "import", **(args | change)))["error"]
        assert not await inspect(page)
    await page.locator("#vault-password").fill(PASSWORD)
    await page.locator("#vault-backup").fill(BACKUP)
    await page.locator("#vault-file").set_input_files(
        dict(name="test.umb", mimeType="application/octet-stream", buffer=file.encode())
    )
    await page.locator("#vault-saved").check()
    await page.locator("#vault-import").click()
    await page.locator("#session-preview").wait_for(timeout=15000)
    assert (await request(page))["selected"] == plan["selected"]
    assert (await vault(page, "dictionary", op="list"))["data"] == words
    assert (await vault(page, "import", **args))["error"]
    await ctx.close()
    print(
        "Encrypted download, clean import, wrong password, corruption and overwrite denial",
        flush=True,
    )


async def windows_run(root, pw):
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        for view in (winreg.KEY_WOW64_32KEY, winreg.KEY_WOW64_64KEY):
            try:
                with winreg.OpenKey(
                    hive,
                    r"Software\Google\Chrome\NativeMessagingHosts\org.umb.vault",
                    0,
                    winreg.KEY_READ | view,
                ):
                    raise RuntimeError(
                        "Existing native registration. Refusing to replace it."
                    )
            except FileNotFoundError:
                pass
    package = root / "extension"
    shutil.copytree("dist", package)
    instrument_idle(package)
    # Pregrant in the disposable profile. Headless Chrome has no permission dialog.
    manifest = package / "manifest.json"
    data = json.loads(manifest.read_text())
    data["permissions"] += data.pop("optional_permissions")
    manifest.write_text(json.dumps(data))
    ctx, _, page = await launch(pw, root, unlock=False)
    extension_id = await page.evaluate("chrome.runtime.id")
    assert await page.evaluate(
        "chrome.permissions.contains({permissions:['nativeMessaging']})"
    )
    script = [
        "pwsh",
        "-NoProfile",
        "-File",
        "scripts/native.ps1",
        "-ExtensionId",
        extension_id,
        "-Directory",
        str(root / "host"),
    ]
    await page.locator("#vault-mode").select_option("windows")
    await page.locator("#vault-saved").check()
    await page.locator("#vault-setup").click()
    await page.locator("#vault > p").filter(has_text="Native").wait_for()
    assert not await inspect(page)
    subprocess.run(script, check=True)
    try:
        host = root / "host" / "umb-native.exe"
        # Exercise replacement in the same registered directory before Chrome connects.
        original = host.read_bytes()
        host.write_bytes(b"old test host")
        subprocess.run(script, check=True)
        assert host.read_bytes() == original
        foreign = "a" * 32 if extension_id != "a" * 32 else "b" * 32
        payload = json.dumps(dict(action="protect", data="A" * 43 + "=")).encode()
        for caller, frame in [
            (foreign, len(payload).to_bytes(4, "little") + payload),
            (extension_id, (65537).to_bytes(4, "little")),
            (extension_id, (42).to_bytes(4, "little") + b"{}"),
        ]:
            result = subprocess.run(
                [host, f"chrome-extension://{caller}/"],
                input=frame,
                capture_output=True,
                timeout=5,
            )
            assert result.returncode != 0 and not result.stdout and not result.stderr
        wrong = [foreign if arg == extension_id else arg for arg in script]
        for args in (wrong, wrong + ["-Uninstall"]):
            assert subprocess.run(args, capture_output=True).returncode != 0
        await page.locator("#vault-setup").click()
        await page.locator("#session-preview").wait_for(timeout=15000)
        assert (await vault(page, "status"))["mode"] == "windows"
        words = (await vault(page, "dictionary", op="add", word="Qorvani"))["data"]
        await create(page, "w")
        plan = await wait_for(page, lambda p: p.get("selected"))
        worker = ctx.service_workers[0]
        await worker.evaluate("globalThis.testIdle('idle')")
        assert (await vault(page, "status"))["unlocked"]
        await worker.evaluate("globalThis.testIdle('locked')")
        assert not (await vault(page, "status"))["unlocked"]
        await stop_worker(ctx, page)
        assert (await request(page))["error"]
        assert (await vault(page, "unlock"))["done"]
        assert (await request(page))["selected"] == plan["selected"]
        await ctx.close()
        ctx, cdp, page = await launch(pw, root, unlock=False)
        assert (await vault(page, "status"))["unlocked"]
        assert (await request(page))["selected"] == plan["selected"]
        assert (await vault(page, "dictionary", op="list"))["data"] == words
        await crash(ctx, cdp)
        ctx, _, page = await launch(pw, root, unlock=False)
        assert (await request(page))["selected"] == plan["selected"]
        await vault(page, "lock")
        await create(page, "x")
        await asyncio.sleep(0.7)
        assert (await request(page))["error"]
        assert (await vault(page, "unlock"))["done"]
        assert BASE + "x" in str((await request(page))["choices"])
        await ctx.close()
    finally:
        subprocess.run(script + ["-Uninstall"], check=True)
        assert not (root / "host" / "umb-native.exe").exists()
        assert not (root / "host" / "org.umb.vault.json").exists()
    print(
        "Chrome to current-user DPAPI, missing host, manual lock, worker restart and crash",
        flush=True,
    )


async def main():
    with tempfile.TemporaryDirectory(prefix="umb-vault-") as directory:
        async with async_playwright() as pw:
            await password_run(Path(directory), pw)
            await windows_run(Path(directory) / "windows", pw)


if __name__ == "__main__":
    asyncio.run(main())
