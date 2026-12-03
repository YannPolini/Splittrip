import { DatabaseSync } from "node:sqlite";

const databasePath = process.argv[2] ?? "data/splittrip.sqlite";
const database = new DatabaseSync(databasePath, { readOnly: true });

try {
  const integrity = database.prepare("PRAGMA integrity_check").get();
  const revision = database.prepare("SELECT value FROM app_meta WHERE key = ?").get("revision");
  const schemaVersion = database.prepare("SELECT value FROM app_meta WHERE key = ?").get("schema_version");
  const receiptColumns = database.prepare("PRAGMA table_info(receipts)").all();
  const payerColumn = receiptColumns.find((column) => column.name === "payer");
  const reviewColumn = receiptColumns.find((column) => column.name === "needs_review");
  const foreignKeyProblems = database.prepare("PRAGMA foreign_key_check").all();
  const receiptTotals = database
    .prepare("SELECT COUNT(*) AS count, COALESCE(SUM(total_cents), 0) AS total_cents FROM receipts")
    .get();
  const itemTotals = database.prepare("SELECT COUNT(*) AS count FROM items").get();
  const pendingReview = reviewColumn
    ? database.prepare("SELECT COUNT(*) AS count FROM receipts WHERE needs_review = 1").get()
    : { count: null };
  const outOfBalance = database
    .prepare(`
      SELECT receipts.id
      FROM receipts
      LEFT JOIN items ON items.receipt_id = receipts.id
      GROUP BY receipts.id, receipts.total_cents
      HAVING COALESCE(SUM(items.total_cents), 0) != receipts.total_cents
    `)
    .all();

  console.log(JSON.stringify({
    databasePath,
    integrity: integrity.integrity_check,
    revision: Number(revision.value),
    schemaVersion: Number(schemaVersion.value),
    payerAllowsUnknown: payerColumn?.notnull === 0,
    hasImportReviewState: Boolean(reviewColumn),
    pendingReviewCount: pendingReview.count,
    foreignKeyProblems,
    receiptCount: receiptTotals.count,
    itemCount: itemTotals.count,
    totalCents: receiptTotals.total_cents,
    outOfBalanceReceiptIds: outOfBalance.map((row) => row.id),
  }, null, 2));
} finally {
  database.close();
}
