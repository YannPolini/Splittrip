import { defaultTripCurrency, money, type TripCurrency } from "./currency.ts";
import { chatJson } from "./server/ai-provider.ts";
import { itemEmojis } from "./item-emojis.ts";
import { DEFAULT_RECEIPT_EMOJI, type Item, type Person, type Receipt } from "./model.ts";

const DEFAULT_RECEIPT_MODEL = "gpt-6-luna";
export const MAX_RECEIPT_IMAGE_BYTES = 15_000_000;
export const RECEIPT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

type ExtractedLine = {
  emoji: string;
  originalName: string;
  englishName: string;
  quantity: number | null;
  unitPriceCents: number | null;
  lineTotalCents: number;
};

type ExtractedAdjustment = {
  label: string;
  amountCents: number;
};

export type ExtractedReceipt = {
  merchant: string | null;
  date: string | null;
  payer: Person | null;
  payerInitial: string | null;
  receiptTotalCents: number | null;
  currency: string | null;
  address: string | null;
  receiptNumber: string | null;
  paymentMethod: string | null;
  taxCents: number | null;
  tipCents: number | null;
  serviceChargeCents: number | null;
  discountCents: number | null;
  otherAdjustments: ExtractedAdjustment[];
  items: ExtractedLine[];
  notes: string | null;
  uncertainFields: string[];
};

export type ImportedReceiptResult = {
  receipt: Receipt;
  warnings: string[];
  model: string;
};

const receiptSchema = (people: readonly Person[]) => ({
  type: "object",
  additionalProperties: false,
  required: [
    "merchant", "date", "payer", "payerInitial", "receiptTotalCents", "currency", "address",
    "receiptNumber", "paymentMethod", "taxCents", "tipCents", "serviceChargeCents",
    "discountCents", "otherAdjustments", "items", "notes", "uncertainFields",
  ],
  properties: {
    merchant: { type: ["string", "null"] },
    date: { type: ["string", "null"], description: "ISO date YYYY-MM-DD when visible." },
    payer: { type: ["string", "null"], enum: [...people, null] },
    payerInitial: {
      type: ["string", "null"],
      description: "A clearly visible handwritten single-letter payer mark near the top of the receipt, preserving the observed letter, or null.",
    },
    receiptTotalCents: { type: ["integer", "null"], minimum: 0 },
    currency: { type: ["string", "null"] },
    address: { type: ["string", "null"] },
    receiptNumber: { type: ["string", "null"] },
    paymentMethod: { type: ["string", "null"] },
    taxCents: { type: ["integer", "null"], minimum: 0 },
    tipCents: { type: ["integer", "null"], minimum: 0 },
    serviceChargeCents: { type: ["integer", "null"], minimum: 0 },
    discountCents: { type: ["integer", "null"], minimum: 0 },
    otherAdjustments: {
      type: "array",
      maxItems: 50,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "amountCents"],
        properties: {
          label: { type: "string" },
          amountCents: { type: "integer" },
        },
      },
    },
    items: {
      type: "array",
      maxItems: 300,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["emoji", "originalName", "englishName", "quantity", "unitPriceCents", "lineTotalCents"],
        properties: {
          emoji: { type: "string", enum: Object.keys(itemEmojis), description: "Choose the best matching item emoji." },
          originalName: { type: "string" },
          englishName: { type: "string" },
          quantity: { type: ["number", "null"], minimum: 0 },
          unitPriceCents: { type: ["integer", "null"], minimum: 0 },
          lineTotalCents: { type: "integer", minimum: 0 },
        },
      },
    },
    notes: { type: ["string", "null"] },
    uncertainFields: { type: "array", maxItems: 100, items: { type: "string" } },
  },
} as const);

function cleanText(value: unknown, fallback = "", maxLength = 1_000) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : fallback;
}

function payerFromInitial(value: unknown, people: readonly Person[]): Person | null {
  const initial = cleanText(value, "", 2).toUpperCase();
  if (!/^[A-Z]$/.test(initial)) return null;
  const matches = people.filter((person) => person[0].toUpperCase() === initial);
  return matches.length === 1 ? matches[0] : null;
}

function cents(value: unknown, fallback = 0) {
  return Number.isSafeInteger(value) ? Math.max(0, value as number) : fallback;
}

export class ReceiptCurrencyError extends Error {}

