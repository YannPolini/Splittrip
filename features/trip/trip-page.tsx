"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DEFAULT_RECEIPT_EMOJI, type Item, type Person, type Receipt, type SettlementPayment, type SplitMode, type Trip } from "@/lib/model";
import { api } from "@/client/api";
import type { ItemCategory } from "@/lib/item-categories";
import { ACTIVE_TRIP_STORAGE_KEY, chooseActiveTrip } from "@/lib/active-trip";
import {
  allocateCents,
  distributeWholeUnits,
  rebalanceUnitCounts,
  redistributeUnitCounts,
  unitAllocationsAreAutomatic,
} from "@/lib/allocations";
import { navigationSearch, parseNavigationSearch, type NavigationTarget } from "@/lib/navigation";
import { rebalancePercentages } from "@/lib/percentages";
import { tripSettlement } from "@/lib/trip-settlement";
import { PersonalBalance } from "@/features/settlements/personal-balance";
import { loadViewer, type Viewer } from "@/client/viewer";
import { readReceiptUploadResponse } from "@/lib/receipt-upload-response";
import { LineIcon } from "@/client/line-icon";
import { ShoppingListCard } from "@/app/shopping-list-card";
import { Avatar } from "@/client/avatar";
import { colorForPerson } from "@/lib/person-color";
import { TripCurrencyProvider, useTripMoney } from "@/client/trip-currency";
import { viennaTimestamp } from "@/lib/format";
import {
  blankPersonValues,
  equalItem,
  tripPeopleTotals,
} from "@/lib/receipt-domain";
import { useTripSync, type TripSnapshot } from "@/features/trip/use-trip-sync";
import { SettlementPanel } from "@/features/settlements/settlement-panel";
import { profilesForTrip, memberProfile, type MemberProfiles } from "@/lib/account-profile";
import { PersonBreakdown } from "@/features/people/person-breakdown";
import { SpendingChart } from "@/features/overview/spending-chart";
import { ItemEmojiPicker } from "@/client/item-emoji-picker";
import { TripEmoji } from "@/client/trip-emoji";
import { ReceiptRow } from "@/client/receipt-row";
import { TripPostcard } from "@/client/postcards";
import { NavigationHeader } from "@/client/navigation-header";
import { TripReceiptList, type ReceiptImportRow } from "@/features/trip/trip-sidebar";
import { ReceiptEditor } from "@/features/receipts/receipt-editor";

type TripSection = "home" | "receipts" | "settle";
function sectionFromUrl(): TripSection {
  const section = new URLSearchParams(window.location.search).get("section");
  return section === "receipts" || section === "settle" ? section : "home";
}

type ScanUsage = {
  date: string;
  timeZone: "Europe/Vienna";
  used: number;
  limit: number;
  remaining: number;
};


type DeleteConfirmation =
  | { kind: "item"; receiptId: string; itemId: string; name: string; cents: number }
  | { kind: "receipt"; receiptId: string; name: string; cents: number }
  | { kind: "image"; receiptId: string; name: string };

const SEEDED_RECEIPTS: Receipt[] = [];
const uid = () => {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const MAX_IMPORT_BYTES = 15_000_000;
const SUPPORTED_IMPORT_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const receiptLastChanged = (receipt: Receipt) => {
  if (!receipt.lastChangedAt) return null;
  const changedAt = new Date(receipt.lastChangedAt);
  if (Number.isNaN(changedAt.getTime())) return null;
  const timestamp = viennaTimestamp(changedAt.toISOString());
  return receipt.lastChangedBy
    ? `Last changed by ${receipt.lastChangedBy} · ${timestamp}`
    : `Last changed before account tracking · ${timestamp}`;
};

async function prepareReceiptImage(file: File): Promise<File> {
  if (!file.size || file.size > MAX_IMPORT_BYTES) {
    throw new Error("Choose a receipt image smaller than 15 MB.");
  }

  // Let supported camera images pass through untouched. In particular, decoding a
  // full-resolution iPhone photo into a canvas can exhaust Safari's memory before
  // the upload even starts.
  if (SUPPORTED_IMPORT_TYPES.has(file.type)) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This image could not be opened. Use a JPEG, PNG, WebP, or GIF image.");
  }

  const maxDimension = 3_000;
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("This browser could not prepare the receipt image.");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("This browser could not prepare the receipt image.");
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "receipt"}.jpg`, { type: "image/jpeg" });
}

type TripStart = { trip: Trip; profiles: MemberProfiles; viewer: Viewer; snapshot: TripSnapshot; target: NavigationTarget; section: TripSection };
export default function TripPage({ start }: { start?: TripStart }) {
  const [trip, setTrip] = useState<Trip | null | undefined>(start?.trip);
  const [profiles, setProfiles] = useState<MemberProfiles>(start?.profiles ?? {});
  const [tripError, setTripError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (start) {
      try { window.localStorage.setItem(ACTIVE_TRIP_STORAGE_KEY, start.trip.id); } catch { /* The URL retains the trip. */ }
      return;
    }
    void fetch("/api/trips", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { trips?: Trip[]; profiles?: MemberProfiles; error?: string };
        if (!response.ok || !Array.isArray(result.trips)) throw new Error(result.error ?? "Unable to load trips.");
        const params = new URLSearchParams(window.location.search);
        const requestedId = params.get("trip");
        let rememberedId: string | null = null;
        try {
          rememberedId = window.localStorage.getItem(ACTIVE_TRIP_STORAGE_KEY);
        } catch {
          // Storage can be unavailable in privacy-restricted browser contexts.
        }
        if (!active) return;
        if (!window.location.search && !window.location.hash && !result.trips.some(entry => entry.id === rememberedId)) {
          window.location.replace("/trips");
          return;
        }
        const selected = chooseActiveTrip(result.trips, requestedId, rememberedId);
        if (requestedId !== null && !selected) {
          window.location.replace("/trips");
          return;
        }
        if (selected) {
          try {
            window.localStorage.setItem(ACTIVE_TRIP_STORAGE_KEY, selected.id);
          } catch {
            // The URL still keeps this visit tied to the selected trip.
          }
          if (requestedId !== selected.id) {
            params.set("trip", selected.id);
            const search = params.toString();
            window.history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`);
          }
        }
        if (active) {
          setProfiles(selected ? profilesForTrip(selected, result.profiles ?? {}) : {});
          setTrip(selected);
        }
      })
      .catch((error) => {
        if (active) setTripError(error instanceof Error ? error.message : "Unable to load trips.");
      });
    return () => { active = false; };
  }, [start]);

  if (tripError) return <main className="trip-loader"><h1>Trips unavailable</h1><p>{tripError}</p></main>;
  if (trip === undefined) return <main className="trip-loader"><p>Loading trips…</p></main>;
  if (trip === null) return <main className="trip-loader"><h1>No trips yet</h1><p>Create your first trip and choose who is coming.</p><a href="/trips">Create a trip</a></main>;
  return <TripCurrencyProvider value={trip.currency}><TripWorkspace key={trip.id} start={start} trip={trip} profiles={profiles} onTripEmoji={emoji => setTrip({ ...trip, emoji })} /></TripCurrencyProvider>;
}

