import { useState } from "react";
import { View } from "react-native";
import { tripCurrencies, type TripCurrency } from "@/lib/currency";
import { Action, Label } from "./ui";

export function CurrencyField({ value, disabled, onChange }: {
  value: TripCurrency; disabled: boolean; onChange: (value: TripCurrency) => void;
}) {
  const [open, setOpen] = useState(false);
  return <View style={{ gap: 6 }}>
    <Label>Trip currency</Label>
    <Action quiet disabled={disabled} onPress={() => setOpen(!open)}>{value + " · " + tripCurrencies[value]}</Action>
    {open && (Object.keys(tripCurrencies) as TripCurrency[]).map(code =>
      <Action key={code} quiet selected={code === value} disabled={disabled} onPress={() => { onChange(code); setOpen(false); }}>
        {code + " · " + tripCurrencies[code]}
      </Action>)}
    <Label muted>Used for all receipts and repayments.</Label>
  </View>;
}
