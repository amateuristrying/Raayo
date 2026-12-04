import { z } from "zod";

const iso = z.string().min(1);
const slug = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const httpsUrl = z
  .string()
  .trim()
  .max(2000)
  .regex(/^https:\/\/[^\s/]+(\/\S*)?$/, "HTTPS URL required");
const text = (min: number, max: number) => z.string().trim().min(min).max(max);

export const slugParams = z.object({ slug }).strict();
export const idParams = z.object({ id: z.uuid() }).strict();
export const savedParams = z
  .object({ type: z.enum(["market", "event", "category"]), id: z.uuid() })
  .strict();
export const savedQuery = z
  .object({ type: z.enum(["market", "event", "category"]).optional() })
  .strict();
export const activityQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(30),
    before: z.coerce.number().int().positive().optional(),
  })
  .strict();
export const emptyQuery = z.object({}).strict();

export const quoteBody = z
  .object({ outcomeId: z.uuid(), points: z.number().int().min(1).max(100000) })
  .strict();
export const quoteDto = z.object({
  marketId: z.uuid(),
  outcomeId: z.uuid(),
  points: z.number().int(),
  shares: z.number().int(),
  probabilityBefore: z.number(),
  probabilityAfter: z.number(),
  pricingVersion: z.number().int(),
  potentialPayout: z.number().int(),
});

export const predictionBody = z
  .object({
    marketId: z.uuid(),
    outcomeId: z.uuid(),
    points: z.number().int().min(1).max(100000),
    minShares: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  })
  .strict();
export const idempotencyHeaders = z.object({
  "idempotency-key": z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
});
export const predictionDto = z.object({
  predictionId: z.uuid(),
  marketId: z.uuid(),
  outcomeId: z.uuid(),
  points: z.number().int(),
  shares: z.number().int(),
  probabilityBefore: z.number(),
  probabilityAfter: z.number(),
  pricingVersion: z.number().int(),
  balance: z.number().int(),
  createdAt: iso,
  replayed: z.boolean(),
});

export const walletDto = z.object({ balance: z.number().int() });

export const positionDto = z.object({
  marketId: z.uuid(),
  marketSlug: z.string(),
  question: z.string(),
  marketStatus: z.string(),
  locksAt: iso,
  outcomeId: z.uuid(),
  outcomeLabel: z.string(),
  shares: z.number().int(),
  cost: z.number().int(),
  probability: z.number().nullable(),
  estimatedValue: z.number().nullable(),
  resolution: z
    .object({
      kind: z.enum(["OUTCOME", "VOID"]),
      outcomeId: z.uuid().nullable(),
      payout: z.number().int(),
    })
    .nullable(),
});
export const portfolioDto = z.object({
  balance: z.number().int(),
  positions: z.array(positionDto),
  summary: z.object({
    openPositions: z.number().int(),
    invested: z.number().int(),
    estimatedValue: z.number(),
    settledPayout: z.number().int(),
  }),
});

export const activityDto = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      sequence: z.number().int(),
      kind: z.enum(["SIGNUP_GRANT", "PREDICTION", "PAYOUT", "REFUND"]),
      amount: z.number().int(),
      createdAt: iso,
      market: z.object({ slug: z.string(), question: z.string() }).nullable(),
      outcomeLabel: z.string().nullable(),
      shares: z.number().int().nullable(),
    }),
  ),
  nextBefore: z.number().int().nullable(),
});

export const savedDto = z.object({
  items: z.array(
    z.object({
      type: z.enum(["market", "event", "category"]),
      id: z.uuid(),
      slug: z.string(),
      title: z.string(),
      status: z.string().nullable(),
      savedAt: iso,
    }),
  ),
});
export const savedState = z.object({ saved: z.boolean() });

