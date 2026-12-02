// The student's matching preferences (GET/PUT /api/users/me/matching). In demo
// mode (lib/config.ts) they live in sessionStorage.

import { request } from "@/lib/api";
import { DEMO_DELAY_MS, DEMO_MODE } from "@/lib/config";

export type MatchingPrefs = {
  availability: string[]; // "mon:evening"
  genderPref: string[]; // empty = anyone
  yearPref: string[]; // empty = any year
  groupSize: string;
  details: Record<string, string[]>; // interest label -> picked options / course codes
};

export const EMPTY_PREFS: MatchingPrefs = {
  availability: [], genderPref: [], yearPref: [], groupSize: "1on1", details: {},
};

const DEMO_KEY = "sidequest:demo-matching-prefs";

async function demoGet(): Promise<MatchingPrefs> {
  await new Promise((resolve) => setTimeout(resolve, DEMO_DELAY_MS / 2));
  try {
    const saved = sessionStorage.getItem(DEMO_KEY);
    if (saved) return JSON.parse(saved);
  } catch {}
  return EMPTY_PREFS;
}

async function demoSave(prefs: MatchingPrefs): Promise<MatchingPrefs> {
  await new Promise((resolve) => setTimeout(resolve, DEMO_DELAY_MS / 2));
  try {
    sessionStorage.setItem(DEMO_KEY, JSON.stringify(prefs));
  } catch {}
  return prefs;
}

export const matchingPrefsApi = {
  get: () => (DEMO_MODE ? demoGet() : request<MatchingPrefs>("GET", "/users/me/matching")),
  save: (prefs: MatchingPrefs) =>
    DEMO_MODE ? demoSave(prefs) : request<MatchingPrefs>("PUT", "/users/me/matching", prefs),
};
