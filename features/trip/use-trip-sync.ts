"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { type Person, type Receipt, type SettlementPayment } from "@/lib/model";
import { normalizeReceipts } from "@/lib/receipt-domain";
import { mergeReceiptSnapshots } from "@/lib/snapshot-merge";

export type SyncStatus = "loading" | "saved" | "saving" | "offline" | "error" | "conflict";
export type TripSnapshot = {
  revision: number;
  receipts: Receipt[];
  settlementPayments?: SettlementPayment[];
};

function tripAccessEnded(response: Response) {
  if (![401, 403, 404].includes(response.status)) return false;
  window.location.replace("/trips");
  return true;
}

function storageKeys(tripId: string) {
  return {
    draft: `splittrip-${tripId}-receipts`,
    base: `splittrip-${tripId}-server-receipts`,
    revision: `splittrip-${tripId}-server-revision`,
    deleted: `splittrip-${tripId}-deleted-receipts`,
  };
}

type UseTripSyncOptions = {
  endpoint?: string;
  initialReceipts?: Receipt[];
  initialSnapshot?: TripSnapshot;
  onInitialReceipts?: (receipts: Receipt[]) => void;
  tripId: string;
  people?: readonly Person[];
};

export type TripSyncController = {
  acceptServerRevision: (revision: number) => void;
  applySettlementResult: (revision: number, payments: SettlementPayment[]) => void;
  conflictSnapshot: TripSnapshot | null;
  currentDraftIsSaved: () => boolean;
  enqueueMutation: (operation: () => Promise<void>) => Promise<void>;
  getCurrentReceipt: (receiptId: string) => Receipt | undefined;
  hydrated: boolean;
  keepLocalConflictVersion: () => void;
  loadRemoteConflictVersion: () => void;
  recordDeletedReceipt: (receiptId: string) => void;
  receipts: Receipt[];
  reportSyncError: (message: string) => void;
  reportSyncPending: () => void;
  setReceipts: Dispatch<SetStateAction<Receipt[]>>;
  setSettlementPayments: Dispatch<SetStateAction<SettlementPayment[]>>;
  settlementPayments: SettlementPayment[];
  syncMessage: string | null;
  syncStatus: SyncStatus;
};

