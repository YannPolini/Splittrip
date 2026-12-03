import type { Person } from "@/lib/model";

const generatedColors = ["#20ab7a", "#f27748", "#538cea", "#a46deb", "#e8a236", "#1aafc3", "#dc6093", "#85ac46"];
const colorIndex = (person: string) => [...person].reduce((value, character) =>
  ((value * 31) + character.codePointAt(0)!) >>> 0, 0) % generatedColors.length;

export function colorForPerson(person: Person) {
  return generatedColors[colorIndex(person)];
}
