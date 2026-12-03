import { chooseValues } from "./ai-provider.ts";
import type { DatabaseSync } from "node:sqlite";
import { itemEmojis } from "../item-emojis.ts";
import { DEFAULT_RECEIPT_EMOJI, type Item } from "@/lib/model";
import { itemCategories, isItemCategory, type ItemCategory } from "@/lib/item-categories";

const question = {
  name: "category", type: "choice",
  instructions: "Classify the purchase by its main contents. For mixed meals prefer meat over seafood, then dairy. Plant-based substitutes, including oat milk, are other food or soft drinks. Alcohol-free drinks are drinks. Fees or unclear items are other. Choose only from the provided categories.",
  choices: Object.keys(itemCategories).map(value => ({ value })),
};

const emojiQuestion = {
  name: "emoji", type: "choice",
  instructions: "Choose the most specific icon for this receipt line. Choose Receipt for an unidentified charge.",
  choices: Object.keys(itemEmojis).map(value => ({ value })),
};

export async function classifyItem(name: string, suggestEmoji: boolean) {
  const choices = await chooseValues(name, suggestEmoji ? [question, emojiQuestion] : [question], 4500);
  return { category: isItemCategory(choices.category) ? choices.category : null, emoji: choices.emoji ?? null };
}

export function defaultParticipants(db: DatabaseSync, tripId: string, members: readonly string[], category: ItemCategory) {
  const excluded = new Set(db.prepare(`SELECT u.person FROM account_split_exclusions e JOIN auth_users u ON u.username = e.username
    JOIN trip_members m ON m.person = u.person WHERE m.trip_id = ? AND e.category = ?`).all(tripId, category).map(row => row.person));
  return members.filter(person => !excluded.has(person));
}

export async function categorizeImport(db: DatabaseSync, tripId: string, members: string[], items: Item[]) {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    item.useCategoryDefaults = true;
    const name = [...new Set([item.english, item.original].filter(Boolean))].join(" / ");
    const group = groups.get(name) ?? [];
    group.push(item);
    groups.set(name, group);
  }
  const pending = groups.entries();
  async function worker() {
    for (const [name, group] of pending) {
      const needsEmoji = (item: Item) => item.emoji === DEFAULT_RECEIPT_EMOJI || item.emoji === undefined;
      const { category, emoji } = await classifyItem(name, group.some(needsEmoji));
      const included = category && defaultParticipants(db, tripId, members, category);
      for (const item of group) {
        if (emoji && needsEmoji(item)) item.emoji = emoji;
        if (category && included) { item.category = category; item.included = [...included]; }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, groups.size) }, worker));
}
