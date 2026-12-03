import type { Receipt } from "@/lib/model";

export type ConflictWinner = "none" | "local" | "remote";

function sameReceipt(left: Receipt | undefined, right: Receipt | undefined) {
  const comparable = (receipt: Receipt | undefined) => {
    if (!receipt) return receipt;
    const content = { emoji: receipt.emoji, ...receipt };
    delete content.lastChangedAt;
    delete content.lastChangedBy;
    return content;
  };
  return JSON.stringify(comparable(left)) === JSON.stringify(comparable(right));
}

/**
 * Three-way merge at receipt granularity. Independent receipt edits are merged;
 * two edits to the same receipt are reported as a conflict.
 */
export function mergeReceiptSnapshots(
  base: Receipt[],
  local: Receipt[],
  remote: Receipt[],
  conflictWinner: ConflictWinner = "none",
) {
  const baseById = new Map(base.map((receipt) => [receipt.id, receipt]));
  const localById = new Map(local.map((receipt) => [receipt.id, receipt]));
  const remoteById = new Map(remote.map((receipt) => [receipt.id, receipt]));
  const orderedIds = [
    ...remote.map((receipt) => receipt.id),
    ...local.map((receipt) => receipt.id).filter((id) => !remoteById.has(id)),
    ...base.map((receipt) => receipt.id).filter((id) => !remoteById.has(id) && !localById.has(id)),
  ];
  const seen = new Set<string>();
  const receipts: Receipt[] = [];
  const conflictIds: string[] = [];

  for (const id of orderedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const baseReceipt = baseById.get(id);
    const localReceipt = localById.get(id);
    const remoteReceipt = remoteById.get(id);
    const localChanged = !sameReceipt(localReceipt, baseReceipt);
    const remoteChanged = !sameReceipt(remoteReceipt, baseReceipt);

    let chosen = remoteReceipt;
    if (localChanged && remoteChanged && !sameReceipt(localReceipt, remoteReceipt)) {
      conflictIds.push(id);
      if (conflictWinner === "local") chosen = localReceipt;
      else chosen = remoteReceipt;
    } else if (localChanged) {
      chosen = localReceipt;
    }

    if (chosen) receipts.push(chosen);
  }

  return { receipts, conflictIds };
}
