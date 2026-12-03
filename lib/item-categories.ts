export const itemCategories = {
  alcohol: "Alcohol",
  meat: "Meat & poultry",
  seafood: "Fish & seafood",
  dairy: "Dairy & eggs",
  food: "Other food",
  drinks: "Soft drinks & coffee",
  transport: "Transport",
  stay: "Accommodation",
  activities: "Activities",
  other: "Other expenses",
} as const;

export type ItemCategory = keyof typeof itemCategories;
const categoryEmojis: Record<ItemCategory, string> = {
  alcohol: "🍷", meat: "🥩", seafood: "🐟", dairy: "🥚", food: "🥗",
  drinks: "☕", transport: "🚆", stay: "🏨", activities: "🎟️", other: "🧾",
};

export const categoryOptions = (Object.keys(itemCategories) as ItemCategory[]).map(value => ({
  value, label: itemCategories[value], emoji: categoryEmojis[value],
}));

export function isItemCategory(value: unknown): value is ItemCategory {
  return typeof value === "string" && Object.hasOwn(itemCategories, value);
}
