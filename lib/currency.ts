// Trip amounts are stored in hundredths. Each supported currency has two decimal places.
export const tripCurrencies = {
  EUR: "Euro",
  USD: "US dollar",
  GBP: "British pound",
  AUD: "Australian dollar",
  CAD: "Canadian dollar",
  CHF: "Swiss franc",
  CZK: "Czech koruna",
  DKK: "Danish krone",
  HKD: "Hong Kong dollar",
  INR: "Indian rupee",
  MXN: "Mexican peso",
  NOK: "Norwegian krone",
  NZD: "New Zealand dollar",
  PLN: "Polish złoty",
  SEK: "Swedish krona",
  SGD: "Singapore dollar",
  TRY: "Turkish lira",
  ZAR: "South African rand",
} as const;

export type TripCurrency = keyof typeof tripCurrencies;
export const defaultTripCurrency: TripCurrency = "EUR";

export function isTripCurrency(value: unknown): value is TripCurrency {
  return typeof value === "string" && Object.hasOwn(tripCurrencies, value);
}

const formats = new Map<TripCurrency, Intl.NumberFormat>();

export function money(cents: number, currency: TripCurrency) {
  let format = formats.get(currency);
  if (!format) {
    format = new Intl.NumberFormat("en-IE", { style: "currency", currency });
    formats.set(currency, format);
  }
  return format.format(cents / 100);
}