export function useTripSync({
  endpoint = "/api/receipts",
  initialReceipts = [],
  initialSnapshot,
  onInitialReceipts,
  tripId,
  people = [],
}: UseTripSyncOptions): TripSyncController {
  const keys = storageKeys(tripId);
  const [openingSnapshot] = useState(initialSnapshot);
  const [receipts, setReceipts] = useState<Receipt[]>(() => openingSnapshot ? normalizeReceipts(openingSnapshot.receipts, people) : initialReceipts);
  const [settlementPayments, setSettlementPayments] = useState<SettlementPayment[]>(openingSnapshot?.settlementPayments ?? []);
  const [hydrated, setHydrated] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("loading");
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [conflictSnapshot, setConflictSnapshot] = useState<TripSnapshot | null>(null);
  const revisionRef = useRef(0);
  const loadedRef = useRef(false);
  const lastSavedJsonRef = useRef<string | null>(null);
  const baseReceiptsRef = useRef<Receipt[]>([]);
  const receiptsRef = useRef<Receipt[]>(initialReceipts);
  const settlementPaymentsRef = useRef<SettlementPayment[]>([]);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const saveInFlightRef = useRef(false);
  const refreshInFlightRef = useRef(false);
  const onInitialReceiptsRef = useRef(onInitialReceipts);

  useEffect(() => {
    onInitialReceiptsRef.current = onInitialReceipts;
  }, [onInitialReceipts]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        let snapshot = openingSnapshot;
        if (!snapshot) {
          const response = await fetch(endpoint, { cache: "no-store" });
          if (cancelled) return;
          if (tripAccessEnded(response)) {
            cancelled = true;
            return;
          }
          if (!response.ok) throw new Error("The shared database is unavailable.");
          snapshot = await response.json() as TripSnapshot;
        }
        if (!Number.isSafeInteger(snapshot.revision) || !Array.isArray(snapshot.receipts)) {
          throw new Error("The shared database returned an invalid snapshot.");
        }
        if (cancelled) return;
        const cleanReceipts = normalizeReceipts(snapshot.receipts, people);
        const json = JSON.stringify(cleanReceipts);
        let displayedReceipts = cleanReceipts;
        let displayedJson = json;
        let initialConflict: TripSnapshot | null = null;
        try {
          const cachedDraftValue = window.localStorage.getItem(keys.draft);
          const cachedBaseValue = window.localStorage.getItem(keys.base);
          const cachedRevision = Number(window.localStorage.getItem(keys.revision));
          if (
            cachedDraftValue &&
            cachedBaseValue &&
            Number.isSafeInteger(cachedRevision) &&
            cachedRevision <= snapshot.revision &&
            cachedDraftValue !== cachedBaseValue
          ) {
            const cachedDraft = normalizeReceipts(JSON.parse(cachedDraftValue) as Receipt[], people);
            const cachedBase = normalizeReceipts(JSON.parse(cachedBaseValue) as Receipt[], people);
            if (Array.isArray(cachedDraft) && Array.isArray(cachedBase)) {
              const recovered = mergeReceiptSnapshots(cachedBase, cachedDraft, cleanReceipts);
              if (recovered.conflictIds.length) {
                displayedReceipts = cachedDraft;
                displayedJson = JSON.stringify(cachedDraft);
                initialConflict = {
                  revision: snapshot.revision,
                  receipts: cleanReceipts,
                  settlementPayments: snapshot.settlementPayments ?? [],
                };
              } else {
                displayedReceipts = recovered.receipts;
                displayedJson = JSON.stringify(recovered.receipts);
              }
            }
          }
        } catch {
          // Ignore an invalid recovery cache and use the authoritative snapshot.
        }
        revisionRef.current = snapshot.revision;
        lastSavedJsonRef.current = json;
        baseReceiptsRef.current = cleanReceipts;
        receiptsRef.current = displayedReceipts;
        settlementPaymentsRef.current = snapshot.settlementPayments ?? [];
        setReceipts(displayedReceipts);
        setSettlementPayments(snapshot.settlementPayments ?? []);
        onInitialReceiptsRef.current?.(displayedReceipts);
        window.localStorage.setItem(keys.draft, displayedJson);
        window.localStorage.setItem(keys.base, json);
        window.localStorage.setItem(keys.revision, String(snapshot.revision));
        setSyncMessage(initialConflict ? "The same receipt changed while this draft was offline." : null);
        setConflictSnapshot(initialConflict);
        setSyncStatus(initialConflict ? "conflict" : displayedJson === json ? "saved" : "saving");
      } catch {
        try {
          const saved = window.localStorage.getItem(keys.draft);
          if (saved) {
            const parsed = normalizeReceipts(JSON.parse(saved) as Receipt[], people);
            if (Array.isArray(parsed) && parsed.length && !cancelled) {
              const deletedIds = new Set<string>(
                JSON.parse(window.localStorage.getItem(keys.deleted) ?? "[]"),
              );
              const kept = parsed.filter((receipt) => !deletedIds.has(receipt.id));
              setReceipts(kept);
              receiptsRef.current = kept;
              onInitialReceiptsRef.current?.(kept);
            }
          }
        } catch {
          // Keep the empty initial state if both sources are unavailable.
        }
        if (!cancelled) {
          setSyncMessage("The shared database could not be reached.");
          setSyncStatus("offline");
        }
      } finally {
        if (!cancelled) {
          loadedRef.current = true;
          setHydrated(true);
        }
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [endpoint, openingSnapshot, keys.base, keys.deleted, keys.draft, keys.revision, people]);

  useEffect(() => { receiptsRef.current = receipts; }, [receipts]);
  useEffect(() => { settlementPaymentsRef.current = settlementPayments; }, [settlementPayments]);

  useEffect(() => {
    if (!hydrated || !loadedRef.current || conflictSnapshot) return;
    const receiptJson = JSON.stringify(receipts);
    window.localStorage.setItem(keys.draft, receiptJson);
    if (receiptJson === lastSavedJsonRef.current) return;

    const timer = window.setTimeout(() => {
      setSyncMessage(null);
      setSyncStatus("saving");
      saveChainRef.current = saveChainRef.current
        .then(async () => {
          const payload = receiptsRef.current;
          const payloadJson = JSON.stringify(payload);
          if (payloadJson === lastSavedJsonRef.current) return;
          const baseReceipts = baseReceiptsRef.current;
          saveInFlightRef.current = true;
          const response = await fetch(endpoint, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              expectedRevision: revisionRef.current,
              baseReceipts,
              receipts: payload,
            }),
          });
          if (tripAccessEnded(response)) return;
          if (response.status === 409) {
            const result = (await response.json()) as { snapshot?: TripSnapshot };
            if (result.snapshot && Number.isSafeInteger(result.snapshot.revision) && Array.isArray(result.snapshot.receipts)) {
              setConflictSnapshot({
                revision: result.snapshot.revision,
                receipts: normalizeReceipts(result.snapshot.receipts, people),
                settlementPayments: result.snapshot.settlementPayments ?? [],
              });
            }
            setSyncMessage("Another device saved a newer version of the trip.");
            setSyncStatus("conflict");
            saveInFlightRef.current = false;
            return;
          }
          if (!response.ok) {
            let message = "The current draft could not be saved.";
            try {
              const result = (await response.json()) as { error?: string };
              if (result.error) message = result.error;
            } catch {
              // Keep the fallback when the response is not JSON.
            }
            setSyncMessage(message);
            setSyncStatus("error");
            saveInFlightRef.current = false;
            return;
          }
          const result = (await response.json()) as TripSnapshot;
          const savedReceipts = normalizeReceipts(result.receipts ?? payload, people);
          const savedJson = JSON.stringify(savedReceipts);
          const currentDraft = receiptsRef.current;
          const integrated = mergeReceiptSnapshots(payload, currentDraft, savedReceipts);
          const nextReceipts = integrated.receipts;
          const nextJson = JSON.stringify(nextReceipts);
          revisionRef.current = result.revision;
          baseReceiptsRef.current = savedReceipts;
          lastSavedJsonRef.current = savedJson;
          receiptsRef.current = nextReceipts;
          settlementPaymentsRef.current = result.settlementPayments ?? settlementPaymentsRef.current;
          setSettlementPayments(result.settlementPayments ?? settlementPaymentsRef.current);
          if (nextJson !== JSON.stringify(currentDraft)) setReceipts(nextReceipts);
          window.localStorage.setItem(keys.draft, nextJson);
          window.localStorage.setItem(keys.base, savedJson);
          window.localStorage.setItem(keys.revision, String(result.revision));
          setSyncMessage(null);
          setConflictSnapshot(null);
          setSyncStatus(nextJson === savedJson ? "saved" : "saving");
          saveInFlightRef.current = false;
        })
        .catch(() => {
          saveInFlightRef.current = false;
          setSyncMessage("The shared database could not be reached. Your recovery copy is still on this device.");
          setSyncStatus("offline");
        });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [receipts, hydrated, conflictSnapshot, endpoint, keys.base, keys.draft, keys.revision, people]);

  useEffect(() => {
    if (!hydrated || conflictSnapshot) return;
    const refresh = async () => {
      if (refreshInFlightRef.current || saveInFlightRef.current) return;
      refreshInFlightRef.current = true;
      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        if (tripAccessEnded(response) || !response.ok || saveInFlightRef.current) return;
        const snapshot = (await response.json()) as TripSnapshot;
        if (!Number.isSafeInteger(snapshot.revision) || !Array.isArray(snapshot.receipts)) return;
        if (snapshot.revision <= revisionRef.current) return;

        const latest = normalizeReceipts(snapshot.receipts, people);
        const currentDraft = receiptsRef.current;
        const merged = mergeReceiptSnapshots(baseReceiptsRef.current, currentDraft, latest);
        if (merged.conflictIds.length) {
          settlementPaymentsRef.current = snapshot.settlementPayments ?? [];
          setSettlementPayments(snapshot.settlementPayments ?? []);
          setConflictSnapshot({
            revision: snapshot.revision,
            receipts: latest,
            settlementPayments: snapshot.settlementPayments ?? [],
          });
          setSyncMessage("The same receipt changed on another device.");
          setSyncStatus("conflict");
          return;
        }

        const latestJson = JSON.stringify(latest);
        const nextJson = JSON.stringify(merged.receipts);
        revisionRef.current = snapshot.revision;
        baseReceiptsRef.current = latest;
        lastSavedJsonRef.current = latestJson;
        receiptsRef.current = merged.receipts;
        settlementPaymentsRef.current = snapshot.settlementPayments ?? [];
        setReceipts(merged.receipts);
        setSettlementPayments(snapshot.settlementPayments ?? []);
        window.localStorage.setItem(keys.draft, nextJson);
        window.localStorage.setItem(keys.base, latestJson);
        window.localStorage.setItem(keys.revision, String(snapshot.revision));
        setSyncMessage(null);
        setSyncStatus(nextJson === latestJson ? "saved" : "saving");
      } catch {
        // Preserve the current draft; autosave reports connectivity failures.
      } finally {
        refreshInFlightRef.current = false;
      }
    };

    const interval = window.setInterval(() => void refresh(), 2_000);
    const handleFocus = () => void refresh();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [hydrated, conflictSnapshot, endpoint, keys.base, keys.draft, keys.revision, people]);

  const loadRemoteConflictVersion = () => {
    if (!conflictSnapshot) return;
    const latest = normalizeReceipts(conflictSnapshot.receipts, people);
    const json = JSON.stringify(latest);
    revisionRef.current = conflictSnapshot.revision;
    lastSavedJsonRef.current = json;
    baseReceiptsRef.current = latest;
    receiptsRef.current = latest;
    settlementPaymentsRef.current = conflictSnapshot.settlementPayments ?? [];
    setReceipts(latest);
    setSettlementPayments(conflictSnapshot.settlementPayments ?? []);
    setConflictSnapshot(null);
    setSyncMessage(null);
    setSyncStatus("saved");
    window.localStorage.setItem(keys.draft, json);
    window.localStorage.setItem(keys.base, json);
    window.localStorage.setItem(keys.revision, String(conflictSnapshot.revision));
  };

  const keepLocalConflictVersion = () => {
    if (!conflictSnapshot) return;
    const latest = normalizeReceipts(conflictSnapshot.receipts, people);
    const merged = mergeReceiptSnapshots(
      baseReceiptsRef.current,
      receiptsRef.current,
      latest,
      "local",
    ).receipts;
    const remoteJson = JSON.stringify(latest);
    const mergedJson = JSON.stringify(merged);
    revisionRef.current = conflictSnapshot.revision;
    baseReceiptsRef.current = latest;
    lastSavedJsonRef.current = remoteJson;
    receiptsRef.current = merged;
    settlementPaymentsRef.current = conflictSnapshot.settlementPayments ?? [];
    setReceipts(merged);
    setSettlementPayments(conflictSnapshot.settlementPayments ?? []);
    setConflictSnapshot(null);
    setSyncMessage(null);
    setSyncStatus(mergedJson === remoteJson ? "saved" : "saving");
    window.localStorage.setItem(keys.draft, mergedJson);
    window.localStorage.setItem(keys.base, remoteJson);
    window.localStorage.setItem(keys.revision, String(conflictSnapshot.revision));
  };

  const enqueueMutation = (operation: () => Promise<void>) => {
    const queued = saveChainRef.current.then(async () => {
      saveInFlightRef.current = true;
      try {
        await operation();
      } finally {
        saveInFlightRef.current = false;
      }
    });
    saveChainRef.current = queued.catch(() => undefined);
    return queued;
  };

  const acceptServerRevision = (revision: number) => {
    if (Number.isSafeInteger(revision) && revision >= revisionRef.current) {
      revisionRef.current = revision;
      window.localStorage.setItem(keys.revision, String(revision));
    }
  };

  const applySettlementResult = (revision: number, payments: SettlementPayment[]) => {
    if (revision < revisionRef.current) return;
    // A skipped revision may contain receipt edits. Let the next poll merge them.
    if (revision === revisionRef.current + 1) acceptServerRevision(revision);
    settlementPaymentsRef.current = payments;
    setSettlementPayments(payments);
    setSyncStatus(JSON.stringify(receiptsRef.current) === lastSavedJsonRef.current ? "saved" : "saving");
  };

  return {
    acceptServerRevision,
    applySettlementResult,
    conflictSnapshot,
    currentDraftIsSaved: () => JSON.stringify(receiptsRef.current) === lastSavedJsonRef.current,
    enqueueMutation,
    getCurrentReceipt: (receiptId) => receiptsRef.current.find((receipt) => receipt.id === receiptId),
    hydrated,
    keepLocalConflictVersion,
    loadRemoteConflictVersion,
    recordDeletedReceipt: (receiptId) => {
      const deletedIds = new Set<string>(
        JSON.parse(window.localStorage.getItem(keys.deleted) ?? "[]"),
      );
      deletedIds.add(receiptId);
      window.localStorage.setItem(keys.deleted, JSON.stringify([...deletedIds]));
    },
    receipts,
    reportSyncError: (message) => {
      setSyncMessage(message);
      setSyncStatus("error");
    },
    reportSyncPending: () => {
      setSyncMessage(null);
      setSyncStatus("saving");
    },
    setReceipts,
    setSettlementPayments,
    settlementPayments,
    syncMessage,
    syncStatus,
  };
}
