import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";

// Playwright attaches to service workers. Use only a browser pipe and an options page.
const profile = await mkdtemp(join(tmpdir(), "umb-idle-"));
const chrome = spawn(join(process.env.ProgramFiles, "Google/Chrome/Application/chrome.exe"), [
  "--headless", "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
  "--host-resolver-rules=MAP * ~NOTFOUND", "--proxy-server=127.0.0.1:1",
  "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", "--user-data-dir=" + profile,
  "about:blank"
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true });
const closed = once(chrome, "close");
let buffer = "";
let sequence = 0;
const pending = new Map();
chrome.stdio[4].setEncoding("utf8").on("data", chunk => {
  const messages = (buffer + chunk).split("\0");
  buffer = messages.pop();
  for (const message of messages) {
    const { id, result, error } = JSON.parse(message);
    if (pending.has(id)) pending.get(id)(result, error);
  }
});
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => reject(Error(method)), 6000);
    pending.set(id, (result, error) => {
      clearTimeout(timeout);
      pending.delete(id);
      if (error) reject(Error(error.message));
      else resolve(result);
    });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}
try {
  const { product } = await send("Browser.getVersion");
  const { id } = await send("Extensions.loadUnpacked", { path: resolve("dist") });
  const base = "chrome-extension://" + id + "/";
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  async function evaluate(expression) {
    const response = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    assert(!response.exceptionDetails);
    return response.result.value;
  }
  async function worker() {
    const { targetInfos } = await send("Target.getTargets");
    const target = targetInfos.find(t => t.url === base + "worker.js");
    if (target) assert.equal(target.attached, false);
    return target?.targetId;
  }
  const count = "chrome.runtime.sendMessage({type:'count',id:crypto.randomUUID(),text:'UMB'})";
  await send("Page.navigate", { url: base + "options.html" }, sessionId);
  const deadline = performance.now() + 6000;
  while (!await evaluate("location.protocol === 'chrome-extension:' && document.readyState === 'complete'")) {
    assert(performance.now() < deadline, "options did not load");
    await sleep(50);
  }
  await evaluate("chrome.storage.local.set({automatic:false})");
  assert.equal((await evaluate(count)).count, 3);
  const original = await worker();
  assert(original);
  const start = performance.now();
  while (await worker()) {
    assert(performance.now() - start < 75000, "worker remained active");
    await sleep(500);
  }
  const idle = performance.now() - start;
  assert.equal((await evaluate(count)).count, 3);
  const replacement = await worker();
  assert(replacement && replacement !== original);
  console.log(product, "unattached worker stopped after", Math.round(idle), "ms and restarted");
} finally {
  await send("Browser.close").catch(() => chrome.kill());
  await closed;
  await rm(profile, { recursive: true, maxRetries: 5 });
}
