import { chooseValue } from "./ai-provider.ts";
import { itemEmojis } from "../item-emojis.ts";

const fallback = "🛒";
const iconsByLabel = new Map(Object.entries(itemEmojis).map(([emoji, label]) => [label, emoji]));
const question = {
  type: "choice",
  name: "category",
  instructions: "Choose the most specific category for this shopping item. Use Shopping if none fits.",
  choices: Array.from(iconsByLabel.keys(), value => ({ value })),
};

export async function suggestShoppingEmoji(text: string): Promise<string> {
  const choice = await chooseValue(text, question, 2500);
  return choice ? iconsByLabel.get(choice) ?? fallback : fallback;
}