export const draftBody = z
  .object({
    eventId: z.uuid(),
    question: text(10, 300),
    marketType: z.enum(["binary", "multi_outcome"]),
    outcomes: z.array(text(1, 80)).min(2).max(20).optional(),
    opensAt: z.iso.datetime({ offset: true }).optional(),
    locksAt: z.iso.datetime({ offset: true }),
    resolutionDeadline: z.iso.datetime({ offset: true }),
    timezone: text(1, 64),
    criteria: text(20, 4000),
    ambiguityPolicy: text(1, 1000).optional(),
    cancellationPolicy: text(1, 1000).optional(),
    postponementPolicy: text(1, 1000).optional(),
    voidRefundPolicy: text(1, 1000).optional(),
    source: z.object({ authority: text(2, 200), url: httpsUrl }).strict(),
    submit: z.boolean().default(false),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.marketType === "binary" && d.outcomes && d.outcomes.length !== 2)
      ctx.addIssue({
        code: "custom",
        path: ["outcomes"],
        message: "Binary markets have two outcomes",
      });
    if (d.marketType === "multi_outcome" && !d.outcomes)
      ctx.addIssue({
        code: "custom",
        path: ["outcomes"],
        message: "Outcomes required",
      });
    if (
      d.outcomes &&
      new Set(d.outcomes.map((o) => o.toLowerCase())).size !== d.outcomes.length
    )
      ctx.addIssue({
        code: "custom",
        path: ["outcomes"],
        message: "Outcomes must be distinct",
      });
    const opens = d.opensAt ? Date.parse(d.opensAt) : Date.now();
    const locks = Date.parse(d.locksAt);
    if (locks <= opens || locks <= Date.now() + 3600_000)
      ctx.addIssue({
        code: "custom",
        path: ["locksAt"],
        message: "Trading must stay open for at least an hour",
      });
    if (Date.parse(d.resolutionDeadline) < locks)
      ctx.addIssue({
        code: "custom",
        path: ["resolutionDeadline"],
        message: "Deadline must follow the lock time",
      });
  });

export const reviewBody = z
  .object({
    action: z.enum(["SUBMIT", "CANCEL", "APPROVE", "REJECT", "LOCK"]),
    expectedStatus: z.enum(["DRAFT", "PENDING_REVIEW", "LIVE"]),
    reason: text(1, 2000),
    liquidity: z.number().int().min(100).max(1000000).optional(),
  })
  .strict();
export const reviewResult = z.object({
  marketId: z.uuid(),
  status: z.string(),
});

export const resolveBody = z
  .object({
    outcomeId: z.uuid().nullable(),
    reason: text(1, 2000),
    evidenceUrl: httpsUrl,
  })
  .strict();
export const resolveResult = z.object({
  marketId: z.uuid(),
  kind: z.enum(["OUTCOME", "VOID"]),
  outcomeId: z.uuid().nullable(),
  totalPaid: z.number().int(),
  recipients: z.number().int(),
});

export const marketSummary = z.object({
  id: z.uuid(),
  slug: z.string(),
  question: z.string(),
  marketType: z.string(),
  status: z.string(),
  eventId: z.uuid(),
  eventTitle: z.string(),
  eventPublished: z.boolean(),
  opensAt: iso.nullable(),
  locksAt: iso.nullable(),
  resolutionDeadline: iso.nullable(),
  creatorId: z.uuid().nullable(),
  creatorName: z.string().nullable(),
  updatedAt: iso,
  outcomes: z.array(z.object({ id: z.uuid(), label: z.string() })),
  criteria: z.string().nullable(),
  timezone: z.string().nullable(),
  sources: z.array(z.object({ authority: z.string(), url: z.string() })),
  lastReason: z.string().nullable(),
});
export const myMarketsDto = z.object({ items: z.array(marketSummary) });
export const reviewQueueDto = z.object({
  markets: z.array(marketSummary),
  categories: z.array(
    z.object({
      id: z.uuid(),
      slug: z.string(),
      name: z.string(),
      state: z.enum(["PRIVATE", "PUBLISHED", "WITHDRAWN"]),
      version: z.number().int(),
    }),
  ),
  events: z.array(
    z.object({
      id: z.uuid(),
      slug: z.string(),
      title: z.string(),
      state: z.enum(["PRIVATE", "PUBLISHED", "WITHDRAWN"]),
      version: z.number().int(),
      scheduledDate: z.string().nullable(),
    }),
  ),
});
export const createdDto = z.object({ id: z.uuid(), slug: z.string() });
export const categoryBody = z
  .object({ name: text(2, 80), slug: slug.optional() })
  .strict();
export const eventBody = z
  .object({
    title: text(4, 200),
    slug: slug.optional(),
    scheduledDate: z.iso.date().optional(),
    startsAt: z.iso.datetime({ offset: true }).optional(),
    endsAt: z.iso.datetime({ offset: true }).optional(),
    timezone: text(1, 64).optional(),
    categoryIds: z.array(z.uuid()).max(10).default([]),
  })
  .strict();
export const publicationBody = z
  .object({
    recordType: z.enum(["category", "event"]),
    recordId: z.uuid(),
    action: z.enum(["PUBLISH", "WITHDRAW"]),
    expectedVersion: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER - 1),
    reason: text(1, 1000),
  })
  .strict();
export const publicationResult = z.object({
  recordType: z.enum(["category", "event"]),
  recordId: z.uuid(),
  state: z.enum(["PUBLISHED", "WITHDRAWN"]),
  version: z.number().int(),
});

export function slugify(value: string, suffix: string): string {
  const base = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return base ? `${base}-${suffix}` : suffix;
}