function blankPercentages(people: readonly Person[]): Record<Person, number> {
  return Object.fromEntries(people.map((person) => [person, 0])) as Record<Person, number>;
}

function blankUnits(people: readonly Person[]): Record<Person, number> {
  return Object.fromEntries(people.map((person) => [person, 0])) as Record<Person, number>;
}

function adjustmentLabel(extracted: ExtractedReceipt, difference: number) {
  const labels: string[] = [];
  if (extracted.taxCents) labels.push("tax");
  if (extracted.tipCents) labels.push("tip");
  if (extracted.serviceChargeCents) labels.push("service charge");
  if (extracted.otherAdjustments.length) labels.push(...extracted.otherAdjustments.map((entry) => entry.label));
  if (difference < 0 && extracted.discountCents) labels.push("discount");
  return labels.length ? `Receipt adjustment (${labels.join(", ")})` : "Unitemized receipt adjustment";
}

function reconcileItems(items: Item[], targetTotal: number, extracted: ExtractedReceipt, warnings: string[], people: readonly Person[], currency: TripCurrency) {
  let sum = items.reduce((total, item) => total + item.totalCents, 0);
  const difference = targetTotal - sum;
  if (difference > 0) {
    items.push({
      id: crypto.randomUUID(),
      emoji: DEFAULT_RECEIPT_EMOJI,
      original: adjustmentLabel(extracted, difference),
      english: adjustmentLabel(extracted, difference),
      quantity: 1,
      unitCents: difference,
      totalCents: difference,
      mode: "equal",
      included: [...people],
      percentages: blankPercentages(people),
      units: blankUnits(people),
    });
    warnings.push(`${money(difference, currency)} was added as a receipt adjustment so the lines match the total.`);
    return;
  }
  if (difference >= 0) return;

  let reduction = -difference;
  const byLargest = [...items].sort((left, right) => right.totalCents - left.totalCents);
  for (const item of byLargest) {
    if (!reduction) break;
    const applied = Math.min(item.totalCents, reduction);
    item.totalCents -= applied;
    reduction -= applied;
  }
  sum = items.reduce((total, item) => total + item.totalCents, 0);
  if (sum !== targetTotal) throw new Error("The extracted receipt lines could not be reconciled to the total.");
  warnings.push(`${money(-difference, currency)} of receipt-level discounts was allocated across the item lines.`);
}

