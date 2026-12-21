import test from "node:test";
import assert from "node:assert/strict";
import { presets, siteRules } from "../dist/presets.js";

test("exact site overrides preserve multiple user rules, disabled and edited presets", () => {
  for (const line of presets.split("\n")) {
    const host = line.split(" ")[0];
    assert.equal(siteRules(host), line);
    assert.equal(siteRules("sub." + host), "");
    assert.equal(siteRules(host, "", ""), "");
    assert.equal(siteRules(host, "", host + " edited"), host + " edited");
    const custom = host + " a\n" + host + " b";
    assert.equal(siteRules(host, "other.test unrelated\n" + custom), custom);
  }
});
