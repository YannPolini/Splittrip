import { aiProvider } from "@/lib/server/ai-provider";
import { categorizeImport } from "@/lib/server/receipt-categories";
import type { NextRequest } from "next/server";
import {
  detectReceiptImageType,
  extractReceiptFromImage,
  MAX_RECEIPT_IMAGE_BYTES,
  ReceiptCurrencyError,
} from "@/lib/receipt-import";
import {
  getDatabase,
  readReceiptScanUsage,
  readSnapshot,
  saveSnapshot,
  reserveReceiptScan,
  saveReceiptImage,
  type ReceiptScanUsage,
} from "@/lib/database";
import { tripErrorResponse, tripForRequest } from "@/lib/server/trip-request";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const jsonHeaders = {
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};

function dailyScanLimit() {
  const configured = Number(process.env.SPLITTRIP_DAILY_SCAN_LIMIT ?? 20);
  return Number.isSafeInteger(configured) && configured >= 1 && configured <= 10_000
    ? configured
    : 20;
}

export async function GET(request: NextRequest) {
  try {
    const db = getDatabase();
    tripForRequest(db, request);
    return Response.json(readReceiptScanUsage(db, dailyScanLimit()), { headers: jsonHeaders });
  } catch (error) {
    const denied = tripErrorResponse(error);
    if (denied) return denied;
    throw error;
  }
}

export async function POST(request: NextRequest) {
  let reservedUsage: ReceiptScanUsage | undefined;
  try {
    const database = getDatabase();
    const { trip, actor } = tripForRequest(database, request);
    const provider = aiProvider("vision");
    if (!provider) {
      return Response.json(
        { error: "Photo scanning is disabled on this server. You can attach this photo to a manual receipt." },
        { status: 503, headers: jsonHeaders },
      );
    }

    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > MAX_RECEIPT_IMAGE_BYTES + 1_000_000) {
      return Response.json(
        { error: "Receipt image is too large. Use an image under 15 MB." },
        { status: 413, headers: jsonHeaders },
      );
    }

    const formData = await request.formData();
    const image = formData.getAll("image")[0];
    if (!(image instanceof File)) {
      return Response.json({ error: "Choose a receipt image to import." }, { status: 400, headers: jsonHeaders });
    }
    if (!image.size || image.size > MAX_RECEIPT_IMAGE_BYTES) {
      return Response.json(
        { error: "Receipt image is empty or larger than 15 MB." },
        { status: 413, headers: jsonHeaders },
      );
    }

    const bytes = new Uint8Array(await image.arrayBuffer());
    const mimeType = detectReceiptImageType(bytes);
    if (!mimeType) {
      return Response.json(
        { error: "Use a JPEG, PNG, WebP, or non-animated GIF receipt image." },
        { status: 415, headers: jsonHeaders },
      );
    }

    const scanAllowance = reserveReceiptScan(database, dailyScanLimit());
    reservedUsage = scanAllowance.usage;
    if (!scanAllowance.allowed) {
      return Response.json(
        {
          error: `The daily AI receipt scan limit of ${scanAllowance.usage.limit} has been reached. Try again tomorrow.`,
          scanUsage: scanAllowance.usage,
        },
        { status: 429, headers: jsonHeaders },
      );
    }

    const result = await extractReceiptFromImage(bytes, mimeType, {
      ...provider,
      people: trip.members,
      currency: trip.currency,
    });
    await categorizeImport(database, trip.id, trip.members, result.receipt.items);
    tripForRequest(database, request);
    const stored = saveReceiptImage(
      database,
      result.receipt.id,
      image.name.replace(/[\r\n"\\/]/g, "_").trim().slice(0, 500) || "receipt-image",
      mimeType,
      bytes,
      { allowPending: true },
      actor,
      trip.id,
    );
    result.receipt.image = stored.image;
    let revision = stored.revision;
    if (formData.getAll("save")[0] === "1") {
      const current = readSnapshot(database, trip.id);
      const saved = saveSnapshot(database, [...current.receipts, result.receipt], current.revision, current.receipts, actor, trip.id);
      revision = saved.revision;
      result.receipt = saved.receipts.find(receipt => receipt.id === result.receipt.id)!;
    }
    return Response.json(
      { ...result, revision, scanUsage: scanAllowance.usage },
      { headers: jsonHeaders },
    );
  } catch (error) {
    const tripError = tripErrorResponse(error);
    if (tripError) return tripError;
    const message = error instanceof Error ? error.message : "Receipt analysis failed.";
    return Response.json(
      { error: message, ...(reservedUsage ? { scanUsage: reservedUsage } : {}) },
      { status: error instanceof ReceiptCurrencyError ? 422 : 502, headers: jsonHeaders },
    );
  }
}
