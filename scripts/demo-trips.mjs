// Prices are integer cents. Participants default to all members of the trip.
const line = (name, emoji, quantity, unitCents, split = {}) => ({ name, emoji, quantity, unitCents, ...split });
const receipt = (merchant, emoji, payer, date, lines, extra = {}) => ({ merchant, emoji, payer, date, lines, ...extra });

export const travelers = [
  { person: "mira", name: "Mira", portrait: "hare" },
  { person: "Rowan", name: "Rowan", portrait: "badger" },
  { person: "Leila", name: "Leila", portrait: "owl" },
  { person: "Theo", name: "Theo", portrait: "seal" },
];
export const demoPassword = "PostcardTrip26";

export const trips = [
  {
    name: "Porto by tram", cover: "valencia", emoji: "🌊", members: ["mira", "Rowan", "Leila", "Theo"],
    receipts: [
      receipt("Casa da Ponte", "🏨", "mira", "2026-06-12", [line("Apartment · two nights", "🏨", 2, 13400)]),
      receipt("Andante ticket office", "🚆", "Leila", "2026-06-12", [line("Airport metro tickets", "🎟️", 4, 275)]),
      receipt("Taberna do Cais", "🍽️", "Rowan", "2026-06-12", [line("Grilled sardines", "🍽️", 3, 1350, { included: ["Rowan", "mira", "Theo"] }), line("Vegetable rice", "🍚", 1, 1150, { included: ["Leila"] }), line("Lemonade", "🍋", 4, 280)]),
      receipt("Padaria do Largo", "🥖", "Theo", "2026-06-13", [line("Pastéis de nata", "🥐", 6, 140), line("Coffee", "☕", 4, 165)]),
      receipt("Riverside tram", "🚆", "mira", "2026-06-13", [line("Historic tram rides", "🎟️", 4, 600)]),
      receipt("Bolhão picnic stall", "🛒", "Leila", "2026-06-13", [line("Bread rolls", "🥖", 4, 95), line("Cheese and olives", "🧀", 1, 780), line("Peaches", "🍎", 4, 75)]),
      receipt("Estação de Campanhã", "🚆", "Rowan", "2026-06-14", [line("Metro to the airport", "🎟️", 4, 275)]),
    ],
    shopping: [["Picnic napkins", "🛒", "Leila"], ["Mineral water", "💧", "Theo", "mira"]], payments: [["Theo", "mira", 2000]],
  },
  {
    name: "Annecy lake weekend", cover: "lake", emoji: "🚲", members: ["mira", "Rowan", "Leila"],
    receipts: [
      receipt("Auberge du Canal", "🏨", "Rowan", "2026-07-17", [line("Triple room · two nights", "🏨", 2, 11200)]),
      receipt("Crêperie du Pont", "🍽️", "Leila", "2026-07-17", [line("Buckwheat galettes", "🍽️", 3, 1290)]),
      receipt("Vélos du Lac", "🥾", "mira", "2026-07-18", [line("Day bike hire", "🥾", 3, 2400)]),
      receipt("Marché de la Vieille Ville", "🛒", "Rowan", "2026-07-18", [line("Picnic baguettes", "🥖", 2, 130), line("Reblochon", "🧀", 1, 760), line("Apricots", "🍎", 1, 350)]),
      receipt("Glacier des Jardins", "🍦", "Leila", "2026-07-18", [line("Double scoops", "🍦", 3, 460)]),
      receipt("Café de la Gare", "☕", "mira", "2026-07-19", [line("Coffee and croissant", "🥐", 3, 590)]),
    ], shopping: [["Sunscreen", "🧴", "mira"], ["Trail mix", "🥜", "Rowan"]], payments: [["Leila", "Rowan", 2500]],
  },
  {
    name: "Ghent gallery hop", cover: "vienna", emoji: "🏙️", members: ["mira", "Theo"],
    receipts: [
      receipt("Canal guesthouse", "🏨", "Theo", "2026-05-09", [line("Twin room · one night", "🏨", 1, 9800)]),
      receipt("Museum ticket desk", "🎟️", "mira", "2026-05-09", [line("Gallery admission", "🎟️", 2, 1500)]),
      receipt("Frituur aan de Brug", "🍟", "mira", "2026-05-09", [line("Fries and sauce", "🍟", 2, 650)]),
      receipt("Koffie aan het Water", "☕", "Theo", "2026-05-10", [line("Breakfast plates", "🍽️", 2, 975)]),
    ], shopping: [["Train snacks", "🥨", "Theo", "mira"]],
  },
  {
    name: "Dolomites hut walk", cover: "tyrol", emoji: "🏔️", members: ["mira", "Leila", "Theo"],
    receipts: [
      receipt("Valley shuttle", "🚌", "mira", "2026-09-04", [line("Trailhead tickets", "🎟️", 3, 750)]),
      receipt("Rifugio del Prato", "🏨", "Leila", "2026-09-04", [line("Bunk and half board", "🏨", 3, 7100)]),
      receipt("Malga al Passo", "🍽️", "Theo", "2026-09-05", [line("Polenta plates", "🍽️", 3, 1350), line("Apple spritz", "🍎", 2, 390, { included: ["mira", "Theo"] })]),
      receipt("Rifugio delle Stelle", "🏨", "mira", "2026-09-05", [line("Bunk and half board", "🏨", 3, 6800)]),
      receipt("Mountain cableway", "🎟️", "Theo", "2026-09-06", [line("Cable car descent", "🎟️", 3, 1750)]),
    ], shopping: [["Blister plasters", "💊", "Leila"], ["Dried fruit", "🍇", "Theo"]],
  },
];

export function makeReceipts(trip) {
  const zeros = Object.fromEntries(trip.members.map(person => [person, 0]));
  return trip.receipts.map(({ lines, ...receipt }, index) => {
    const id = trip.cover + "-" + (index + 1);
    const items = lines.map((row, i) => ({
      id: id + "-line-" + (i + 1), original: row.name, english: row.name, emoji: row.emoji,
      quantity: row.quantity, unitCents: row.unitCents, totalCents: row.quantity * row.unitCents,
      mode: row.percentages ? "custom" : row.units ? "units" : "equal",
      included: row.included ?? Object.keys(row.percentages ?? row.units ?? zeros),
      percentages: { ...zeros, ...row.percentages }, units: { ...zeros, ...row.units },
    }));
    return { id, ...receipt, items, note: "", totalCents: items.reduce((sum, item) => sum + item.totalCents, 0) };
  });
}
