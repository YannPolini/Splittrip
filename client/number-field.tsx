import { useState } from "react";
import { parseFlexibleDecimal } from "@/lib/flexible-number";
import { inputMoney } from "@/lib/format";
import { Field } from "./ui";

type Props = {
  label: string; value: number; onChange: (value: number) => void; disabled?: boolean;
  inlineUnit?: string; cents?: boolean; integer?: boolean; min?: number; max?: number;
};

export function NumberField({ label, value, onChange, disabled, cents, inlineUnit, integer, min = 0, max = Infinity }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const display = cents ? inputMoney(value) : String(value);
  function number(text: string) {
    const parsed = parseFlexibleDecimal(text);
    if (!Number.isFinite(parsed)) return null;
    const units = cents ? Math.round(parsed * 100) : integer ? Math.round(parsed) : parsed;
    return Math.max(min, Math.min(max, units));
  }
  return <Field label={label} inlineUnit={inlineUnit} editable={!disabled} value={draft ?? display} selectTextOnFocus
    keyboardType={integer ? "number-pad" : "decimal-pad"}
    onFocus={() => setDraft(display)} onChangeText={text => {
      setDraft(text);
      const parsed = number(text);
      if (parsed !== null && parsed !== value) onChange(parsed);
    }} onBlur={() => {
      if (draft !== null) {
        const parsed = draft.trim() ? number(draft) : min;
        if (parsed !== null && parsed !== value) onChange(parsed);
      }
      setDraft(null);
    }} />;
}
