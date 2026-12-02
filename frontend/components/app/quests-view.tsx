"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MissingProfile } from "@/components/app/missing-profile";
import { useMe } from "@/components/app/profile-gate";
import { QuestCard } from "@/components/app/quest-card";
import { PhotoStrip } from "@/components/chat-booth/photo-strip";
import { primaryButton, secondaryButton } from "@/components/chat-booth/styles";
import { ApiError } from "@/lib/api";
import { type Match, matchesApi } from "@/lib/matches";

type State = { status: "loading" } | { status: "ready"; matches: Match[] } | { status: "error"; message: string };

// The page students land on after logging in: this week's quests.
export function QuestsView() {
  const { profile } = useMe().me;
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<State>({ status: "loading" });

  // Only the latest request may update the page, so a slow older response
  // can't bring back a quest that was just answered.
  const latest = useRef(0);

  // Quiet reload (no spinner) so answering a quest doesn't flash the page.
  const load = useCallback(() => {
    const request = ++latest.current;
    matchesApi.list().then(
      (matches) => request === latest.current && setState({ status: "ready", matches }),
      (err) => {
        if (request !== latest.current) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        } else {
          setState({ status: "error", message: err instanceof ApiError ? err.message : "something went wrong." });
        }
      },
    );
  }, [router, pathname]);

  useEffect(load, [load]);

  if (!profile) return <MissingProfile />;

  return (
    <div className="flex flex-col gap-10 md:flex-row-reverse md:items-start md:justify-between">
      <div className="flex justify-center md:w-64">
        <PhotoStrip picks={profile.interests} />
      </div>

      <div className="flex flex-1 flex-col gap-8 md:max-w-xl">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">hey {profile.firstName} 👋</h1>
          <p className="mt-2 text-sm text-soft">here&apos;s who&apos;s down for the same sidequests as you.</p>
        </div>

        <section aria-labelledby="matches-heading" className="flex flex-col gap-4">
          <h2 id="matches-heading" className="text-lg font-bold">
            your matches
          </h2>
          {state.status === "loading" && (
            <p role="status" className="text-sm text-soft">
              finding your matches…
            </p>
          )}

          {state.status === "error" && (
            <div role="alert" className="flex flex-col items-start gap-3 text-sm">
              <p>{state.message}</p>
              <button type="button" onClick={() => { setState({ status: "loading" }); load(); }} className={primaryButton}>
                try again
              </button>
            </div>
          )}

          {state.status === "ready" && state.matches.length === 0 && (
            <div className="flex flex-col items-start gap-3 rounded-3xl border-[1.5px] border-dashed border-ink/25 bg-white/60 p-6">
              <p className="font-semibold">no matches yet</p>
              <p className="text-sm text-soft">
                we&apos;re looking for people into {listInterests(profile.interests)}. new matches will show up here.
                the more you fill in on your profile (times you&apos;re free, what you like), the better your matches.
              </p>
              <Link href="/profile" className={secondaryButton}>
                update my profile
              </Link>
            </div>
          )}

          {state.status === "ready" &&
            state.matches.map((match) => <QuestCard key={match.id} match={match} onChanged={load} />)}
        </section>
      </div>
    </div>
  );
}

// ["a", "b", "c"] -> "a, b and c"
function listInterests(interests: string[]) {
  if (interests.length <= 1) return interests.join("");
  return `${interests.slice(0, -1).join(", ")} and ${interests.at(-1)}`;
}
