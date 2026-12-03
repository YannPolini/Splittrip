export const itemEmojis: Record<string, string> = {
  "🧾": "Receipt", "🛒": "Groceries", "🥛": "Dairy", "🧀": "Cheese", "🥚": "Eggs", "🥐": "Pastry",
  "🍞": "Bread", "🥣": "Breakfast", "🥞": "Pancakes", "🍯": "Honey or jam", "🍎": "Fruit",
  "🍊": "Oranges", "🥕": "Vegetables", "🍅": "Tomatoes", "🫒": "Olives", "🥗": "Salad",
  "🥩": "Meat", "🥓": "Bacon", "🍣": "Sushi", "🍝": "Pasta", "🍕": "Pizza",
  "🥪": "Sandwich", "🍟": "Snacks", "🍫": "Chocolate", "🍦": "Ice cream", "🍽️": "Meal",
  "☕": "Coffee", "🍵": "Tea", "🧃": "Juice", "💧": "Water", "🥤": "Soft drink",
  "🍺": "Beer", "🍷": "Wine", "🍹": "Cocktail", "🚕": "Taxi", "🚗": "Car",
  "⛽": "Fuel", "🅿️": "Parking", "🚌": "Bus", "🚆": "Train", "✈️": "Flight",
  "🏨": "Hotel", "🏕️": "Camping", "🥾": "Excursion", "🎟️": "Admission", "🎬": "Cinema",
  "🎭": "Theater", "🎵": "Music", "🏛️": "Museum", "🛍️": "Shopping", "👕": "Clothes",
  "🍌": "Bananas", "🍋": "Lemons", "🍇": "Grapes", "🍓": "Strawberries", "🥑": "Avocado",
  "🥒": "Cucumber", "🥔": "Potatoes", "🧅": "Onions", "🧄": "Garlic", "🍚": "Rice",
  "🧈": "Butter", "🥖": "Baguette", "🥨": "Pretzel", "🧂": "Salt", "🧊": "Ice",
  "🥯": "Bagel", "🥦": "Broccoli", "🌮": "Taco", "🍔": "Burger", "🍜": "Noodles",
  "🍪": "Cookie", "🥜": "Nuts", "🧋": "Bubble tea", "🥂": "Sparkling wine",
  "🧻": "Toilet paper", "🧼": "Soap", "🪥": "Toothbrush", "🧽": "Sponge", "🔋": "Batteries",
  "🎁": "Gift", "🧴": "Toiletries", "💊": "Pharmacy",
};

export const tripEmojis: Record<string, string> = {
  "🏖️": "Beach", "⛷️": "Ski", "🏙️": "City", "🌻": "Countryside",
  "🏔️": "Mountains", "🌊": "Sea", "🌴": "Palm tree", "🧳": "Luggage",
  "🏝️": "Island", "⛵": "Sailing", "🚲": "Cycling", "🏜️": "Desert", ...itemEmojis,
};

const categories = [
  ["food foods groceries", "🛒 🥛 🧀 🥚 🥐 🍞 🥣 🥞 🍯 🍎 🍊 🥕 🍅 🫒 🥗 🥩 🥓 🍣 🍝 🍕 🥪 🍟 🍫 🍦 🍽️ 🍌 🍋 🍇 🍓 🥑 🥒 🥔 🧅 🧄 🍚 🧈 🥖 🥨 🧂 🥯 🥦 🌮 🍔 🍜 🍪 🥜"],
  ["drink drinks beverage beverages", "🥛 ☕ 🍵 🧃 💧 🥤 🍺 🍷 🍹 🧋 🥂"],
  ["fruit fruits", "🍎 🍊 🍌 🍋 🍇 🍓 🥑"],
  ["vegetable vegetables veg", "🥕 🍅 🫒 🥗 🥒 🥔 🧅 🧄 🥦"],
  ["snack snacks", "🍟 🍫 🍦 🥨 🍪 🥜"],
  ["sweet sweets dessert desserts", "🍫 🍦 🍪"],
  ["bakery baked", "🥐 🍞 🥖 🥨 🥯"],
  ["alcohol alcoholic", "🍺 🍷 🍹 🥂"],
  ["transport transportation", "🚕 🚗 🚌 🚆 ✈️ 🚲 ⛵"],
  ["milk", "🥛"], ["apple", "🍎"], ["soda pop", "🥤"], ["boba", "🧋"],
];

const keywords = new Map<string, string>();
for (const [terms, members] of categories) {
  for (const emoji of members.split(" ")) {
    keywords.set(emoji, (keywords.get(emoji) ?? "") + " " + terms);
  }
}

export function filterEmojis(choices: Record<string, string>, query: string) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return Object.entries(choices).filter(([emoji, label]) => {
    const text = emoji + " " + label.toLowerCase() + (keywords.get(emoji) ?? "");
    return words.every(word => text.includes(word));
  });
}
