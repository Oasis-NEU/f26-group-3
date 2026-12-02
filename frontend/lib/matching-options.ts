// Options for matching preferences. Mirrors backend/validation/matching.js:
// the backend is the check that counts, this gives fast feedback and labels.

export const DAYS = [
  { value: "mon", label: "mon" }, { value: "tue", label: "tue" }, { value: "wed", label: "wed" },
  { value: "thu", label: "thu" }, { value: "fri", label: "fri" }, { value: "sat", label: "sat" },
  { value: "sun", label: "sun" },
];
export const BLOCKS = ["morning", "afternoon", "evening"];

export const GROUP_SIZES = [
  { value: "1on1", label: "1-on-1" },
  { value: "small", label: "small group (3–4)" },
  { value: "large", label: "big group" },
];

export type Option = { value: string; label: string };

// Matching needs two people to pick the exact same value, so these are fixed
// lists. The concert list is a placeholder until real events are chosen.
// Study groups are typed course codes instead (see COURSE_CODE).
export const DETAIL_OPTIONS: Record<string, Option[]> = {
  "concert buddies": [
    { value: "indie-night", label: "indie night" },
    { value: "hip-hop-showcase", label: "hip-hop showcase" },
    { value: "symphony-pops", label: "symphony pops" },
    { value: "campus-battle-of-bands", label: "campus battle of the bands" },
  ],
  "cafe hopping": [
    { value: "fenway", label: "fenway" }, { value: "back-bay", label: "back bay" },
    { value: "south-end", label: "south end" }, { value: "cambridge", label: "cambridge" },
    { value: "jamaica-plain", label: "jamaica plain" }, { value: "north-end", label: "north end" },
  ],
  "night out": [
    { value: "comedy", label: "comedy" }, { value: "live-shows", label: "live shows" },
    { value: "late-food", label: "late-night food" }, { value: "board-games", label: "board games" },
    { value: "museum-nights", label: "museum nights" },
  ],
  "gym buddies": [
    { value: "marino", label: "marino" }, { value: "squashbusters", label: "squashbusters" },
    { value: "cabot", label: "cabot" }, { value: "off-campus", label: "off-campus gym" },
  ],
  "dialogue buddies": [
    { value: "japan", label: "japan" }, { value: "greece", label: "greece" },
    { value: "iceland", label: "iceland" }, { value: "morocco", label: "morocco" },
    { value: "peru", label: "peru" }, { value: "ghana", label: "ghana" },
  ],
};

export const COURSE_CODE = /^[A-Z]{2,5}\d{4}$/;
export const MAX_DETAILS = 8;
