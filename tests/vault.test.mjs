import test from "node:test";
import assert from "node:assert/strict";
import * as c from "../dist/crypto.js";
import { safeUrl } from "../dist/vault.js";

test("locked writes require only the public key and reject substitutions", async () => {
  const root = c.encode(c.random());
  const keys = await c.generate(root);
  const a = await c.encrypt(keys.publicKey, ["fictional"]);
  const b = await c.encrypt(keys.publicKey, ["fictional"]);
  assert.notDeepEqual(a, b);
  const key = await c.unlock(root, keys);
  assert.deepEqual(await c.decrypt(key, a), ["fictional"]);
  await assert.rejects(c.decrypt(key, { ...a, box: b.box }));
  await assert.rejects(c.unlock(root, { ...keys, publicKey: keys.publicKey + "x" }));
  await assert.rejects(c.unlock(c.encode(c.random()), keys));
  const anchor = await c.anchor();
  assert.equal(anchor.extractable, false);
  const tag = await c.sign(anchor, { keys, snapshots: [a, b] });
  await assert.rejects(c.verify(anchor, { keys, snapshots: [b, a] }, tag));
  await assert.rejects(c.verify(anchor, { keys, snapshots: [a, a] }, tag));
});

test("password derivation uses fresh salts and separates backup and root", async () => {
  const password = "fictional пароль";
  const a = await c.wrap(password, "backup/v1", 42);
  const b = await c.wrap(password, "backup/v1", 42);
  assert.notEqual(a.salt, b.salt);
  assert.equal(await c.unwrap(password, "backup/v1", a), 42);
  await assert.rejects(c.unwrap(password, "root/v1", a));
  await assert.rejects(c.unwrap(password + "x", "backup/v1", a));
  await assert.rejects(c.wrap("short", "backup/v1", 42));
});

test("only canonical HTTP(S) addresses without credentials can be restored", () => {
  for (const url of ["chrome://settings/", "file:///test", "javascript:void(0)",
    "https://a:b@example.test/", "https://example.test/\n"]) assert.equal(safeUrl(url), false);
  assert.equal(safeUrl("https://example.test/?q=1#fragment"), true);
});
