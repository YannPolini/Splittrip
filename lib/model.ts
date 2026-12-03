import type { TripCurrency } from "./currency.ts";
import type { ItemCategory } from "./item-categories.ts";

export type Person = string;
export type SplitMode = "equal" | "custom" | "units";

export const tripCovers = { valencia: "Coast", tyrol: "Alpine", vienna: "City", tuscany: "Countryside", lake: "Lakeside", desert: "Desert" } as const;
export type TripCover = keyof typeof tripCovers;

export type Trip = {
  currency: TripCurrency;
  cover?: TripCover;
  emoji?: string;
  id: string;
  name: string;
  createdAt: string;
  createdBy: Person | null;
  members: Person[];
};

export type Item = {
  category?: ItemCategory;
  useCategoryDefaults?: boolean;
  id: string;
  deleted?: boolean;
  emoji?: string | null;
  original: string;
  english: string;
  quantity: number;
  unitCents: number;
  totalCents: number;
  mode: SplitMode;
  included: Person[];
  percentages: Record<Person, number>;
  units: Record<Person, number>;
};

export type ReceiptImage = {
  fileName: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  size: number;
  updatedAt: string;
};

export const DEFAULT_RECEIPT_EMOJI = "🧾";

export type Receipt = {
  // Older snapshots can omit emoji. A null value records an explicit choice of No emoji.
  emoji?: string | null;
  id: string;
  merchant: string;
  date: string;
  payer: Person | null;
  totalCents: number;
  note: string;
  needsReview?: boolean;
  locked?: boolean;
  lastChangedAt?: string;
  lastChangedBy?: Person | null;
  image?: ReceiptImage;
  items: Item[];
};

export type SettlementPayment = {
  id: number;
  from: Person;
  to: Person;
  cents: number;
  paidAt: string;
  recordedBy: Person | null;
};

export type ShoppingListItem = {
  emojiPending?: boolean;
  id: number;
  emoji: string | null;
  text: string;
  createdAt: string;
  addedBy: Person | null;
  completedAt: string | null;
  completedBy: Person | null;
};

export type ReceiptSnapshot = {
  revision: number;
  receipts: Receipt[];
  settlementPayments: SettlementPayment[];
};

export type ActivityLogAction =
  | "receipt_added"
  | "receipt_updated"
  | "receipt_deleted"
  | "image_attached"
  | "image_removed"
  | "settlement_paid"
  | "settlement_unpaid"
  | "shopping_item_added"
  | "shopping_item_completed"
  | "shopping_item_reopened"
  | "shopping_item_deleted";

export type ActivityLogEntry = {
  id: number;
  createdAt: string;
  action: ActivityLogAction;
  summary: string;
  receiptId: string | null;
  receiptName: string | null;
  actor: Person | null;
  affectedPeople: Person[];
};
