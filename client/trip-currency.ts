import { createContext, useContext } from "react";
import { money as formatMoney, type TripCurrency } from "@/lib/currency";

const TripCurrencyContext = createContext<TripCurrency | null>(null);
export const TripCurrencyProvider = TripCurrencyContext.Provider;

export function useTripMoney() {
  const currency = useContext(TripCurrencyContext);
  if (!currency) throw new Error("Trip currency is missing.");
  return { currency, money: (cents: number) => formatMoney(cents, currency) };
}
