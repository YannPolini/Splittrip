import { View } from "react-native";
import { AppSelect } from "@/app/app-select";
import { isTripCurrency, tripCurrencies, type TripCurrency } from "@/lib/currency";
import { Label } from "./ui";

type CurrencyFieldProps = { value: TripCurrency; disabled: boolean; onChange: (value: TripCurrency) => void };
const options = Object.entries(tripCurrencies).map(([value, name]) => ({ value, label: value + " · " + name }));

export function CurrencyField({ value, disabled, onChange }: CurrencyFieldProps) {
  return <View style={{ gap: 6 }}>
    <Label>Trip currency</Label>
    <AppSelect id="trip-currency" ariaLabel="Trip currency" value={value} options={options} disabled={disabled}
      onChange={code => { if (isTripCurrency(code)) onChange(code); }} />
    <Label muted>Used for all receipts and repayments.</Label>
  </View>;
}
