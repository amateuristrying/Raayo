import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

export class FixtureError extends Error {}
const row = z.object({ id: z.string(), title: z.string() }).passthrough();
const question = z.object({ title: z.string() }).passthrough();
export type Fixture = {
  id: string;
  title: string;
  sourcePath: string;
  source: unknown;
};
export const decisions = [
  [
    "hero-india-vs-australia",
    "Will India win today's ODI vs Australia?",
    null,
    "Match occurrence/date, draw/no-result policy and score source missing.",
  ],
  [
    "rbi-repo-rate-june",
    "Will RBI cut repo rate in June 2024?",
    null,
    "Historical June 2024 label; exact policy decision, baseline rate and source absent.",
  ],
  [
    "kalki-1000-cr",
    'Will "Kalki 2898 AD" cross \u20b91000 cr worldwide?',
    null,
    "Reporting period/year, gross methodology and authoritative source missing.",
  ],
  [
    "sensex-80k",
    "Will Sensex close above 80,000 this week?",
    null,
    "This week has no reference date; exchange session, final close and source absent.",
  ],
  [
    "ind-vs-aus-odi--india-to-win-the-match",
    "India to win the match?",
    null,
    "Undated ODI; do not merge with hero/top/explore records.",
  ],
  [
    "ind-vs-aus-odi--virat-kohli-to-score-100-runs",
    "Virat Kohli to score 100+ runs?",
    null,
    "Undated ODI; innings, rain/no-result handling and official score missing.",
  ],
  [
    "ind-vs-aus-odi--rohit-sharma-highest-run-scorer",
    "Rohit Sharma highest run scorer?",
    null,
    "Undated ODI; team/match scope, ties and official score missing.",
  ],
  [
    "lok-sabha-2024--nda-to-get-majority",
    "NDA to get majority?",
    "lok-sabha-2024",
    "Draft only: alliance membership, majority threshold, source, deadlines and policies missing.",
  ],
  [
    "lok-sabha-2024--congress-vote-share-above-25",
    "Congress vote share above 25%?",
    "lok-sabha-2024",
    "Draft only: vote-share denominator/final revision, source, deadlines and policies missing.",
  ],
  [
    "lok-sabha-2024--voter-turnout-above-70",
    "Voter turnout above 70%?",
    "lok-sabha-2024",
    "Draft only: turnout denominator/final revision, source, deadlines and policies missing.",
  ],
  [
    "bollywood--kalki-2898-ad-crosses-1000-cr",
    "Kalki 2898 AD crosses \u20b91000 cr?",
    null,
    "Bollywood is a category, not an event; territory, reporting period and source missing.",
  ],
  [
    "bollywood--war-2-opening-day-above-50-cr",
    "War 2 opening day above \u20b950 cr?",
    null,
    "Broad category parent; release date/territory, gross/net convention and source missing.",
  ],
  [
    "bollywood--animal-park-release-in-2024",
    "Animal Park release in 2024?",
    null,
    "Historical proposed deadline does not identify an actual release event or release definition.",
  ],
  [
    "ind-vs-aus-odi--top",
    "Will India win the match?",
    null,
    "Today/2PM has no date anchor; preserve separately from other ODI questions.",
  ],
  [
    "rbi-mpc-meeting--top",
    "Will repo rate be cut?",
    null,
    "Tomorrow is unanchored; cannot equate with June 2024. Decision and baseline missing.",
  ],
  [
    "war-3-release--top",
    "Will War 3 gross \u20b9500 cr?",
    null,
    "27 Oct has no year; War 3 must not merge with War 2. Territory and cutoff missing.",
  ],
  [
    "delhi-assembly-elections--top",
    "Which party will win Delhi?",
    null,
    "Multi-outcome, not binary. Exhaustive parties/other/ties and contradictory date range require review.",
  ],
  [
    "ind-vs-aus-odi--explore-top",
    "India to win the match?",
    null,
    "Today is unanchored; identical question is not proof of market identity.",
  ],
  [
    "lok-sabha-2029--explore-top",
    "NDA to get majority?",
    "lok-sabha-2029",
    "Draft only: Apr-May 2029 is a display range, not an instant. Full rules missing.",
  ],
  [
    "ipl-2027--explore-top",
    "MI to win IPL 2027?",
    "ipl-2027",
    "Draft only: tournament year explicit; schedule, official final-result and cancellation rules missing.",
  ],
  [
    "union-budget-2028--explore-top",
    "Fiscal deficit below 4.5%?",
    "union-budget-2028",
    "Draft only: date-only 1 Feb 2028 retained; fiscal year, denominator and estimate/revision basis missing.",
  ],
] as const;

