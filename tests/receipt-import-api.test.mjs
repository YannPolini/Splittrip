import { createFixtureTrip, fixtureFetch as fetch } from "./fixture-trip.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server.address().port;
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null) return;
  child.kill();
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
}

test("OpenAI-backed shopping icons and editable receipt imports", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "splittrip-import-api-"));
  const capturedRequests = [];
  const decisions = [];
  const heldDecisions = new Map();
  const extraction = {
    merchant: "Photo Market",
    date: "2026-08-10",
    payer: null,
    payerInitial: null,
    receiptTotalCents: 499,
    currency: "EUR",
    address: null,
    receiptNumber: "42",
    paymentMethod: "Card",
    taxCents: null,
    tipCents: null,
    serviceChargeCents: null,
    discountCents: null,
    otherAdjustments: [],
    items: [{ emoji: "🍞", originalName: "PAN", englishName: "Bread", quantity: 1, unitPriceCents: 499, lineTotalCents: 499 }],
    notes: null,
    uncertainFields: ["payer"],
  };
  const openai = createServer((request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      if (request.url === "/v1/decisions") {
        const payload = JSON.parse(body);
        decisions.push({ body: payload, authorization: request.headers.authorization });
        if (payload.input.startsWith("Hold ")) {
          heldDecisions.set(payload.input, () => {
            response.writeHead(200, { "content-type": "application/json" });
            response.end(JSON.stringify({ answers: [{ name: "category", type: "choice", choice: "Dairy" }] }));
          });
          return;
        }
        const choice = payload.input === "Hafermilch" ? "Dairy" : payload.input.includes("Bread") ? "food" : "Missing category";
        response.writeHead(payload.input === "Unavailable" ? 503 : 200, { "content-type": "application/json" });
        const answers = [{ name: "category", type: "choice", choice }];
        if (payload.questions.some(q => q.name === "emoji")) {
          answers.push({ name: "emoji", type: "choice", choice: payload.input.includes("Bread") ? "🍞" : "unsupported" });
        }
        if (payload.questions.some(q => q.name === "trip_emoji")) {
          answers.push({ name: "trip_emoji", type: "choice", choice: "⛷️" });
        }
        response.end(JSON.stringify({ answers }));
        return;
      }
      capturedRequests.push({ authorization: request.headers.authorization, body: JSON.parse(body) });
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({
        output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(extraction) }] }],
      }));
    });
  });
  const openaiPort = await listen(openai);
  const appProbe = createServer();
  const appPort = await listen(appProbe);
  await new Promise((resolve) => appProbe.close(resolve));
  const databasePath = join(directory, "splittrip.sqlite");
  let app;

  try {
    app = spawn(process.execPath, ["dist/standalone/server.js"], {
      cwd: new URL("..", import.meta.url),
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: String(appPort),
        NODE_ENV: "production",
        SPLITTRIP_INITIAL_PASSWORD: "starter-password-4826",
        SPLITTRIP_SESSION_SECRET: "test-session-secret-that-is-longer-than-32-characters",
        SPLITTRIP_DB_PATH: databasePath,
        OPENAI_API_KEY: "server-secret-test-key",
        OPENAI_RECEIPT_MODEL: "",
        OPENAI_DECISIONS_URL: `http://127.0.0.1:${openaiPort}/v1/decisions`,
        OPENAI_RESPONSES_URL: `http://127.0.0.1:${openaiPort}/v1/responses`,
        SPLITTRIP_DAILY_SCAN_LIMIT: "2",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const origin = `http://127.0.0.1:${appPort}`;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      try {
        if ((await fetch(`${origin}/api/health`)).ok) break;
      } catch {
        // The app is still starting.
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    createFixtureTrip(databasePath, "starter-password-4826");
    const receiptForm = () => {
      const form = new FormData();
      form.append("image", new File([
        Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ], "receipt.png", { type: "image/png" }));
      return form;
    };
    const login = await fetch(`${origin}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "Yara", password: "starter-password-4826" }),
    });
    assert.equal(login.status, 200);
    const firstCookie = login.headers.get("set-cookie")?.split(";", 1)[0];
    assert.ok(firstCookie);
    const changed = await fetch(`${origin}/api/auth/change-password`, {
      method: "POST",
      headers: { Cookie: firstCookie, "content-type": "application/json" },
      body: JSON.stringify({
        currentPassword: "starter-password-4826",
        newPassword: "personal-password-4826",
      }),
    });
    assert.equal(changed.status, 200);
    const cookie = changed.headers.get("set-cookie")?.split(";", 1)[0];
    assert.ok(cookie);

    await t.test("assigns and persists shopping icons, honors manual choices, and tolerates provider errors", async () => {
      const shopUrl = `${origin}/api/shopping-list`;
      const headers = { Cookie: cookie, "content-type": "application/json" };
      async function add(text, emoji) {
        const result = await fetch(shopUrl, { method: "POST", headers, body: JSON.stringify({ text, emoji }) });
        assert.equal(result.status, 201);
        return (await result.json()).item;
      }
      assert.equal((await add("Hafermilch", "🧀")).emoji, "🧀");
      const invalid = await fetch(shopUrl, { method: "POST", headers, body: JSON.stringify({ text: " " }) });
      assert.equal(invalid.status, 400);
      assert.equal(decisions.length, 0);

      const milk = await add(" Hafermilch ");
      assert.equal(milk.emoji, "🥛");
      assert.equal(decisions[0].authorization, "Bearer server-secret-test-key");
      const { model, input, questions } = decisions[0].body;
      assert.equal(model, "gpt-6-luna");
      assert.equal(input, "Hafermilch");
      assert.equal(questions.length, 1);
      assert.equal(questions[0].type, "choice");
      assert.ok(questions[0].choices.some(option => option.value === "Dairy"));
      const list = await (await fetch(shopUrl, { headers })).json();
      assert.equal(list.items.find(item => item.id === milk.id).emoji, "🥛");
      assert.equal((await add("Unknown choice")).emoji, "🛒");
      assert.equal((await add("Unavailable")).emoji, "🛒");
      assert.equal(decisions.length, 3);
    });

    await t.test("deferred icons never delay creation or replace a later manual choice", async () => {
      const url = origin + "/api/shopping-list";
      const headers = { Cookie: cookie, "content-type": "application/json" };
      async function change(method, body, query = "") {
        const response = await fetch(url + query, { method, headers, body: JSON.stringify(body) });
        assert.ok(response.ok);
        return (await response.json()).item;
      }
      const list = async () => (await (await fetch(url, { headers })).json()).items;
      const add = text => change("POST", { text }, "?deferEmoji=1");
      const [milk, cleared, manual, removed] = await Promise.all(["Hold milk", "Hold cleared", "Hold manual", "Hold removed"].map(add));
      assert.ok([milk, cleared, manual, removed].every(item => item.emoji === null && item.emojiPending));
      await change("PATCH", { id: cleared.id, emoji: null });
      await change("PATCH", { id: manual.id, emoji: "🍞" });
      await change("DELETE", { id: removed.id, permanent: true });
      // Complete the item during the lookup. Only its icon should change afterwards.
      await change("DELETE", { id: milk.id });
      for (let i = 0; i < 50 && heldDecisions.size < 4; i++) await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(heldDecisions.size, 4);
      for (const release of heldDecisions.values()) release();
      let items = await list();
      for (let i = 0; i < 50 && items.find(item => item.id === milk.id)?.emojiPending; i++) {
        await new Promise(resolve => setTimeout(resolve, 10));
        items = await list();
      }
      assert.equal(items.find(item => item.id === milk.id).emoji, "🥛");
      assert.ok(items.find(item => item.id === milk.id).completedAt);
      assert.equal(items.find(item => item.id === manual.id).emoji, "🍞");
      assert.equal(items.find(item => item.id === cleared.id).emoji, null);
      assert.ok(!items.some(item => item.id === removed.id));
    });

    await t.test("food preferences apply to new manual items and can be overridden", async () => {
      const headers = { Cookie: cookie, "content-type": "application/json" };
      async function choose(body) {
        const response = await fetch(origin + "/api/receipts/category", { method: "POST", headers, body: JSON.stringify(body) });
        assert.equal(response.status, 200);
        return response.json();
      }
      const baseline = await choose({ name: "Bread" });
      assert.equal(baseline.category, "food");
      const callsBefore = decisions.length;
      const suggested = await choose({ name: "Bread", suggestEmoji: true });
      assert.equal(suggested.emoji, "🍞");
      assert.equal(suggested.category, "food");
      assert.equal(decisions.length, callsBefore + 1);
      assert.equal((await choose({ name: "Unknown", suggestEmoji: true })).emoji, null);
      assert.ok(baseline.included.includes("Yara"));
      const pref = await fetch(origin + "/api/account/profile", { method: "PATCH", headers, body: JSON.stringify({ excludedCategories: ["food", "meat"] }) });
      assert.equal(pref.status, 200);
      const viewer = await (await fetch(origin + "/api/account/profile", { headers })).json();
      assert.deepEqual(viewer.excludedCategories, ["food", "meat"]);
      assert.deepEqual((await choose({ name: "Bread" })).included, baseline.included.filter(p => p !== "Yara"));
      assert.deepEqual((await choose({ name: "Tuna", category: "seafood" })).included, baseline.included);
      assert.deepEqual(await choose({ name: "Unavailable" }), { category: null, included: baseline.included });
      const invalid = await fetch(origin + "/api/account/profile", { method: "PATCH", headers, body: JSON.stringify({ excludedCategories: ["unknown"] }) });
      assert.equal(invalid.status, 400);
    });

    await t.test("trip emojis are suggested once unless the creator picks or clears one", async () => {
      const url = origin + "/api/trips";
      const headers = { Cookie: cookie, "content-type": "application/json" };
      async function create(name, emoji) {
        const response = await fetch(url, { method: "POST", headers, body: JSON.stringify({ name, emoji }) });
        assert.equal(response.status, 201);
        return (await response.json()).trip;
      }
      const before = decisions.length;
      assert.equal((await create("Island trip", "🌴")).emoji, "🌴");
      assert.equal((await create("Quiet weekend", null)).emoji, undefined);
      assert.equal(decisions.length, before);
      const automatic = await create("Ski weekend");
      assert.equal(automatic.emoji, "⛷️");
      assert.equal(decisions.length, before + 1);
      assert.equal(decisions.at(-1).body.input, "Ski weekend");
      const clear = await fetch(url, { method: "PATCH", headers, body: JSON.stringify({ tripId: automatic.id, emoji: null }) });
      assert.equal(clear.status, 200);
      const library = await (await fetch(url, { headers })).json();
      assert.equal(library.trips.find(t => t.id === automatic.id).emoji, undefined);
      assert.equal(decisions.length, before + 1);
      assert.equal((await create("Unavailable")).emoji, undefined);
    });

    const initialUsageResponse = await fetch(`${origin}/api/receipts/import`, {
      headers: { Cookie: cookie },
    });
    const initialUsage = await initialUsageResponse.json();
    assert.equal(initialUsageResponse.status, 200);
    assert.equal(initialUsage.used, 0);
    assert.equal(initialUsage.limit, 2);
    assert.equal(initialUsage.remaining, 2);

    const response = await fetch(`${origin}/api/receipts/import`, {
      method: "POST",
      headers: { Cookie: cookie },
      body: receiptForm(),
    });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.receipt.merchant, "Photo Market");
    assert.equal(result.receipt.needsReview, false);
    assert.equal(result.receipt.payer, null);
    assert.equal(result.receipt.items[0].english, "Bread");
    assert.equal(result.receipt.items[0].category, "food");
    assert.ok(!result.receipt.items[0].included.includes("Yara"));
    assert.equal(result.receipt.items[0].emoji, "🍞");
    assert.equal(result.receipt.image.fileName, "receipt.png");
    assert.equal(result.receipt.image.mimeType, "image/png");
    assert.equal(result.receipt.image.size, 8);
    assert.equal(result.scanUsage.used, 1);
    assert.equal(result.scanUsage.remaining, 1);
    assert.equal(capturedRequests[0].authorization, "Bearer server-secret-test-key");
    assert.equal(capturedRequests[0].body.model, "gpt-6-luna");
    assert.equal(capturedRequests[0].body.store, false);

    // A generic scanner icon falls back to the same decision as manual entry.
    extraction.items[0].emoji = "🧾";
    const savedForm = receiptForm();
    savedForm.append("save", "1");
    const secondResponse = await fetch(`${origin}/api/receipts/import`, {
      method: "POST",
      headers: { Cookie: cookie },
      body: savedForm,
    });
    const secondResult = await secondResponse.json();
    assert.equal(secondResponse.status, 200);
    assert.equal(secondResult.scanUsage.used, 2);
    assert.equal(secondResult.scanUsage.remaining, 0);

    const limitedResponse = await fetch(`${origin}/api/receipts/import`, {
      method: "POST",
      headers: { Cookie: cookie },
      body: receiptForm(),
    });
    const limitedResult = await limitedResponse.json();
    assert.equal(limitedResponse.status, 429);
    assert.match(limitedResult.error, /daily AI receipt scan limit of 2/i);
    assert.equal(limitedResult.scanUsage.used, 2);
    assert.equal(capturedRequests.length, 2);

    const snapshot = await (await fetch(`${origin}/api/receipts`, {
      headers: { Cookie: cookie },
    })).json();
    assert.deepEqual(snapshot.receipts, [secondResult.receipt]);
    assert.equal(snapshot.receipts[0].items[0].emoji, "🍞");

    const manualReceipt = structuredClone(snapshot.receipts[0]);
    const manualItem = manualReceipt.items[0];
    manualItem.included.push("Yara");
    delete manualItem.useCategoryDefaults;
    const manual = await fetch(origin + "/api/receipts", {
      method: "PUT", headers: { Cookie: cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: snapshot.revision, receipts: [manualReceipt] }),
    });
    assert.equal(manual.status, 200);
    const changedSnapshot = await manual.json();
    assert.ok(changedSnapshot.receipts[0].items[0].included.includes("Yara"));
    assert.equal(changedSnapshot.receipts[0].items[0].useCategoryDefaults, undefined);

    const storedImage = await fetch(
      `${origin}/api/receipts/${encodeURIComponent(result.receipt.id)}/image`,
      { headers: { Cookie: cookie } },
    );
    assert.equal(storedImage.status, 200);
    assert.equal(storedImage.headers.get("content-type"), "image/png");
    assert.deepEqual(
      new Uint8Array(await storedImage.arrayBuffer()),
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );

    const inspection = new DatabaseSync(databasePath);
    inspection.prepare("UPDATE receipt_images SET updated_at = ? WHERE receipt_id = ?")
      .run("2000-01-01T00:00:00.000Z", result.receipt.id);
    inspection.close();

    const cleanupResponse = await fetch(`${origin}/api/receipts`, {
      method: "PUT",
      headers: { Cookie: cookie, "content-type": "application/json" },
      body: JSON.stringify({ expectedRevision: changedSnapshot.revision, receipts: changedSnapshot.receipts }),
    });
    assert.equal(cleanupResponse.status, 200);
    const abandonedImage = await fetch(
      `${origin}/api/receipts/${encodeURIComponent(result.receipt.id)}/image`,
      { headers: { Cookie: cookie } },
    );
    assert.equal(abandonedImage.status, 404);
    const recentPendingImage = await fetch(
      `${origin}/api/receipts/${encodeURIComponent(secondResult.receipt.id)}/image`,
      { headers: { Cookie: cookie } },
    );
    assert.equal(recentPendingImage.status, 200);
  } finally {
    await stopProcess(app);
    await new Promise((resolve) => openai.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
