export const inputMoney = (cents: number) => (cents / 100).toFixed(2);

export const shortDate = (date: string) =>
  date
    ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" }).format(
        new Date(`${date}T12:00:00`),
      )
    : "No date";

export const viennaTimestamp = (value: string) => new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Vienna",
}).format(new Date(value));
