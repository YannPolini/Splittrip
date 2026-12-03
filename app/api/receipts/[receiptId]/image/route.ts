import type { NextRequest } from "next/server";
import {
  deleteReceiptImage,
  getDatabase,
  readReceiptImage,
  saveReceiptImage,
} from "@/lib/database";
import {
  detectReceiptImageType,
  MAX_RECEIPT_IMAGE_BYTES,
} from "@/lib/receipt-import";
import { tripErrorResponse, tripForRequest } from "@/lib/server/trip-request";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const jsonHeaders = {
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};

type RouteContext = { params: Promise<{ receiptId: string }> };

function safeFileName(value: string) {
  return value.replace(/[\r\n"\\/]/g, "_").trim().slice(0, 500) || "receipt-image";
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const db = getDatabase();
    const { trip } = tripForRequest(db, request);
    const { receiptId } = await context.params;
    const image = readReceiptImage(db, receiptId, trip.id);
    if (!image) {
      return Response.json({ error: "Receipt image not found." }, { status: 404, headers: jsonHeaders });
    }

    return new Response(Uint8Array.from(image.bytes).buffer, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${safeFileName(image.fileName)}"`,
        "Content-Length": String(image.size),
        "Content-Type": image.mimeType,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return tripErrorResponse(error) ?? Response.json({ error: "Unable to load the receipt image." }, { status: 400, headers: jsonHeaders });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_RECEIPT_IMAGE_BYTES + 1_000_000) {
    return Response.json(
      { error: "Receipt image is too large. Use an image under 15 MB." },
      { status: 413, headers: jsonHeaders },
    );
  }

  try {
    const db = getDatabase();
    const { trip, actor } = tripForRequest(db, request);
    const { receiptId } = await context.params;
    const formData = await request.formData();
    const image = formData.getAll("image")[0];
    if (!(image instanceof File)) {
      return Response.json({ error: "Choose a receipt image." }, { status: 400, headers: jsonHeaders });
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
    const result = saveReceiptImage(
      db,
      receiptId,
      safeFileName(image.name),
      mimeType,
      bytes,
      { allowPending: false },
      actor,
      trip.id,
    );
    return Response.json(result, { headers: jsonHeaders });
  } catch (error) {
    const tripError = tripErrorResponse(error);
    if (tripError) return tripError;
    const message = error instanceof Error ? error.message : "Unable to save the receipt image.";
    const status = /not found/i.test(message) ? 404 : 400;
    return Response.json({ error: message }, { status, headers: jsonHeaders });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const db = getDatabase();
    const { trip, actor } = tripForRequest(db, request);
    const { receiptId } = await context.params;
    const result = deleteReceiptImage(db, receiptId, actor, trip.id);
    if (!result.deleted) {
      return Response.json({ error: "Receipt image not found." }, { status: 404, headers: jsonHeaders });
    }
    return Response.json(result, { headers: jsonHeaders });
  } catch (error) {
    const tripError = tripErrorResponse(error);
    if (tripError) return tripError;
    const message = error instanceof Error ? error.message : "Unable to remove the receipt image.";
    return Response.json({ error: message }, { status: 400, headers: jsonHeaders });
  }
}
