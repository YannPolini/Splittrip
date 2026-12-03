"use client";
import { useState } from "react";
import { AppSelect } from "@/app/app-select";
import { categoryOptions, isItemCategory } from "@/lib/item-categories";
import { ReceiptDatePicker } from "@/app/receipt-date-picker";
import { ReceiptEditorView, type ReceiptEditorProps } from "@/client/receipt-editor";
import { PayerSelect } from "@/app/payer-select";


export function ReceiptEditor(props: ReceiptEditorProps & { canClassify: boolean }) {
  const { receipt, people = [], onUpdateReceipt } = props;
  const [categoryError, setCategoryError] = useState("");
  return <ReceiptEditorView key={receipt.id} controls={{ ...props, categoryField: !props.canClassify ? undefined : item =>
    <div className="settings-field"><span>Item category</span>
      <AppSelect id={"category-" + item.id} ariaLabel="Item category" value={item.category ?? ""} disabled={receipt.locked || !(item.english || item.original)}
        options={[{ value: "", label: "Choose category" }, ...categoryOptions]}
        onChange={value => {
          if (!isItemCategory(value)) return;
          setCategoryError("");
          void props.onCategorize(item, value).catch(() => setCategoryError("Could not save the category. Try again."));
        }} />
      {categoryError && <small role="alert">{categoryError}</small>}
    </div> }}
    dateField={<ReceiptDatePicker key={receipt.locked ? "locked" : "editable"} disabled={receipt.locked} value={receipt.date} onChange={date => onUpdateReceipt({ date })} />}
    payerField={<PayerSelect people={people} profiles={props.profiles} disabled={receipt.locked} value={receipt.payer}
      onChange={payer => onUpdateReceipt({ payer })} />} />;
}
