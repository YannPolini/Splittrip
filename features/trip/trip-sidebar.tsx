"use client";

import { LineIcon } from "@/client/line-icon";
import { ReceiptRow } from "@/client/receipt-row";
import type { MemberProfiles } from "@/lib/account-profile";
import type { Receipt } from "@/lib/model";

type ScanUsage = { used: number; limit: number; remaining: number };

export type ReceiptImportRow = {
  id: string;
  name: string;
  state: "queued" | "processing" | "failed";
  error?: string;
  receiptId?: string;
};

type LedgerProps = {
  profiles: MemberProfiles;
  orderedReceipts: Receipt[];
  onOpenReceipt: (id: string) => void;
  onOpenReceiptMenu: (id: string, x: number, y: number) => void;
  openMenuReceiptId: string | null;
  onAddReceipt: () => void;
  onImportFiles: (files: File[]) => void;
  onDismissImport: (id: string) => void;
  canScan: boolean;
  scanUsage: ScanUsage | null;
  importRows: ReceiptImportRow[];
};
export function TripReceiptList({ profiles, orderedReceipts, onOpenReceipt, onOpenReceiptMenu, openMenuReceiptId,
  onAddReceipt, onImportFiles, onDismissImport, canScan, scanUsage, importRows }: LedgerProps) {
  function menu(id: string, x: number, y: number) {
    onOpenReceiptMenu(id, Math.max(0, Math.min(x, window.innerWidth - 218)), Math.max(0, Math.min(y, window.innerHeight - 182)));
  }
  const disabled = importRows.some(row => row.state !== "failed" && !row.receiptId) || scanUsage?.remaining === 0;
  return <section className="receipt-ledger" aria-label="Trip receipts">
    <div className="ledger-heading"><h2>Receipts <small>{orderedReceipts.length}</small></h2>
      <div className="ledger-actions">
        {canScan && <label className="import-photo" aria-disabled={disabled}>
          <LineIcon name="image" color="currentColor" size={17} />{scanUsage?.remaining === 0 ? "Daily scan limit reached" : "Import photos"}
          <input type="file" accept="image/*" aria-label="Import receipt image" multiple disabled={disabled}
            onChange={event => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length) onImportFiles(files);
            }} className="receipt-image-input" />
        </label>}
        <button className="ledger-add" onClick={onAddReceipt} type="button">Add receipt</button>
      </div>
    </div>
    {importRows.map(row => <div className="ledger-row import-row" key={row.id}>
      {row.state === "processing" ? <span className="import-spinner" aria-hidden="true" /> :
        <LineIcon name="image" size={22} color="currentColor" />}
      <div className="import-row-copy" role={row.state === "failed" ? "alert" : "status"}>
        <strong>{row.name}</strong>
        <small>{row.state === "failed" ? row.error : row.state === "queued" ? "Queued" : "Processing receipt…"}</small>
      </div>
      {row.state === "failed" && <button className="ledger-more" type="button" aria-label={`Dismiss ${row.name}`}
        onClick={() => onDismissImport(row.id)}>×</button>}
    </div>)}
    {orderedReceipts.length === 0 && !importRows.length && <p className="ledger-empty">{canScan ? "Add your first receipt or import a photo." : "Add your first receipt."}</p>}
    {orderedReceipts.map(receipt => <div className="ledger-row" key={receipt.id}>
      <button className="ledger-open" type="button" onClick={() => onOpenReceipt(receipt.id)}
        onContextMenu={event => { event.preventDefault(); menu(receipt.id, event.clientX, event.clientY); }}
        onKeyDown={event => {
          if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          menu(receipt.id, rect.right, rect.top);
        }}>
        <ReceiptRow receipt={receipt} profiles={profiles} />
      </button>
      <button className="ledger-more" aria-label={`Options for ${receipt.merchant || "receipt"}`} aria-expanded={openMenuReceiptId === receipt.id}
        aria-haspopup="menu" type="button" onClick={event => {
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          menu(receipt.id, rect.left, rect.bottom);
        }}>⋯</button>
    </div>)}
  </section>;
}
