import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("fake Evolution returns distinct channel-unique IDs across campaign sends", async () => {
  const port = 18080 + Math.floor(Math.random() * 1000);
  const origin = "http://salmo23-ci.invalid";
  const key = "synthetic-ci-only";
  const marker = "campaign-target-marker";
  const child = spawn(process.execPath, [fileURLToPath(new URL("./evolution-stub.mjs", import.meta.url))], {
    env: { ...process.env, STUB_PORT: String(port), STUB_ORIGIN: origin, STUB_KEY: key,
      STUB_ASYNC_MARKER: marker },
    stdio: "ignore",
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      try { await fetch(`${base}/__campaign_seen`); ready = true; break; }
      catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
    }
    assert.ok(ready, "fake provider did not start");
    const send = async (text) => {
      const response = await fetch(`${base}/message/sendText/ci`, {
        method: "POST", headers: { origin, apikey: key, "content-type": "application/json" },
        body: JSON.stringify({ number: "5511999990000", text }),
      });
      assert.equal(response.status, 201);
      return (await response.json()).key.id;
    };
    const campaignA = await send("synthetic campaign A");
    const campaignTarget = await send(marker);
    assert.notEqual(campaignA, campaignTarget);
    assert.match(campaignA, /^STUB-\d+$/);
    assert.match(campaignTarget, /^STUB-\d+$/);
    assert.deepEqual(await (await fetch(`${base}/__campaign_seen`)).json(), { asyncMarkerRequests: 1 });
  } finally {
    child.kill("SIGTERM");
    await once(child, "exit").catch(() => {});
  }
});