const dataRoot = new URL("../../../src/data/", import.meta.url);
export async function sourceData(name: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(`${name}.json`, dataRoot), "utf8"));
}
export async function loadInventory(): Promise<Fixture[]> {
  const home = z
    .object({ hero: z.object({ headline: z.string() }).passthrough() })
    .parse(await sourceData("home"));
  const markets = z.array(row).parse(await sourceData("markets"));
  const clusters = z
    .array(row.extend({ markets: z.array(question) }))
    .parse(await sourceData("events"));
  const events = z
    .object({
      featured: z.array(
        row.extend({
          mostPopular: z.object({ question: z.string() }).passthrough(),
        }),
      ),
    })
    .parse(await sourceData("eventsPage"));
  const explore = z
    .object({
      featuredEvents: z.array(row.extend({ topPrediction: question })),
    })
    .parse(await sourceData("explore"));
  const slug = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
  const result: Fixture[] = [
    {
      id: "hero-india-vs-australia",
      title: home.hero.headline,
      sourcePath: "home.json#hero",
      source: home.hero,
    },
  ];
  for (const m of markets)
    result.push({
      id: m.id,
      title: m.title,
      sourcePath: `markets.json#${m.id}`,
      source: m,
    });
  for (const e of clusters)
    for (const m of e.markets)
      result.push({
        id: `${e.id}--${slug(m.title)}`,
        title: m.title,
        sourcePath: `events.json#${e.id}`,
        source: { event: e, market: m },
      });
  for (const e of events.featured)
    result.push({
      id: `${e.id}--top`,
      title: e.mostPopular.question,
      sourcePath: `eventsPage.json#featured/${e.id}`,
      source: e,
    });
  for (const e of explore.featuredEvents)
    result.push({
      id: `${e.id}--explore-top`,
      title: e.topPrediction.title,
      sourcePath: `explore.json#featuredEvents/${e.id}`,
      source: e,
    });
  validateInventory(result);
  const snapshot = z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        sourcePath: z.string(),
        source: z.unknown(),
      }),
    )
    .parse(
      JSON.parse(
        await readFile(
          new URL("../fixtures/demo-markets.snapshot.json", import.meta.url),
          "utf8",
        ),
      ),
    );
  validateSnapshot(result, snapshot);
  return result;
}
export function validateSnapshot(
  records: Fixture[],
  snapshot: { id: string; source: unknown }[],
) {
  if (snapshot.length !== records.length)
    throw new FixtureError("SNAPSHOT_INVENTORY_CHANGED");
  for (const record of records) {
    const original = snapshot.find((r) => r.id === record.id);
    if (!original || !isDeepStrictEqual(record.source, original.source))
      throw new FixtureError(
        `FIXTURE_SOURCE_CHANGED: ${record.id}; review dates, parent association and source snapshot before reseeding`,
      );
  }
}
export function validateInventory(records: Fixture[]) {
  if (
    records.length !== decisions.length ||
    new Set(records.map((r) => r.id)).size !== records.length
  )
    throw new FixtureError(
      "INVENTORY_CHANGED: expected 21 unique source records; review the mapping",
    );
  for (const record of records) {
    const decision = decisions.find((d) => d[0] === record.id);
    if (!decision || decision[1] !== record.title)
      throw new FixtureError(
        `FIXTURE_CHANGED: ${record.id}; review question and source mapping`,
      );
  }
}
export function requireDraft(id: string) {
  const decision = decisions.find((d) => d[0] === id);
  if (!decision) throw new FixtureError(`UNMAPPED_FIXTURE: ${id}`);
  if (decision[2] === null)
    throw new FixtureError(`REVIEW_REQUIRED: ${id}: ${decision[3]}`);
  return { id: decision[0], title: decision[1], event: decision[2] };
}
// UUIDv5 namespace is fixed for development imports, never derived from array order.
export function fixtureId(kind: string, key: string): string {
  const namespace = Buffer.from("7bd99118a7d64a9da2d8f061897a9099", "hex");
  const bytes = createHash("sha1")
    .update(namespace)
    .update(`${kind}:${key}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 15) | 80;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