export function normalizeExtractedReceipt(
  raw: ExtractedReceipt,
  model = DEFAULT_RECEIPT_MODEL,
  people: readonly Person[] = [],
  currency: TripCurrency = defaultTripCurrency,
): ImportedReceiptResult {
  const detectedCurrency = cleanText(raw.currency, "", 20).toUpperCase();
  if (detectedCurrency && detectedCurrency !== currency) {
    throw new ReceiptCurrencyError(`The scanner read ${detectedCurrency} on this receipt. This trip uses ${currency}. Enter the amount manually in ${currency}.`);
  }
  const warnings: string[] = [];
  const namedPayer = people.includes(raw.payer as Person) ? raw.payer as Person : null;
  const extracted: ExtractedReceipt = {
    merchant: cleanText(raw.merchant, "", 500) || null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(cleanText(raw.date, "", 10)) ? cleanText(raw.date, "", 10) : null,
    payer: namedPayer ?? payerFromInitial(raw.payerInitial, people),
    payerInitial: cleanText(raw.payerInitial, "", 2) || null,
    receiptTotalCents: raw.receiptTotalCents === null ? null : cents(raw.receiptTotalCents),
    currency: cleanText(raw.currency, "", 20) || null,
    address: cleanText(raw.address, "", 500) || null,
    receiptNumber: cleanText(raw.receiptNumber, "", 200) || null,
    paymentMethod: cleanText(raw.paymentMethod, "", 200) || null,
    taxCents: raw.taxCents === null ? null : cents(raw.taxCents),
    tipCents: raw.tipCents === null ? null : cents(raw.tipCents),
    serviceChargeCents: raw.serviceChargeCents === null ? null : cents(raw.serviceChargeCents),
    discountCents: raw.discountCents === null ? null : cents(raw.discountCents),
    otherAdjustments: Array.isArray(raw.otherAdjustments) ? raw.otherAdjustments.slice(0, 50).map((entry) => ({
      label: cleanText(entry.label, "Other adjustment", 200),
      amountCents: Number.isSafeInteger(entry.amountCents) ? entry.amountCents : 0,
    })) : [],
    items: Array.isArray(raw.items) ? raw.items.slice(0, 300) : [],
    notes: cleanText(raw.notes, "", 2_000) || null,
    uncertainFields: Array.isArray(raw.uncertainFields)
      ? raw.uncertainFields.map((entry) => cleanText(entry, "", 200)).filter(Boolean).slice(0, 100)
      : [],
  };

  const items: Item[] = extracted.items.map((line, index) => {
    const totalCents = cents(line.lineTotalCents);
    const quantity = typeof line.quantity === "number" && Number.isFinite(line.quantity) && line.quantity > 0
      ? Math.min(line.quantity, 1_000_000)
      : 1;
    const unitCents = line.unitPriceCents === null
      ? Math.round(totalCents / quantity)
      : cents(line.unitPriceCents);
    const original = cleanText(line.originalName, `Receipt item ${index + 1}`);
    return {
      id: crypto.randomUUID(),
      emoji: Object.hasOwn(itemEmojis, line.emoji) ? line.emoji : DEFAULT_RECEIPT_EMOJI,
      original,
      english: cleanText(line.englishName, original),
      quantity,
      unitCents,
      totalCents,
      mode: "equal",
      included: [...people],
      percentages: blankPercentages(people),
      units: blankUnits(people),
    };
  });

  const itemSum = items.reduce((sum, item) => sum + item.totalCents, 0);
  const knownAdjustments =
    (extracted.taxCents ?? 0) +
    (extracted.tipCents ?? 0) +
    (extracted.serviceChargeCents ?? 0) -
    (extracted.discountCents ?? 0) +
    extracted.otherAdjustments.reduce((sum, entry) => sum + entry.amountCents, 0);
  const totalCents = extracted.receiptTotalCents ?? Math.max(0, itemSum + knownAdjustments);

  if (!items.length && totalCents > 0) {
    items.push({
      id: crypto.randomUUID(),
      emoji: DEFAULT_RECEIPT_EMOJI,
      original: "UNITEMIZED RECEIPT TOTAL",
      english: "Unitemized receipt total",
      quantity: 1,
      unitCents: totalCents,
      totalCents,
      mode: "equal",
      included: [...people],
      percentages: blankPercentages(people),
      units: blankUnits(people),
    });
    warnings.push("No individual lines were readable, so the receipt total was added as one item.");
  } else {
    reconcileItems(items, totalCents, extracted, warnings, people, currency);
  }

  if (!extracted.merchant) warnings.push("Merchant was not readable.");
  if (!extracted.date) warnings.push("Date was not readable.");
  if (!extracted.payer) warnings.push("Payer needs to be selected manually.");
  if (extracted.receiptTotalCents === null) warnings.push("Receipt total was derived from the readable lines.");
  warnings.push(...extracted.uncertainFields.map((field) => `Check ${field}.`));

  const noteParts = [
    extracted.address && `Address: ${extracted.address}`,
    extracted.receiptNumber && `Receipt number: ${extracted.receiptNumber}`,
    extracted.paymentMethod && `Payment: ${extracted.paymentMethod}`,
    extracted.currency && `Currency: ${extracted.currency}`,
    extracted.taxCents !== null && `Tax: ${money(extracted.taxCents, currency)}`,
    extracted.tipCents !== null && `Tip: ${money(extracted.tipCents, currency)}`,
    extracted.serviceChargeCents !== null && `Service charge: ${money(extracted.serviceChargeCents, currency)}`,
    extracted.discountCents !== null && `Discounts: ${money(extracted.discountCents, currency)}`,
    ...extracted.otherAdjustments.map((entry) => `${entry.label}: ${money(entry.amountCents, currency)}`),
    extracted.notes,
  ].filter(Boolean);

  return {
    receipt: {
      id: crypto.randomUUID(),
      emoji: DEFAULT_RECEIPT_EMOJI,
      merchant: extracted.merchant ?? "Imported receipt",
      date: extracted.date ?? "",
      payer: extracted.payer,
      totalCents,
      note: noteParts.join("\n").slice(0, 10_000),
      needsReview: false,
      items,
    },
    warnings,
    model,
  };
}

export function detectReceiptImageType(bytes: Uint8Array): typeof RECEIPT_IMAGE_TYPES[number] | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(String.fromCharCode(...bytes.slice(0, 6)))) return "image/gif";
  return null;
}

