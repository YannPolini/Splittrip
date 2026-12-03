export type AccountProfile = { displayName: string; photo: string | null; preset?: string };
export type MemberProfiles = Record<string, AccountProfile>;
export function memberProfile(profiles: MemberProfiles, person: string): AccountProfile {
  return Object.hasOwn(profiles, person) ? profiles[person] : { displayName: person, photo: null };
}

export const postcardPortraits = [
  { path: "/portraits/duck.jpg", label: "Detour Duck", description: "Mallard with a red neckerchief and backpack" },
  { path: "/portraits/doe.jpg", label: "Dawn the Doe", description: "Doe in a field vest with birdwatching binoculars" },
  { path: "/portraits/fox.jpg", label: "Trail Fox", description: "Fox in a green hiking shirt holding a map" },
  { path: "/portraits/frog.jpg", label: "Rain Frog", description: "Grinning frog in a yellow raincoat" },
  { path: "/portraits/bear.jpg", label: "Alpine Bear", description: "Bear in a red beanie holding a camp mug" },
  { path: "/portraits/cat.jpg", label: "Café Cat", description: "Cat in a red beret and striped shirt" },
  { path: "/portraits/ewe.jpg", label: "Pearl the Ewe", description: "Sheep in red glasses carrying her sketchbook" },
  { path: "/portraits/puffin.jpg", label: "Captain Puffin", description: "Puffin in a sailor cap and striped shirt" },
  { path: "/portraits/otter.jpg", label: "Shutterbug Otter", description: "Otter in a floral shirt carrying a camera" },
  { path: "/portraits/hare.jpg", label: "Juniper Hare", description: "Cyclist in a plum cap and checked scarf" },
  { path: "/portraits/badger.jpg", label: "Bookshop Badger", description: "Bespectacled bookseller in a rust cardigan" },
  { path: "/portraits/capybara.jpg", label: "Poolside Capybara", description: "Poolside traveler in sunglasses and a tropical shirt" },
  { path: "/portraits/raccoon.jpg", label: "Night Train Raccoon", description: "Railway conductor in a peaked blue cap" },
  { path: "/portraits/seal.jpg", label: "Harbor Seal", description: "Lighthouse sailor in a yellow rain hat" },
  { path: "/portraits/owl.jpg", label: "Aurora Owl", description: "Snowy owl in a coral ski scarf" },
] as const;

const savedPortraitPaths = new Set<string>(postcardPortraits.map(portrait => portrait.path));
type PortraitPath = (typeof postcardPortraits)[number]["path"];

export function isPostcardPortrait(photo: unknown): photo is PortraitPath {
  return typeof photo === "string" && savedPortraitPaths.has(photo);
}

// A newly formed trip can bring together travelers who previously chose the same preset.
export function profilesForTrip<T extends AccountProfile>(trip: { members: string[]; createdBy: string | null }, profiles: Record<string, T>): Record<string, T> {
  const claimed = new Set<string>();
  const members = [...trip.members].sort();
  if (trip.createdBy && members.includes(trip.createdBy)) {
    members.splice(members.indexOf(trip.createdBy), 1);
    members.unshift(trip.createdBy);
  }
  return Object.fromEntries(members.filter(person => Object.hasOwn(profiles, person)).map(person => {
    const profile = profiles[person];
    if (profile.preset && claimed.has(profile.preset)) return [person, { ...profile, photo: null }];
    if (profile.preset) claimed.add(profile.preset);
    return [person, profile];
  }));
}

export const maxPhotoBytes = 256 * 1024;
export const photoPrefix = "data:image/jpeg;base64,";
export function validDisplayName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 64 && !Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
}
