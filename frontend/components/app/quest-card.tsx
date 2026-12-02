"use client";

import { useState } from "react";
import { primaryButton, secondaryButton } from "@/components/chat-booth/styles";
import { ApiError } from "@/lib/api";
import { campusLabel, categoryLabel, type Match, matchesApi } from "@/lib/matches";

const names = (match: Match) => match.members.map((m) => m.firstName).join(" and ");

// One quest. Pending quests can be accepted or skipped; once everyone accepts
// the other members' username and email are shown. `onChanged` reloads the list.
export function QuestCard({ match, onChanged }: { match: Match; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answer(action: "accept" | "skip") {
    setBusy(true);
    setError(null);
    try {
      await matchesApi[action](match.id);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "something went wrong. please try again.");
      // A 409 means the quest changed under us (someone skipped), so show what's current.
      if (err instanceof ApiError && err.status === 409) onChanged();
    } finally {
      setBusy(false);
    }
  }

  const waiting = match.status === "pending" && match.myResponse === "accepted";

  return (
    <article aria-label={`${categoryLabel(match.category)} with ${names(match)}`} className="flex flex-col gap-4 rounded-3xl bg-white p-6">
      <div>
        <h3 className="text-lg font-bold">{categoryLabel(match.category)}</h3>
        <p className="mt-1 text-sm text-soft">
          {match.members.length === 1 ? "with" : "with your group:"} {names(match)}
        </p>
      </div>

      <ul className="flex flex-col gap-1 text-sm">
        {match.members.map((m) => (
          <li key={m.username ?? m.firstName}>
            <span className="font-semibold">{m.firstName}</span>
            <span className="text-soft"> · {m.year} year · {campusLabel(m.campus)}</span>
          </li>
        ))}
      </ul>

      {match.sharedInterests.length > 0 && (
        <p className="text-sm">
          <span className="font-semibold">you both like:</span>{" "}
          <span className="text-soft">{match.sharedInterests.join(", ")}</span>
        </p>
      )}

      {match.note && <p className="rounded-2xl bg-frame2 px-3 py-2 text-sm">{match.note}</p>}

      {match.status === "active" ? (
        <div role="status" className="flex flex-col gap-2 rounded-2xl bg-frame2 p-4 text-sm">
          <p className="font-bold">you&apos;re matched! say hi 👋</p>
          {match.members.map((m) => (
            <p key={m.username}>
              <span className="font-semibold">{m.firstName}</span>: @{m.username} ·{" "}
              <a href={`mailto:${m.email}`} className="underline">{m.email}</a>
            </p>
          ))}
        </div>
      ) : waiting ? (
        <p role="status" className="text-sm text-soft">
          you said yes. waiting on {names(match)}…
        </p>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={() => answer("accept")} className={primaryButton}>
            accept
          </button>
          <button type="button" disabled={busy} onClick={() => answer("skip")} className={secondaryButton}>
            skip
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </article>
  );
}
