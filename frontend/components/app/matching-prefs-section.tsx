"use client";

import { useEffect, useState } from "react";
import { Chip } from "@/components/chat-booth/chip";
import { focusRing, primaryButton } from "@/components/chat-booth/styles";
import { ApiError } from "@/lib/api";
import { BLOCKS, COURSE_CODE, DAYS, DETAIL_OPTIONS, GROUP_SIZES, MAX_DETAILS } from "@/lib/matching-options";
import { EMPTY_PREFS, type MatchingPrefs, matchingPrefsApi } from "@/lib/matching-prefs";
import { GENDERS, YEARS } from "@/lib/signup-options";
import { cn } from "@/lib/utils";

const toggle = (list: string[], value: string) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

// "matching preferences" on the profile page: when you're free, who you'd like
// to meet, and the specifics inside each sidequest you picked. Saved on its own.
export function MatchingPrefsSection({ interests }: { interests: string[] }) {
  const [prefs, setPrefs] = useState<MatchingPrefs | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Ignore a response from a superseded run (React re-runs effects in dev):
    // it would overwrite whatever the student has clicked since.
    let current = true;
    matchingPrefsApi.get().then(
      (p) => current && setPrefs({ ...EMPTY_PREFS, ...p }),
      (err) => current && setLoadError(err instanceof ApiError ? err.message : "couldn't load your preferences."),
    );
    return () => {
      current = false;
    };
  }, []);

  if (loadError) return <p role="alert" className="text-sm text-red-700">{loadError}</p>;
  if (!prefs) return <p role="status" className="text-sm text-soft">loading preferences…</p>;

  const change = (patch: Partial<MatchingPrefs>) => {
    setPrefs({ ...prefs, ...patch });
    setSaved(false);
  };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      setPrefs(await matchingPrefsApi.save(prefs!));
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "something went wrong. please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} aria-labelledby="prefs-heading" className="flex flex-col gap-6 rounded-3xl bg-white p-6">
      <div>
        <h2 id="prefs-heading" className="text-lg font-bold">matching preferences</h2>
        <p className="mt-1 text-sm text-soft">
          the more you tell us, the better your matches. leave anything blank to be open to anyone.
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-bold">when are you free?</legend>
        <div className="grid grid-cols-[auto_repeat(3,1fr)] gap-1.5 text-xs">
          <span />
          {BLOCKS.map((b) => <span key={b} className="text-center font-semibold text-soft">{b}</span>)}
          {DAYS.map((day) => (
            <div key={day.value} className="contents">
              <span className="self-center pr-2 font-semibold">{day.label}</span>
              {BLOCKS.map((block) => {
                const slot = `${day.value}:${block}`;
                const on = prefs.availability.includes(slot);
                return (
                  <button
                    key={slot}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${day.label} ${block}`}
                    onClick={() => change({ availability: toggle(prefs.availability, slot) })}
                    className={cn("h-8 rounded-lg border-[1.5px] border-ink/25", on ? "border-ink bg-ink" : "bg-white hover:bg-ink/5", focusRing)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </fieldset>

      <ChipGroup legend="i'd like to meet (blank = anyone)">
        {GENDERS.map((g) => (
          <Chip key={g} selected={prefs.genderPref.includes(g)} onClick={() => change({ genderPref: toggle(prefs.genderPref, g) })}>{g}</Chip>
        ))}
      </ChipGroup>

      <ChipGroup legend="years i'm open to (blank = any year)">
        {YEARS.map((y) => (
          <Chip key={y} selected={prefs.yearPref.includes(y)} onClick={() => change({ yearPref: toggle(prefs.yearPref, y) })}>{y}</Chip>
        ))}
      </ChipGroup>

      <ChipGroup legend="group size">
        {GROUP_SIZES.map((g) => (
          <Chip key={g.value} selected={prefs.groupSize === g.value} onClick={() => change({ groupSize: g.value })}>{g.label}</Chip>
        ))}
      </ChipGroup>

      {interests.map((interest) =>
        interest === "study groups" ? (
          <CourseCodes key={interest} codes={prefs.details[interest] ?? []} onChange={(codes) => change({ details: { ...prefs.details, [interest]: codes } })} />
        ) : DETAIL_OPTIONS[interest] ? (
          <ChipGroup key={interest} legend={`${interest}: what are you into?`}>
            {DETAIL_OPTIONS[interest].map((o) => (
              <Chip
                key={o.value}
                selected={(prefs.details[interest] ?? []).includes(o.value)}
                onClick={() => change({ details: { ...prefs.details, [interest]: toggle(prefs.details[interest] ?? [], o.value) } })}
              >
                {o.label}
              </Chip>
            ))}
          </ChipGroup>
        ) : null,
      )}

      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? "saving…" : "save preferences"}
        </button>
        {saved && <p role="status" className="rounded-full bg-frame2 px-3 py-1 text-sm font-semibold">saved ✓</p>}
      </div>
    </form>
  );
}

function ChipGroup({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-bold">{legend}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function CourseCodes({ codes, onChange }: { codes: string[]; onChange: (codes: string[]) => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function add() {
    const code = text.trim().toUpperCase();
    if (!code) return;
    if (!COURSE_CODE.test(code)) return setProblem("course codes look like CS3500.");
    if (codes.length >= MAX_DETAILS) return setProblem(`up to ${MAX_DETAILS} courses.`);
    if (!codes.includes(code)) onChange([...codes, code]);
    setText("");
    setProblem(null);
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-bold">study groups: which courses?</legend>
      <div className="flex flex-wrap gap-2">
        {codes.map((c) => (
          <Chip key={c} selected aria-label={`remove ${c}`} onClick={() => onChange(codes.filter((x) => x !== c))}>{c} ✕</Chip>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          aria-label="course code"
          placeholder="CS3500"
          value={text}
          aria-invalid={problem ? true : undefined}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          className={cn("w-40 rounded-2xl border-[1.5px] border-ink/25 bg-white px-4 py-2 text-base hover:border-ink aria-invalid:border-red-600", focusRing)}
        />
        <button type="button" onClick={add} className="rounded-full border-[1.5px] border-ink/25 px-4 text-sm font-semibold hover:border-ink">add</button>
      </div>
      {problem && <p className="text-sm font-medium text-red-700">{problem}</p>}
    </fieldset>
  );
}