function responseText(response: { output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string; refusal?: string }> }> }) {
  for (const output of response.output ?? []) {
    for (const content of output.content ?? []) {
      if (content.type === "refusal") throw new Error(content.refusal || "The image could not be analyzed.");
      if (content.type === "output_text" && content.text) return content.text;
    }
  }
  throw new Error("OpenAI returned no structured receipt data.");
}

export async function extractReceiptFromImage(
  bytes: Uint8Array,
  mimeType: string,
  options: { apiKey: string; model?: string; endpoint?: string; chat?: boolean; fetchImpl?: typeof fetch; people?: readonly Person[]; currency?: TripCurrency },
): Promise<ImportedReceiptResult> {
  const model = options.model?.trim() || DEFAULT_RECEIPT_MODEL;
  const endpoint = options.endpoint ?? "https://api.openai.com/v1/responses";
  const fetchImpl = options.fetchImpl ?? fetch;
  const people = options.people ?? [];
  const initialMappingEntries = people
    .filter((person) => people.filter((entry) => entry[0]?.toUpperCase() === person[0]?.toUpperCase()).length === 1)
    .map((person) => `${person[0].toUpperCase()} = ${person}`);
  const initialMappings = initialMappingEntries.length <= 1
    ? initialMappingEntries[0] ?? ""
    : `${initialMappingEntries.slice(0, -1).join(", ")}, and ${initialMappingEntries.at(-1)}`;
  const prompt = `Read this receipt and extract every visible purchase line and useful receipt field.
Choose the most specific allowed emoji for each purchase line, using its translated meaning. Use 🧾 for an unidentified charge.
Return money as integer cents. Preserve the printed item text in originalName and provide a concise English translation in englishName.
Use the final charged line amount after item-specific discounts. Do not invent unreadable values; use null and list the field in uncertainFields.
Return the ISO currency code when identifiable, or null when unclear. Keep all amounts in the printed currency.
Set payer when a printed name clearly matches one of these trip members: ${people.join(", ")}.
Also inspect the top margin of the receipt for an optional handwritten, isolated single-letter payer mark. Return that observed letter in payerInitial.${initialMappings ? ` The unambiguous case-insensitive mappings are ${initialMappings}.` : " There are no unambiguous initial mappings for this trip."} When such a mark is clear, also set payer to the matching person. Do not interpret letters within printed receipt text, merchant names, logos, product text, or totals as payer marks. If there is no clear handwritten mark, set payerInitial to null. If neither a full name nor a supported mark is clear, set payer to null.
DiscountCents is a positive discount magnitude. Other adjustments may be signed. Do not include subtotals or totals as purchase items.`;
  const base64 = Buffer.from(bytes).toString("base64");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);

  try {
    if (options.chat) {
      const extracted = await chatJson({ apiKey: options.apiKey, endpoint, model },
        prompt + "\nReturn only a JSON object matching this schema: " + JSON.stringify(receiptSchema(people)),
        controller.signal, `data:${mimeType};base64,${base64}`, fetchImpl);
      if (!extracted || !Array.isArray(extracted.items)) throw new Error("The scanner returned an unreadable receipt. Try a clearer photo.");
      return normalizeExtractedReceipt(extracted, model, people, options.currency);
    }
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        store: false,
        reasoning: { effort: "low" },
        max_output_tokens: 8_000,
        input: [{
          role: "user",
          content: [
            {
              type: "input_text",
              text: prompt,
            },
            {
              type: "input_image",
              image_url: `data:${mimeType};base64,${base64}`,
              detail: "original",
            },
          ],
        }],
        text: {
          format: {
            type: "json_schema",
            name: "receipt_extraction",
            strict: true,
            schema: receiptSchema(people),
          },
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) throw new Error("OpenAI denied access. Check the server's API key and model permissions.");
      if (response.status === 429) throw new Error("OpenAI reached a usage limit. Check the project's billing and rate limits.");
      throw new Error(`OpenAI receipt analysis failed (HTTP ${response.status}).`);
    }
    const payload = await response.json() as {
      output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string; refusal?: string }> }>;
    };
    return normalizeExtractedReceipt(JSON.parse(responseText(payload)) as ExtractedReceipt, model, people, options.currency);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("The receipt scanner returned an incomplete or unreadable result. Try scanning the photo again.");
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Receipt analysis timed out. Please try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
