"use client";

import { AppSelect } from "./app-select";
import { memberProfile, type MemberProfiles } from "@/lib/account-profile";

type Props = {
  people: readonly string[]; profiles: MemberProfiles; value: string | null;
  disabled?: boolean; onChange: (person: string | null) => void;
};

export function PayerSelect({ people, profiles, value, disabled, onChange }: Props) {
  const options = people.map(person => {
    const profile = memberProfile(profiles, person);
    return { value: person, label: profile.displayName, profile };
  });
  return <AppSelect id="receipt-payer" ariaLabel="Paid by" disabled={disabled} value={value ?? ""}
    options={[{ value: "", label: "Choose payer" }, ...options]} onChange={person => onChange(person || null)} />;
}
