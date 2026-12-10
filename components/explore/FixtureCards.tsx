"use client";

import { useEffect, useState } from "react";
import { authedFetch } from "@/lib/authedFetch";

interface Team {
  name: string;
  tla: string;
  crest: string | null;
}

interface Fixture {
  id: number;
  utcDate: string;
  competition: string;
  home: Team;
  away: Team;
}

type Props = { title?: string; limit?: number };

const timeFmt = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const dateFmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

function isFixtureList(v: unknown): v is { matches: Fixture[] } {
  return typeof v === "object" && v !== null && Array.isArray((v as { matches?: unknown }).matches);
}

function TeamRow({ t }: { t: Team }) {
  return (
    <div className="flex items-center gap-2">
      {t.crest ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={t.crest} alt="" className="h-6 w-6 object-contain" loading="lazy" />
      ) : (
        <span className="h-6 w-6 rounded-full bg-bbl-text/10" />
      )}
      <span className="text-[14px] font-semibold text-bbl-text">
        {t.tla || t.name.slice(0, 3).toUpperCase()}
      </span>
    </div>
  );
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex w-full min-w-0 flex-col">
      <h2 className="px-4 pb-2 text-[17px] font-bold text-bbl-text">{title}</h2>
      {children}
    </section>
  );
}

export default function FixtureCards({ title = "Sports", limit = 10 }: Props) {
  const [matches, setMatches] = useState<Fixture[] | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await authedFetch("/api/sports/fixtures", { cache: "no-store" });
        const json: unknown = await res.json().catch(() => null);
        if (!alive) return;
        setMatches(res.ok && isFixtureList(json) ? json.matches : []);
      } catch {
        if (alive) setMatches([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (matches === null) {
    return (
      <Frame title={title}>
        <p className="px-4 text-[13px] text-bbl-muted">Loading...</p>
      </Frame>
    );
  }

  if (matches.length === 0) {
    return (
      <Frame title={title}>
        <p className="px-4 text-[13px] text-bbl-muted">No matches right now.</p>
      </Frame>
    );
  }

  return (
    <Frame title={title}>
      <div className="flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
        {matches.slice(0, limit).map((m) => {
          const d = new Date(m.utcDate);
          return (
            <div
              key={m.id}
              title={m.competition}
              className="w-[150px] shrink-0 rounded-xl border border-bbl-border bg-bbl-text/[0.03] px-3 py-2.5"
            >
              <p className="truncate text-[11px] text-bbl-muted">{m.competition}</p>
              <p className="mb-2 text-[12px] text-bbl-muted">
                {dateFmt(d)} · {timeFmt(d)}
              </p>
              <div className="flex flex-col gap-1.5">
                <TeamRow t={m.home} />
                <TeamRow t={m.away} />
              </div>
            </div>
          );
        })}
      </div>
    </Frame>
  );
}
