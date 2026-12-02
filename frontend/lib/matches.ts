// The student's open quests (GET /api/matches/me, POST /api/matches/:id/accept|skip).
// In demo mode (lib/config.ts) a few fake matches live in sessionStorage.

import { request } from "@/lib/api";
import { DEMO_DELAY_MS, DEMO_MODE } from "@/lib/config";
import { CAMPUSES } from "@/lib/signup-options";

export type Member = {
  firstName: string;
  year: string;
  campus: string;
  // Only present once everyone has accepted.
  username?: string;
  email?: string;
};

export type Match = {
  id: string;
  category: string; // stored code: "night_out"
  status: "pending" | "active";
  sharedInterests: string[];
  myResponse: "accepted" | "skipped" | null;
  note: string | null;
  createdAt: string;
  members: Member[]; // everyone except me
};

// Stored category code -> the interest label students picked at signup.
const CATEGORY_LABEL: Record<string, string> = {
  concert: "concert buddies",
  study: "study groups",
  cafe: "cafe hopping",
  night_out: "night out",
  gym: "gym buddies",
  dialogue: "dialogue buddies",
};
export const categoryLabel = (category: string) => CATEGORY_LABEL[category] ?? category;

// The backend stores "boston"; the app shows "Boston".
export const campusLabel = (campus: string) => CAMPUSES.find((c) => c.toLowerCase() === campus) ?? campus;

// --- demo mode -------------------------------------------------------------

const DEMO_KEY = "sidequest:demo-matches";
const delay = () => new Promise((resolve) => setTimeout(resolve, DEMO_DELAY_MS / 2));

const DEMO_MATCHES: Match[] = [
  {
    id: "demo-1", category: "cafe", status: "pending", sharedInterests: ["fenway"], myResponse: null,
    note: null, createdAt: "2026-12-01T00:00:00Z",
    members: [{ firstName: "maya", year: "2nd", campus: "boston" }],
  },
  {
    id: "demo-2", category: "study", status: "pending", sharedInterests: ["CS3500"], myResponse: null,
    note: null, createdAt: "2026-12-01T00:00:00Z",
    members: [
      { firstName: "jordan", year: "3rd", campus: "boston" },
      { firstName: "priya", year: "2nd", campus: "boston" },
    ],
  },
  {
    id: "demo-3", category: "gym", status: "active", sharedInterests: ["marino"], myResponse: "accepted",
    note: null, createdAt: "2026-11-24T00:00:00Z",
    members: [{ firstName: "alex", year: "2nd", campus: "boston", username: "alex.k", email: "alex.k@northeastern.edu" }],
  },
];

function demoLoad(): Match[] {
  try {
    const saved = sessionStorage.getItem(DEMO_KEY);
    if (saved) return JSON.parse(saved);
  } catch {}
  return DEMO_MATCHES;
}

function demoStore(matches: Match[]) {
  try {
    sessionStorage.setItem(DEMO_KEY, JSON.stringify(matches));
  } catch {}
}

async function demoList() {
  await delay();
  return demoLoad();
}

// Accepting in demo mode instantly gives everyone's contact details.
async function demoAnswer(id: string, accepted: boolean) {
  await delay();
  const matches = demoLoad();
  demoStore(
    accepted
      ? matches.map((m) =>
          m.id === id
            ? { ...m, status: "active" as const, myResponse: "accepted" as const,
                members: m.members.map((x) => ({ ...x, username: x.firstName, email: `${x.firstName}@northeastern.edu` })) }
            : m,
        )
      : matches.filter((m) => m.id !== id),
  );
  return { status: accepted ? "active" : "closed" };
}

// ---------------------------------------------------------------------------

export const matchesApi = {
  list: () => (DEMO_MODE ? demoList() : request<Match[]>("GET", "/matches/me")),
  accept: (id: string) => (DEMO_MODE ? demoAnswer(id, true) : request<{ status: string }>("POST", `/matches/${id}/accept`)),
  skip: (id: string) => (DEMO_MODE ? demoAnswer(id, false) : request<{ status: string }>("POST", `/matches/${id}/skip`)),
};
