import assert from "node:assert/strict";
import test from "node:test";
import { aiCapabilities, chooseValue } from "../lib/server/ai-provider.ts";
import {
  detectReceiptImageType,
  extractReceiptFromImage,
  normalizeExtractedReceipt as normalize,
} from "../lib/receipt-import.ts";

const people = ["Yara", "Drew", "Tess", "Finn", "Sage"];
const normalizeExtractedReceipt = (input) => normalize(input, undefined, people);

function extraction(overrides = {}) {
  return {
    merchant: "Test Market",
    date: "2026-08-09",
    payer: null,
    payerInitial: null,
    receiptTotalCents: 1300,
    currency: "EUR",
    address: null,
    receiptNumber: null,
    paymentMethod: null,
    taxCents: null,
    tipCents: null,
    serviceChargeCents: null,
    discountCents: 200,
    otherAdjustments: [],
    items: [
      { emoji: "🍞", originalName: "UNO", englishName: "One", quantity: 1, unitPriceCents: 1000, lineTotalCents: 1000 },
      { originalName: "DOS", englishName: "Two", quantity: 1, unitPriceCents: 500, lineTotalCents: 500 },
    ],
    notes: null,
    uncertainFields: [],
    ...overrides,
  };
}

test("normalizes an extracted receipt into a balanced editable receipt", () => {
  const result = normalizeExtractedReceipt(extraction());
  assert.equal(result.receipt.needsReview, false);
  assert.equal(result.receipt.emoji, "🧾");
  assert.equal(result.receipt.payer, null);
  assert.equal(result.receipt.items[0].emoji, "🍞");
  assert.equal(result.receipt.items[1].emoji, "🧾");
  assert.equal(result.receipt.totalCents, 1300);
  assert.equal(result.receipt.items.reduce((sum, item) => sum + item.totalCents, 0), 1300);
  assert.match(result.warnings.join(" "), /discounts was allocated/i);
  assert.deepEqual(result.receipt.items[0].included, ["Yara", "Drew", "Tess", "Finn", "Sage"]);
});

test("derives a missing total and represents positive receipt adjustments", () => {
  const result = normalizeExtractedReceipt(extraction({
    receiptTotalCents: null,
    discountCents: null,
    taxCents: 100,
    items: [{ originalName: "ITEM", englishName: "Item", quantity: 1, unitPriceCents: 1000, lineTotalCents: 1000 }],
  }));
  assert.equal(result.receipt.totalCents, 1100);
  assert.equal(result.receipt.items.length, 2);
  assert.equal(result.receipt.items.reduce((sum, item) => sum + item.totalCents, 0), 1100);
});

test("uses an optional handwritten payer initial when it uniquely matches a person", () => {
  assert.equal(normalizeExtractedReceipt(extraction({ payerInitial: "y" })).receipt.payer, "Yara");
  assert.equal(normalizeExtractedReceipt(extraction({ payerInitial: "D" })).receipt.payer, "Drew");
  assert.equal(normalizeExtractedReceipt(extraction({ payerInitial: null })).receipt.payer, null);
  assert.equal(normalizeExtractedReceipt(extraction({ payerInitial: "X" })).receipt.payer, null);
});

test("detects supported image signatures", () => {
  assert.equal(detectReceiptImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0x00])), "image/jpeg");
  assert.equal(detectReceiptImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "image/png");
  assert.equal(detectReceiptImageType(new TextEncoder().encode("not an image")), null);
});

test("sends a private structured image request to the configured model", async () => {
  let requestBody;
  const fetchImpl = async (_url, init) => {
    requestBody = JSON.parse(init.body);
    return new Response(JSON.stringify({
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(extraction()) }] }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  const result = await extractReceiptFromImage(
    Uint8Array.from([0xff, 0xd8, 0xff, 0x00]),
    "image/jpeg",
    { people, apiKey: "test-key", model: "gpt-5.6-luna", endpoint: "https://example.test/responses", fetchImpl },
  );

  assert.equal(result.model, "gpt-5.6-luna");
  assert.equal(requestBody.model, "gpt-5.6-luna");
  assert.equal(requestBody.store, false);
  assert.equal(requestBody.text.format.type, "json_schema");
  assert.ok(requestBody.text.format.schema.required.includes("payerInitial"));
  assert.match(requestBody.input[0].content[0].text, /Y = Yara, D = Drew, T = Tess, F = Finn, and S = Sage/i);
  assert.match(requestBody.input[0].content[1].image_url, /^data:image\/jpeg;base64,/);
});

test("receipt upload errors remain readable when the server returns plain text or HTML", async () => {
  const { readReceiptUploadResponse } = await import("../lib/receipt-upload-response.ts");
  await assert.rejects(readReceiptUploadResponse(new Response("Payload Too Large", { status: 413 })), /smaller copy/);
  await assert.rejects(readReceiptUploadResponse(new Response("<html>Gateway timeout</html>", { status: 504 })), /timed out/);
  await assert.rejects(readReceiptUploadResponse(new Response("")), /check your receipt list/i);
  const apiError = { error: "Daily scan limit reached.", scanUsage: { remaining: 0 } };
  assert.deepEqual(await readReceiptUploadResponse(Response.json(apiError, { status: 429 })), apiError);
});

test("compatible text-only providers enable choices independently of scanning", async t => {
  const values = { SPLITTRIP_AI_CHAT_URL: "https://provider.invalid/v1/chat/completions",
    SPLITTRIP_AI_API_KEY: "test", SPLITTRIP_AI_TEXT_MODEL: "example-text", SPLITTRIP_AI_VISION_MODEL: "" };
  const saved = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  Object.assign(process.env, values);
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  assert.deepEqual(aiCapabilities(), { choices: true, scans: false });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, values.SPLITTRIP_AI_CHAT_URL);
    assert.equal(JSON.parse(options.body).model, "example-text");
    return Response.json({ choices: [{ message: { content: '{"category":"Dairy"}' } }] });
  });
  const question = { name: "category", type: "choice", instructions: "Choose an item category.", choices: [{ value: "Dairy" }] };
  assert.equal(await chooseValue("milk", question, 2000), "Dairy");
  assert.equal(await chooseValue("milk", { ...question, choices: [{ value: "Other" }] }, 2000), null);
});

test("a compatible vision endpoint feeds the same editable receipt workflow", async () => {
  const result = await extractReceiptFromImage(new Uint8Array([255,216,255]), "image/jpeg", {
    chat: true, model: "example-vision", apiKey: "test", endpoint: "https://provider.invalid/v1/chat/completions",
    fetchImpl: async (url, options) => {
      assert.equal(url, "https://provider.invalid/v1/chat/completions");
      const body = JSON.parse(options.body);
      assert.equal(body.model, "example-vision");
      assert.match(body.messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,/);
      return Response.json({ choices: [{ message: { content: JSON.stringify(extraction()) } }] });
    },
  });
  assert.equal(result.receipt.merchant, "Test Market");
  assert.equal(result.receipt.items[0].emoji, "🍞");
});

test("scan adjustments use the trip currency and a different detected currency blocks import", () => {
  const result = normalize(extraction({ currency: "USD" }), undefined, people, "USD");
  assert.match(result.receipt.note, /\$2\.00/);
  assert.match(result.warnings.join(" "), /\$2\.00/);
  assert.throws(() => normalize(extraction(), undefined, people, "USD"), /EUR.*trip uses USD/);
  assert.equal(normalize(extraction({ currency: null }), undefined, people, "USD").receipt.totalCents, 1300);
});