function TripWorkspace({ trip, profiles, onTripEmoji, start }: { start?: TripStart; trip: Trip; profiles: MemberProfiles; onTripEmoji: (emoji?: string) => void }) {
  const { money } = useTripMoney();
  const people = trip.members;
  const [selectedId, setSelectedId] = useState(start?.target.view === "receipt" ? start.target.receiptId : start?.snapshot.receipts[0]?.id ?? "");
  const [view, setView] = useState<"home" | "receipt" | "person">(start?.target.view ?? "home");
  const [selectedPerson, setSelectedPerson] = useState<Person>(start?.target.view === "person" ? start.target.person : people[0] ?? "");
  const [expandedItem, setExpandedItem] = useState<string | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(start?.viewer ?? null);
  const currentUser = viewer?.user;
  const [receiptMenu, setReceiptMenu] = useState<{ receiptId: string; x: number; y: number } | null>(null);
  const [settlementUpdatingKey, setSettlementUpdatingKey] = useState<string | null>(null);
  const [homeSection, setHomeSection] = useState<TripSection>(() => start?.section ?? sectionFromUrl());
  const [emojiReceiptId, setEmojiReceiptId] = useState<string | null>(null);
  const [importRows, setImportRows] = useState<ReceiptImportRow[]>([]);
  const [scanUsage, setScanUsage] = useState<ScanUsage | null>(null);
  const [imageUploadReceiptId, setImageUploadReceiptId] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [viewingImageReceiptId, setViewingImageReceiptId] = useState<string | null>(null);
  const [imageViewerError, setImageViewerError] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState<DeleteConfirmation | null>(null);
  const tripSync = useTripSync({
    endpoint: `/api/receipts?tripId=${encodeURIComponent(trip.id)}`,
    tripId: trip.id,
    people,
    initialReceipts: SEEDED_RECEIPTS,
    initialSnapshot: start?.snapshot,
    onInitialReceipts: (loadedReceipts) => {
      const target = parseNavigationSearch(window.location.search, people);
      const firstReceiptId = loadedReceipts[0]?.id ?? "";
      if (target.view === "receipt" && loadedReceipts.some((receipt) => receipt.id === target.receiptId)) {
        setSelectedId(target.receiptId);
        setView("receipt");
      } else if (target.view === "person") {
        setSelectedId(firstReceiptId);
        setSelectedPerson(target.person);
        setView("person");
      } else {
        setSelectedId(firstReceiptId);
        setView("home");
        if (target.view === "receipt") {
          window.history.replaceState(null, "", `${window.location.pathname}${navigationSearch({ view: "home" }, trip.id)}${window.location.hash}`);
        }
      }
      setExpandedItem(null);
    },
  });
  const {
    conflictSnapshot,
    hydrated,
    receipts,
    setReceipts,
    settlementPayments,
    syncMessage,
    syncStatus,
  } = tripSync;
  const categoryRequests = useRef(new Map<string, symbol>());
  const classificationTimers = useRef(new Map<string, number>());
  useEffect(() => {
    const timers = classificationTimers.current;
    const requests = categoryRequests.current;
    return () => { timers.forEach(timer => window.clearTimeout(timer)); timers.clear(); requests.clear(); };
  }, []);
  const newItemToScrollRef = useRef<string | null>(null);
  const percentageLocksRef = useRef<Record<string, Person[]>>({});
  const unitLocksRef = useRef<Record<string, Person[]>>({});
  const attachmentFileInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentTargetRef = useRef<string | null>(null);
  const deleteCancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const deleteDialogRef = useRef<HTMLElement | null>(null);
  const receiptMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    if (start) return;
    void loadViewer().then(result => { if (active) setViewer(result); })
      .catch(() => {
        // The account link remains available with a neutral avatar if identity cannot be refreshed.
      });
    return () => { active = false; };
  }, [start]);

  useEffect(() => {
    if (!viewer?.ai?.scans) return;
    let cancelled = false;
    const refresh = () => {
      void fetch(`/api/receipts/import?tripId=${encodeURIComponent(trip.id)}`, { cache: "no-store" })
        .then(async (response) => {
          if (!response.ok) return;
          const usage = await response.json() as ScanUsage;
          if (!cancelled) setScanUsage(usage);
        })
        .catch(() => {
          // Receipt syncing reports connectivity problems; the server still enforces the limit.
        });
    };
    refresh();
    const interval = window.setInterval(refresh, 60_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [trip.id, viewer?.ai?.scans]);

  useEffect(() => {
    if (!hydrated) return;

    const handlePopState = () => {
      setHomeSection(sectionFromUrl());
      setEmojiReceiptId(null);
      const target = parseNavigationSearch(window.location.search, people);
      if (target.view === "receipt") {
        if (receipts.some((receipt) => receipt.id === target.receiptId)) {
          setSelectedId(target.receiptId);
          setExpandedItem(null);
          setView("receipt");
          return;
        }
        window.history.replaceState(null, "", `${window.location.pathname}${navigationSearch({ view: "home" }, trip.id)}${window.location.hash}`);
      } else if (target.view === "person") {
        setSelectedPerson(target.person);
        setExpandedItem(null);
        setView("person");
        return;
      }

      setExpandedItem(null);
      setView("home");
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [hydrated, people, receipts, trip.id]);


  useEffect(() => {
    if (!receiptMenu) return;
    const focusFrame = window.requestAnimationFrame(() => {
      receiptMenuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    });
    const closeMenu = () => setReceiptMenu(null);
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    window.addEventListener("click", closeMenu);
    window.addEventListener("blur", closeMenu);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("blur", closeMenu);
      window.removeEventListener("keydown", handleKey);
    };
  }, [receiptMenu]);

  useEffect(() => {
    if (!deleteConfirmation) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    const focusFrame = window.requestAnimationFrame(() => deleteCancelButtonRef.current?.focus());
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDeleteConfirmation(null);
        return;
      }
      if (event.key !== "Tab" || !deleteDialogRef.current) return;
      const buttons = [...deleteDialogRef.current.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      if (!buttons.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [deleteConfirmation]);

  useEffect(() => {
    if (!viewingImageReceiptId) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleteConfirmation) setViewingImageReceiptId(null);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [viewingImageReceiptId, deleteConfirmation]);

  useEffect(() => {
    const itemId = newItemToScrollRef.current;
    if (!itemId || expandedItem !== itemId) return;
    const frame = window.requestAnimationFrame(() => {
      const row = document.getElementById(`receipt-item-${itemId}`);
      row?.querySelector("input")?.focus({ preventScroll: true });
      row?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      newItemToScrollRef.current = null;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [expandedItem, receipts]);

  const orderedReceipts = useMemo(
    () =>
      receipts
        .map((receipt, addedIndex) => ({ receipt, addedIndex }))
        .sort((a, b) => {
          if (!a.receipt.date && !b.receipt.date) return b.addedIndex - a.addedIndex;
          if (!a.receipt.date) return -1;
          if (!b.receipt.date) return 1;
          const dateOrder = b.receipt.date.localeCompare(a.receipt.date);
          return dateOrder || b.addedIndex - a.addedIndex;
        })
        .map(({ receipt }) => receipt),
    [receipts],
  );
  const tripTotal = receipts.reduce((sum, receipt) => sum + receipt.totalCents, 0);
  const summary = useMemo(() => tripSettlement(receipts, people, settlementPayments), [receipts, people, settlementPayments]);
  const peopleTotals = useMemo(() => tripPeopleTotals(receipts, people), [receipts, people]);
  const allPeopleShares = peopleTotals.share;
  const personItemCount = orderedReceipts.reduce(
    (count, receipt) => count + receipt.items.filter(
      (item) => !item.deleted && allocateCents(item)[selectedPerson] > 0,
    ).length,
    0,
  );
  const selected = receipts.find((receipt) => receipt.id === selectedId) ?? receipts[0];
  const menuReceipt = receiptMenu
    ? receipts.find((receipt) => receipt.id === receiptMenu.receiptId)
    : undefined;
  const viewingImageReceipt = viewingImageReceiptId
    ? receipts.find((receipt) => receipt.id === viewingImageReceiptId)
    : undefined;

  const navigate = (target: NavigationTarget, replace = false, section = homeSection) => {
    const url = new URL(window.location.href);
    url.search = navigationSearch(target, trip.id);
    if (section !== "home") url.searchParams.set("section", section);
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
    setExpandedItem(null);
    if (target.view === "receipt") {
      setSelectedId(target.receiptId);
    } else if (target.view === "person") {
      setSelectedPerson(target.person);
    }
    setView(target.view);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const openSection = (section: TripSection) => {
    if (view !== "home" || section !== homeSection) navigate({ view: "home" }, false, section);
    setHomeSection(section);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const navigateHome = () => openSection("home");
  const navigateReceipt = (receiptId: string) => navigate({ view: "receipt", receiptId });
  const navigatePerson = (person: Person) => navigate({ view: "person", person });

  const loadLatestConflict = () => {
    if (!conflictSnapshot) return;
    tripSync.loadRemoteConflictVersion();
    if (!conflictSnapshot.receipts.some((receipt) => receipt.id === selectedId)) {
      if (conflictSnapshot.receipts.length) navigateReceipt(conflictSnapshot.receipts[0].id);
      else navigateHome();
    }
  };

  const overwriteConflict = () => {
    if (!conflictSnapshot) return;
    tripSync.keepLocalConflictVersion();
  };

  const recordSettlementPayment = (to: Person, cents: number, key = "manual") => {
    if (!currentUser || to === currentUser.person || !Number.isSafeInteger(cents) || cents <= 0) {
      return Promise.resolve(false);
    }
    setSettlementUpdatingKey(key);
    tripSync.reportSyncPending();
    let recorded = false;
    return tripSync.enqueueMutation(async () => {
      try {
        const response = await fetch(`/api/settlements?tripId=${encodeURIComponent(trip.id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ to, cents }),
        });
        const result = (await response.json()) as {
          error?: string;
          revision?: number;
          settlementPayments?: SettlementPayment[];
        };
        if (!response.ok || !Number.isSafeInteger(result.revision) || !Array.isArray(result.settlementPayments)) {
          throw new Error(result.error || "The payment status could not be saved.");
        }
        tripSync.applySettlementResult(result.revision!, result.settlementPayments);
        recorded = true;
      } catch (error) {
        tripSync.reportSyncError(error instanceof Error ? error.message : "The payment could not be recorded.");
      } finally {
        setSettlementUpdatingKey(null);
      }
    }).then(() => recorded);
  };

  const deleteSettlementPayment = (payment: SettlementPayment) => {
    if (!currentUser || payment.from !== currentUser.person) return Promise.resolve(false);
    const key = `payment-${payment.id}`;
    setSettlementUpdatingKey(key);
    tripSync.reportSyncPending();
    let deleted = false;
    return tripSync.enqueueMutation(async () => {
      try {
        const response = await fetch(`/api/settlements?tripId=${encodeURIComponent(trip.id)}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: payment.id }),
        });
        const result = (await response.json()) as {
          error?: string;
          revision?: number;
          settlementPayments?: SettlementPayment[];
        };
        if (!response.ok || !Number.isSafeInteger(result.revision) || !Array.isArray(result.settlementPayments)) {
          throw new Error(result.error || "The recorded payment could not be removed.");
        }
        tripSync.applySettlementResult(result.revision!, result.settlementPayments);
        deleted = true;
      } catch (error) {
        tripSync.reportSyncError(error instanceof Error ? error.message : "The recorded payment could not be removed.");
      } finally {
        setSettlementUpdatingKey(null);
      }
    }).then(() => deleted);
  };

  const updateReceipt = (patch: Partial<Receipt>) => {
    if (!selected || selected.locked) return;
    setReceipts((current) =>
      current.map((receipt) => (receipt.id === selected.id ? { ...receipt, ...patch } : receipt)),
    );
  };

  const setReceiptLocked = (receiptId: string, locked: boolean) => {
    setReceipts((current) => current.map((receipt) =>
      receipt.id === receiptId ? { ...receipt, locked } : receipt,
    ));
    setReceiptMenu(null);
  };

  const categorize = async (item: Item, category?: ItemCategory) => {
    const name = [...new Set([item.english, item.original].filter(Boolean))].join(" / ").trim();
    if (!selected || selected.locked || !name) return;
    const receiptId = selected.id;
    window.clearTimeout(classificationTimers.current.get(item.id));
    classificationTimers.current.delete(item.id);
    const request = Symbol();
    categoryRequests.current.set(item.id, request);
    try {
      const result = await api<{ category: ItemCategory | null; emoji?: string | null; included: Person[] }>(
        "/api/receipts/category?tripId=" + encodeURIComponent(trip.id), "POST", { name, category, suggestEmoji: !category && item.emoji === undefined });
      if ((!result.category && !result.emoji) || categoryRequests.current.get(item.id) !== request) return;
      const chosen = result.category;
      setReceipts(current => current.map(receipt => {
        if (receipt.id !== receiptId || receipt.locked) return receipt;
        return { ...receipt, items: receipt.items.map(line => {
          if (line.id !== item.id || line.deleted || line.english !== item.english || line.original !== item.original) return line;
          const useDefault = line.useCategoryDefaults && line.mode === "equal";
          return { ...line,
            ...(chosen ? { category: chosen, included: useDefault ? result.included : line.included } : {}),
            ...(result.emoji && line.emoji === undefined ? { emoji: result.emoji } : {}),
          };
        }) };
      }));
    } catch (error) {
      if (category) throw error;
      // Automatic suggestions are optional. The existing split remains editable.
    } finally {
      if (categoryRequests.current.get(item.id) === request) categoryRequests.current.delete(item.id);
    }
  };

  const updateItem = (itemId: string, patch: Partial<Item>) => {
    if (!selected) return;
    if (patch.english !== undefined || patch.original !== undefined) {
      const item = selected.items.find(line => line.id === itemId);
      window.clearTimeout(classificationTimers.current.get(itemId));
      categoryRequests.current.delete(itemId);
      if (item && viewer?.ai?.choices) {
        const renamed = { ...item, ...patch };
        classificationTimers.current.set(itemId, window.setTimeout(() => {
          classificationTimers.current.delete(itemId);
          void categorize(renamed);
        }, 800));
      }
    }
    if (patch.included || patch.mode || patch.percentages || patch.units) patch = { ...patch, useCategoryDefaults: undefined };
    setReceipts(current => current.map(receipt => receipt.id !== selected.id || receipt.locked ? receipt :
      { ...receipt, items: receipt.items.map(item => item.id === itemId ? { ...item, ...patch } : item) }));
  };

  const unitLocksFor = (item: Item) => {
    const stored = unitLocksRef.current[item.id] ?? [];
    if (stored.length || unitAllocationsAreAutomatic(item)) return stored;
    return item.mode === "units" ? [...item.included] : [];
  };

  const togglePerson = (item: Item, person: Person) => {
    const isIncluded = item.included.includes(person);
    const included = isIncluded
      ? item.included.filter((entry) => entry !== person)
      : people.filter((entry) => [...item.included, person].includes(entry));
    const percentages = { ...item.percentages };
    let units = { ...item.units };
    if (isIncluded) percentages[person] = 0;
    if (isIncluded) units[person] = 0;
    percentageLocksRef.current[item.id] = [];
    if (item.mode === "units") {
      const locked = unitLocksFor(item).filter((entry) => entry !== person && included.includes(entry));
      unitLocksRef.current[item.id] = locked;
      units = redistributeUnitCounts(included, units, item.quantity, locked, people);
    }
    updateItem(item.id, {
      included,
      percentages,
      units,
    });
  };

  const setSplitMode = (item: Item, mode: SplitMode) => {
    percentageLocksRef.current[item.id] = [];
    unitLocksRef.current[item.id] = [];
    if (mode === "units") {
      updateItem(item.id, {
        mode,
        units: distributeWholeUnits(item.quantity, item.included, people),
      });
    } else if (mode === "custom") {
      const each = item.included.length ? 100 / item.included.length : 0;
      const percentages = blankPersonValues(people);
      item.included.forEach((person) => (percentages[person] = Number(each.toFixed(2))));
      if (item.included.length) {
        const sum = item.included.reduce((total, person) => total + percentages[person], 0);
        percentages[item.included[0]] = Number((percentages[item.included[0]] + 100 - sum).toFixed(2));
      }
      updateItem(item.id, { mode, percentages });
    } else {
      updateItem(item.id, { mode });
    }
  };

  const normalizeCustom = (item: Item) => {
    if (!item.included.length) return;
    percentageLocksRef.current[item.id] = [];
    const percentages = { ...item.percentages };
    const total = item.included.reduce((sum, person) => sum + Math.max(0, percentages[person] || 0), 0);
    if (!total) {
      const each = 100 / item.included.length;
      item.included.forEach((person) => (percentages[person] = Number(each.toFixed(2))));
    } else {
      item.included.forEach(
        (person) => (percentages[person] = Number(((Math.max(0, percentages[person]) / total) * 100).toFixed(2))),
      );
    }
    const sum = item.included.reduce((value, person) => value + percentages[person], 0);
    percentages[item.included[0]] = Number((percentages[item.included[0]] + 100 - sum).toFixed(2));
    updateItem(item.id, { percentages });
  };

  const updatePercentage = (item: Item, person: Person, percentage: number) => {
    const locked = new Set(percentageLocksRef.current[item.id] ?? []);
    locked.add(person);
    percentageLocksRef.current[item.id] = [...locked];
    updateItem(item.id, {
      percentages: rebalancePercentages(
        item.included,
        item.percentages,
        person,
        percentage,
        percentageLocksRef.current[item.id],
      ),
    });
  };

  const updateUnits = (item: Item, person: Person, units: number) => {
    const locked = new Set(unitLocksFor(item));
    locked.add(person);
    unitLocksRef.current[item.id] = [...locked];
    updateItem(item.id, {
      units: rebalanceUnitCounts(
        item.included,
        item.units,
        item.quantity,
        person,
        units,
        unitLocksRef.current[item.id],
        people,
      ),
    });
  };

  const updateItemQuantity = (item: Item, quantity: number) => {
    const locked = unitLocksFor(item);
    updateItem(item.id, {
      quantity,
      totalCents: Math.round(quantity * item.unitCents),
      ...(item.mode === "units" ? { units: redistributeUnitCounts(item.included, item.units, quantity, locked, people) } : {}),
    });
  };

  const addReceipt = () => {
    const id = uid();
    const receipt: Receipt = {
      id,
      merchant: "New receipt",
      emoji: DEFAULT_RECEIPT_EMOJI,
      date: new Date().toISOString().slice(0, 10),
      payer: currentUser && people.includes(currentUser.person) ? currentUser.person : people[0] ?? null,
      totalCents: 0,
      note: "",
      needsReview: false,
      items: [],
    };
    setReceipts((current) => [...current, receipt]);
    navigateReceipt(id);
  };

  // Retire each placeholder once the synced receipt takes its place in the ledger.
  const pendingImportRows = importRows.filter(row => !row.receiptId || !receipts.some(receipt => receipt.id === row.receiptId));
  if (pendingImportRows.length !== importRows.length) setImportRows(pendingImportRows);

  async function importReceiptImages(files: File[]) {
    const jobs = files.map(file => ({ id: uid(), file }));
    setImportRows(current => [...jobs.map(({ id, file }) => ({ id, name: file.name, state: "queued" as const })), ...current]);
    let remaining = scanUsage?.remaining;
    for (const { id, file } of jobs) {
      function update(change: Partial<ReceiptImportRow>) {
        setImportRows(rows => rows.map(row => row.id === id ? { ...row, ...change } : row));
      }
      try {
        if (remaining === 0) throw new Error("Daily scan limit reached.");
        update({ state: "processing" });
        const prepared = await prepareReceiptImage(file);
        const body = new FormData();
        body.append("image", prepared, prepared.name);
        body.append("save", "1");
        const response = await fetch(`/api/receipts/import?tripId=${encodeURIComponent(trip.id)}`, { method: "POST", body });
        const result = await readReceiptUploadResponse(response) as { receipt?: Receipt; error?: string; scanUsage?: ScanUsage };
        if (result.scanUsage) {
          setScanUsage(result.scanUsage);
          remaining = result.scanUsage.remaining;
        }
        if (!response.ok || !result.receipt) throw new Error(result.error || "Could not import this photo.");
        update({ receiptId: result.receipt.id });
      } catch (error) {
        update({ state: "failed", error: error instanceof Error ? error.message : "Could not import this photo." });
      }
    }
  }

  const chooseReceiptImage = (receiptId: string) => {
    if (receipts.find((receipt) => receipt.id === receiptId)?.locked) return;
    attachmentTargetRef.current = receiptId;
    setImageError(null);
    attachmentFileInputRef.current?.click();
  };

  const attachReceiptImage = async (file: File | undefined) => {
    const receiptId = attachmentTargetRef.current;
    if (
      !file ||
      !receiptId ||
      imageUploadReceiptId ||
      tripSync.getCurrentReceipt(receiptId)?.locked
    ) return;
    setImageError(null);
    setImageUploadReceiptId(receiptId);
    try {
      const prepared = await prepareReceiptImage(file);
      const body = new FormData();
      body.append("image", prepared, prepared.name);
      const response = await fetch(`/api/receipts/${encodeURIComponent(receiptId)}/image?tripId=${encodeURIComponent(trip.id)}`, {
        method: "POST",
        body,
      });
      const result = await readReceiptUploadResponse(response) as {
        error?: string;
        image?: Receipt["image"];
        revision?: number;
        lastChangedAt?: string;
        lastChangedBy?: Person | null;
      };
      if (!response.ok || !result.image || !Number.isSafeInteger(result.revision)) {
        throw new Error(result.error || "The receipt image could not be attached.");
      }
      tripSync.acceptServerRevision(result.revision!);
      setReceipts((current) => current.map((receipt) =>
        receipt.id === receiptId
          ? {
              ...receipt,
              image: result.image,
              lastChangedAt: result.lastChangedAt ?? receipt.lastChangedAt,
              lastChangedBy: result.lastChangedBy !== undefined
                ? result.lastChangedBy
                : receipt.lastChangedBy,
            }
          : receipt,
      ));
      setImageViewerError(false);
      setViewingImageReceiptId(receiptId);
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "The receipt image could not be attached.");
    } finally {
      setImageUploadReceiptId(null);
      attachmentTargetRef.current = null;
      if (attachmentFileInputRef.current) attachmentFileInputRef.current.value = "";
    }
  };

  const requestReceiptImageRemoval = (receiptId: string) => {
    const receipt = receipts.find((entry) => entry.id === receiptId);
    if (!receipt?.image || receipt.locked || imageUploadReceiptId) return;
    setReceiptMenu(null);
    setDeleteConfirmation({
      kind: "image",
      receiptId,
      name: receipt.image.fileName,
    });
  };

  const removeReceiptImageNow = async (receiptId: string) => {
    const receipt = tripSync.getCurrentReceipt(receiptId);
    if (!receipt?.image || receipt.locked || imageUploadReceiptId) return;
    setImageError(null);
    setImageUploadReceiptId(receiptId);
    try {
      const response = await fetch(`/api/receipts/${encodeURIComponent(receiptId)}/image?tripId=${encodeURIComponent(trip.id)}`, {
        method: "DELETE",
      });
      const result = await response.json() as {
        deleted?: boolean;
        error?: string;
        revision?: number;
        lastChangedAt?: string;
        lastChangedBy?: Person | null;
      };
      if (!response.ok || !result.deleted || !Number.isSafeInteger(result.revision)) {
        throw new Error(result.error || "The receipt image could not be removed.");
      }
      tripSync.acceptServerRevision(result.revision!);
      setReceipts((current) => current.map((entry) => {
        if (entry.id !== receiptId) return entry;
        const { image: _removedImage, ...withoutImage } = entry;
        void _removedImage;
        return {
          ...withoutImage,
          lastChangedAt: result.lastChangedAt ?? entry.lastChangedAt,
          lastChangedBy: result.lastChangedBy !== undefined
            ? result.lastChangedBy
            : entry.lastChangedBy,
        };
      }));
      setViewingImageReceiptId(null);
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "The receipt image could not be removed.");
    } finally {
      setImageUploadReceiptId(null);
    }
  };

  const addItem = () => {
    if (!selected) return;
    const id = uid();
    updateReceipt({
      items: [
        ...selected.items,
        { ...equalItem(id, "", "", 0, [...people], 1, 0, people), useCategoryDefaults: true },
      ],
    });
    newItemToScrollRef.current = id;
    setExpandedItem(id);
  };

  const removeItemNow = (itemId: string) => {
    if (!selected) return;
    delete percentageLocksRef.current[itemId];
    delete unitLocksRef.current[itemId];
    updateReceipt({
      items: selected.items.map((item) => item.id === itemId ? { ...item, deleted: true } : item),
    });
    if (expandedItem === itemId) setExpandedItem(null);
  };

  const restoreItem = (itemId: string) => {
    if (!selected || selected.locked) return;
    updateReceipt({
      items: selected.items.map((item) => item.id === itemId ? { ...item, deleted: false } : item),
    });
    newItemToScrollRef.current = itemId;
    setExpandedItem(itemId);
  };

  const requestItemRemoval = (itemId: string) => {
    if (!selected || selected.locked) return;
    const item = selected.items.find((entry) => entry.id === itemId);
    if (!item) return;
    setDeleteConfirmation({
      kind: "item",
      receiptId: selected.id,
      itemId,
      name: item.english || item.original || "Unnamed item",
      cents: item.totalCents,
    });
  };

  const deleteReceiptNow = (receiptId: string) => {
    const receipt = receipts.find((entry) => entry.id === receiptId);
    if (!receipt || receipt.locked || receipts.length <= 1) return;

    const next = receipts.filter((entry) => entry.id !== receiptId);
    setReceipts(next);
    tripSync.recordDeletedReceipt(receiptId);
    if (selectedId === receiptId) {
      navigateHome();
    }
    setReceiptMenu(null);
  };

  const requestReceiptDeletion = (receiptId: string) => {
    const receipt = receipts.find((entry) => entry.id === receiptId);
    if (!receipt || receipt.locked || receipts.length <= 1) return;
    setReceiptMenu(null);
    setDeleteConfirmation({
      kind: "receipt",
      receiptId,
      name: receipt.merchant || "Untitled receipt",
      cents: receipt.totalCents,
    });
  };

  const confirmDeletion = () => {
    if (!deleteConfirmation) return;
    if (deleteConfirmation.kind === "item") {
      if (selected?.id === deleteConfirmation.receiptId) removeItemNow(deleteConfirmation.itemId);
    } else if (deleteConfirmation.kind === "receipt") {
      deleteReceiptNow(deleteConfirmation.receiptId);
    } else {
      void removeReceiptImageNow(deleteConfirmation.receiptId);
    }
    setDeleteConfirmation(null);
  };

  const receiptReturnLabel = homeSection === "receipts" ? "Receipts" : homeSection === "settle" ? "Settle up" : "Trip home";
  if (!hydrated && !start) return <main className="app-shell postcard-shell" aria-busy="true">
    <NavigationHeader trip={trip} profile={viewer?.profile} onTripHome={navigateHome} />
    <section className="workspace travel-content" aria-label="Loading trip" />
  </main>;

  if (!selected && syncStatus === "offline") {
    return (
      <main className="loading-state">
        <div className="brand-mark">S</div>
        <strong>Shared data is unavailable</strong>
        <span>
          The database could not be reached and this browser has no recovery copy.
        </span>
      </main>
    );
  }

  return (
    <main className="app-shell postcard-shell" inert={!hydrated} aria-busy={!hydrated}>
      {imageError && (
        <div className="receipt-import-error receipt-image-error" role="alert">
          <div><strong>Receipt image could not be saved</strong><span>{imageError}</span></div>
          <button aria-label="Dismiss image error" onClick={() => setImageError(null)} type="button">×</button>
        </div>
      )}
      <input
        accept="image/*"
        aria-label="Attach image to receipt"
        className="receipt-attachment-input"
        onChange={(event) => void attachReceiptImage(event.target.files?.[0])}
        ref={attachmentFileInputRef}
        tabIndex={-1}
        type="file"
      />
      <NavigationHeader trip={trip} profile={viewer?.profile} onTripHome={navigateHome} />
      <section className="workspace travel-content">
        {view === "home" ? <>
          <TripPostcard trip={trip} icon={<TripEmoji trip={trip} onChange={onTripEmoji} />} portraits={<div className="trip-portraits" role="group" aria-label="Travellers">
            {people.slice(0, 5).map(person => <span key={person}><Avatar profile={memberProfile(profiles, person)} size={24} /></span>)}
          </div>} />
          <nav className="trip-tabbar" aria-label="Trip sections">
            {([["home", "Home"], ["receipts", "Receipts"], ["settle", "Settle up"]] as const)
              .map(([id, label]) => <button key={id} type="button" aria-pressed={homeSection === id}
                onClick={() => openSection(id)}>{label}</button>)}
          </nav>
        </> : view === "person" ? <nav className="trip-breadcrumb" aria-label="Trip navigation">
          <button type="button" onClick={() => openSection(homeSection)} aria-label={"Back to " + trip.name}><LineIcon name="back" color="currentColor" size={18} />{trip.name}</button>
        </nav> : null}
        {syncStatus === "conflict" && (
          <div className="sync-banner conflict" role="alert">
            <div>
              <strong>Someone else changed the same receipt</strong>
              <span>{syncMessage} Other receipts are preserved; choose which version of this receipt to keep.</span>
            </div>
            <div className="sync-banner-actions">
              <button onClick={loadLatestConflict} type="button">Use their version</button>
              <button className="primary" onClick={overwriteConflict} type="button">Keep my version</button>
            </div>
          </div>
        )}
        {syncStatus === "error" && syncMessage && (
          <div className="sync-banner error" role="alert">
            <div><strong>Draft not saved</strong><span>{syncMessage}</span></div>
          </div>
        )}
        {view !== "home" && (
          <header className={view === "receipt" ? "topbar receipt-toolbar" : "topbar"}>
          {view === "receipt" && <nav className="trip-breadcrumb" aria-label="Trip navigation">
            <button type="button" aria-label={`Back to ${receiptReturnLabel} in ${trip.name}`} onClick={() => openSection(homeSection)}><LineIcon name="back" color="currentColor" size={21} /><span>{receiptReturnLabel}</span></button>
          </nav>}
          {view === "person" ? (
            <div className="receipt-heading person-heading">
              <div>
                <h1>{memberProfile(profiles, selectedPerson).displayName}&apos;s spending</h1>
                <small>{personItemCount} items · {money(allPeopleShares[selectedPerson])} total</small>
              </div>
            </div>
          ) : selected ? (
            <div className="receipt-heading receipt-heading-visually-hidden">
              <h1 className="receipt-screen-reader-title">{selected.merchant || "Untitled receipt"}</h1>
            </div>
          ) : null}
          {view === "receipt" && selected && <div className="receipt-header-actions">
              <button type="button" aria-label={selected.image ? "View receipt image" : "Attach receipt image"}
                disabled={!selected.image && (selected.locked || imageUploadReceiptId === selected.id)}
                onClick={() => {
                  if (selected.image) {
                    setImageViewerError(false);
                    setViewingImageReceiptId(selected.id);
                  } else {
                    chooseReceiptImage(selected.id);
                  }
                }}>
                <LineIcon name="image" color="currentColor" size={18} />
                <span>{selected.image ? "View image" : imageUploadReceiptId === selected.id ? "Attaching…" : "Attach image"}</span>
              </button>
              <button type="button" aria-label={selected.locked ? "Unlock receipt" : "Lock receipt"}
                onClick={() => setReceiptLocked(selected.id, !selected.locked)}>
                <LineIcon name={selected.locked ? "unlock" : "lock"} color="currentColor" size={18} />
                <span>{selected.locked ? "Unlock" : "Lock"}</span>
              </button>
              <button type="button" className="receipt-danger" aria-label="Delete receipt" disabled={Boolean(selected.locked) || receipts.length <= 1}
                onClick={() => requestReceiptDeletion(selected.id)}><LineIcon name="trash" color="currentColor" size={18} /><span>Delete</span></button>
          </div>}
          </header>
        )}

        {view === "receipt" && selected && !selected.locked && emojiReceiptId === selected.id &&
          <ItemEmojiPicker value={selected.emoji ?? undefined} onChange={emoji => updateReceipt({ emoji: emoji ?? null })} onClose={() => setEmojiReceiptId(null)} />}
        {view === "home" ? (
          <div className="trip-section">
            {homeSection === "receipts" && <TripReceiptList profiles={profiles} importRows={importRows} onAddReceipt={addReceipt}
                onImportFiles={files => void importReceiptImages(files)}
                onDismissImport={id => setImportRows(rows => rows.filter(row => row.id !== id))} onOpenReceipt={navigateReceipt}
                onOpenReceiptMenu={(receiptId, x, y) => setReceiptMenu(current => current?.receiptId === receiptId ? null : { receiptId, x, y })}
                openMenuReceiptId={receiptMenu?.receiptId ?? null} orderedReceipts={orderedReceipts}
                canScan={Boolean(viewer?.ai?.scans)} scanUsage={scanUsage} />}
            {homeSection === "settle" && <SettlementPanel profiles={profiles} summary={summary} onOpenReceipt={navigateReceipt}
              currentPerson={currentUser?.person ?? null}
              onRecordPayment={recordSettlementPayment}
              onDeletePayment={deleteSettlementPayment}
              payments={settlementPayments}
              updatingKey={settlementUpdatingKey}
              people={people}
            />}
            {homeSection === "home" && <div className="home-sections">
            <div className="trip-grid">
              {currentUser ? <PersonalBalance person={currentUser.person} profiles={profiles} summary={summary} onOpen={() => openSection("settle")} />
                : <aside className="balance-slip" aria-label="Trip total"><h2>Trip total</h2><strong>{money(tripTotal)}</strong>
                  <button type="button" onClick={() => openSection("settle")}>View settlement</button></aside>}
              <section className="receipt-ledger recent-receipts"><div className="ledger-heading"><h2>Recent receipts</h2>
                <button className="text-action" type="button" onClick={() => openSection("receipts")}>All receipts ({receipts.length})</button></div>
                {orderedReceipts.slice(0, 3).map(receipt => <div key={receipt.id} className="ledger-row">
                  <button type="button" className="ledger-open" onClick={() => navigateReceipt(receipt.id)}><ReceiptRow receipt={receipt} profiles={profiles} /></button></div>)}
                {!receipts.length && <button className="ledger-add" type="button" onClick={addReceipt}>+ Add first receipt</button>}
              </section>
            </div>
              <SpendingChart profiles={profiles} onSelectPerson={navigatePerson} people={people} shares={allPeopleShares} tripId={trip.id} tripTotal={tripTotal}>
              {summary.unfinished.length > 0 && <p>Balances use {summary.includedCount} of {summary.receiptCount} receipts. <button className="text-action" type="button" onClick={() => openSection("settle")}>See excluded receipts</button></p>}
              <div className="calculation-ledger">
                {people.map(person => {
                  const repayments = settlementPayments.reduce((net, payment) => net +
                    (payment.from === person ? payment.cents : 0) - (payment.to === person ? payment.cents : 0), 0);
                  const net = summary.remaining[person];
                  return <article className="calculation-entry" key={person} style={{ borderInlineStartColor: colorForPerson(person) }}>
                    <button className="calculation-person" type="button" onClick={() => navigatePerson(person)}>
                      <Avatar profile={memberProfile(profiles, person)} size={30} />{memberProfile(profiles, person).displayName}
                    </button>
                    <dl><div><dt>Paid</dt><dd>{money(summary.totals.paid[person])}</dd></div>
                      <div><dt>Share</dt><dd>{money(summary.totals.share[person])}</dd></div>
                      <div><dt>Net repayments</dt><dd>{money(repayments)}</dd></div>
                      <div><dt>{net < 0 ? "Owes" : net > 0 ? "Gets back" : "Settled"}</dt><dd>{money(Math.abs(net))}</dd></div></dl>
                  </article>;
                })}
              </div>
              </SpendingChart>
            {viewer?.showShoppingList && <ShoppingListCard tripId={trip.id} profiles={profiles} currentPerson={currentUser?.person ?? null} />}
            </div>}
          </div>
        ) : view === "person" ? (
          <PersonBreakdown
            onOpenReceipt={navigateReceipt}
            person={selectedPerson}
            receipts={orderedReceipts}
          />
        ) : selected ? (
        <ReceiptEditor
          emojiControl={<button className="receipt-emoji-button" type="button" aria-label={selected.locked ? "Receipt emoji" : "Change receipt emoji"} aria-disabled={Boolean(selected.locked)}
                data-icon-hint={[selected.merchant || "Untitled receipt", receiptLastChanged(selected)].filter(Boolean).join(" · ")}
                onClick={() => { if (!selected.locked) setEmojiReceiptId(selected.id); }}>
                {selected.emoji || <LineIcon name="face" color="currentColor" size={18} />}
              </button>}
          profiles={profiles}
          expandedItem={expandedItem}
          onAddItem={addItem}
          onNormalizeCustom={normalizeCustom}
          onRequestItemRemoval={requestItemRemoval}
          onRestoreItem={restoreItem}
          onSetExpandedItem={setExpandedItem}
          onSetSplitMode={setSplitMode}
          onTogglePerson={togglePerson}
          canClassify={Boolean(viewer?.ai?.choices)} onCategorize={categorize}
          onUpdateItem={updateItem}
          onUpdateItemQuantity={updateItemQuantity}
          onUpdatePercentage={updatePercentage}
          onUpdateReceipt={updateReceipt}
          onUpdateUnits={updateUnits}
          receipt={selected}
          people={people}
        />
        ) : null}
      </section>
      {receiptMenu && menuReceipt && (
        <div
          ref={receiptMenuRef}
          className="receipt-context-menu"
          role="menu"
          tabIndex={-1}
          aria-label={`${menuReceipt.merchant} actions`}
          style={{ left: receiptMenu.x, top: receiptMenu.y }}
        >
          <button
            onClick={() => setReceiptLocked(menuReceipt.id, !menuReceipt.locked)}
            role="menuitem"
            type="button"
          >
            <LineIcon name={menuReceipt.locked ? "unlock" : "lock"} color="currentColor" size={17} />
            {menuReceipt.locked ? "Unlock receipt" : "Lock receipt"}
          </button>
          <button
            disabled={Boolean(menuReceipt.locked && !menuReceipt.image)}
            onClick={() => {
              setReceiptMenu(null);
              if (menuReceipt.image) {
                setImageViewerError(false);
                setViewingImageReceiptId(menuReceipt.id);
              } else {
                chooseReceiptImage(menuReceipt.id);
              }
            }}
            role="menuitem"
            type="button"
          >
            <LineIcon name="image" size={17} color="currentColor" /> {menuReceipt.image ? "View receipt image" : "Attach receipt image"}
          </button>
          {menuReceipt.image && (
            <button
              disabled={Boolean(menuReceipt.locked) || imageUploadReceiptId === menuReceipt.id}
              onClick={() => requestReceiptImageRemoval(menuReceipt.id)}
              role="menuitem"
              type="button"
            >
              <LineIcon name="trash" size={17} color="currentColor" /> Remove receipt image
            </button>
          )}
          <button className="danger" disabled={Boolean(menuReceipt.locked) || receipts.length <= 1} onClick={() => requestReceiptDeletion(menuReceipt.id)} role="menuitem" type="button">
            <LineIcon name="trash" size={17} color="currentColor" /> Delete receipt
          </button>
        </div>
      )}
      {deleteConfirmation && (
        <div
          className="confirmation-backdrop"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setDeleteConfirmation(null);
          }}
          role="presentation"
        >
          <section
            aria-describedby="delete-confirmation-description"
            aria-labelledby="delete-confirmation-title"
            aria-modal="true"
            className="confirmation-dialog"
            ref={deleteDialogRef}
            role="dialog"
          >
            <span className="confirmation-icon" aria-hidden="true">×</span>
            <div className="confirmation-copy">
              <h2 id="delete-confirmation-title">
                {deleteConfirmation.kind === "item" ? "Remove this item?" : deleteConfirmation.kind === "image" ? "Remove this receipt image?" : "Delete this receipt?"}
              </h2>
              <p id="delete-confirmation-description">
                <strong>{deleteConfirmation.name}{deleteConfirmation.kind === "image" ? "" : ` · ${money(deleteConfirmation.cents)}`}</strong>
                {deleteConfirmation.kind === "item"
                  ? "This item will move to Deleted items and stop affecting the receipt. You can restore it anytime."
                  : deleteConfirmation.kind === "image"
                    ? "This permanently removes the stored image. The receipt and its split remain unchanged."
                  : "This permanently removes the receipt and every item inside it."}
              </p>
            </div>
            <div className="confirmation-actions">
              <button
                className="button secondary"
                onClick={() => setDeleteConfirmation(null)}
                ref={deleteCancelButtonRef}
                type="button"
              >
                Cancel
              </button>
              <button className="confirmation-danger" onClick={confirmDeletion} type="button">
                {deleteConfirmation.kind === "item" ? "Move to deleted" : deleteConfirmation.kind === "image" ? "Remove image" : "Delete receipt"}
              </button>
            </div>
          </section>
        </div>
      )}
      {viewingImageReceipt?.image && (
        <div
          className="receipt-image-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setViewingImageReceiptId(null);
          }}
          role="presentation"
        >
          <section
            aria-label={`${viewingImageReceipt.merchant || "Receipt"} image`}
            aria-modal="true"
            className="receipt-image-dialog"
            role="dialog"
          >
            <header>
              <div>
                <strong>{viewingImageReceipt.merchant || "Receipt image"}</strong>
                <small>{viewingImageReceipt.image.fileName}</small>
              </div>
              <button
                aria-label="Close receipt image"
                onClick={() => setViewingImageReceiptId(null)}
                type="button"
              >
                ×
              </button>
            </header>
            <div className="receipt-image-stage">
              {imageViewerError ? (
                <div className="receipt-image-unavailable" role="alert">
                  <strong>The receipt image could not be loaded.</strong>
                  <span>Close this window and try opening it again.</span>
                </div>
              ) : (
                /* The viewer intentionally serves the original authenticated receipt image. */
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  alt={`Original receipt from ${viewingImageReceipt.merchant || "unknown merchant"}`}
                  onError={() => setImageViewerError(true)}
                  src={`/api/receipts/${encodeURIComponent(viewingImageReceipt.id)}/image?tripId=${encodeURIComponent(trip.id)}&v=${encodeURIComponent(viewingImageReceipt.image.updatedAt)}`}
                />
              )}
            </div>
            <footer>
              <span>{(viewingImageReceipt.image.size / 1_000_000).toFixed(1)} MB</span>
              <div className="receipt-image-dialog-actions">
                <button
                  className="button image-remove-button"
                  disabled={Boolean(viewingImageReceipt.locked) || imageUploadReceiptId === viewingImageReceipt.id}
                  onClick={() => requestReceiptImageRemoval(viewingImageReceipt.id)}
                  type="button"
                >
                  Remove image
                </button>
                <button
                  className="button secondary"
                  disabled={Boolean(viewingImageReceipt.locked) || imageUploadReceiptId === viewingImageReceipt.id}
                  onClick={() => chooseReceiptImage(viewingImageReceipt.id)}
                  type="button"
                >
                  {imageUploadReceiptId === viewingImageReceipt.id ? "Replacing…" : "Replace image"}
                </button>
              </div>
            </footer>
          </section>
        </div>
      )}
    </main>
  );
}
