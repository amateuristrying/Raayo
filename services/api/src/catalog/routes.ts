import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type pg from "pg";
import { errorSchema } from "../errors.js";
import {
  catalogQuery,
  eventQuery,
  marketQuery,
  slugParams,
  categoryDto,
  eventDetailDto,
  marketDetailDto,
  categoryPage,
  eventPage,
  marketPage,
  publicCatalog,
  listCategories,
  getCategory,
  listEvents,
  getEvent,
  listMarkets,
  getMarket,
  historyQuery,
  historyDto,
  getHistory,
} from "./reads.js";

export function registerCatalogRoutes(
  instance: FastifyInstance,
  pool?: pg.Pool,
) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const errors = {
    400: errorSchema,
    403: errorSchema,
    404: errorSchema,
    429: errorSchema,
    500: errorSchema,
    503: errorSchema,
  };
  app.get(
    "/categories",
    {
      schema: {
        tags: ["Catalog"],
        querystring: catalogQuery,
        response: { ...errors, 200: categoryPage },
      },
    },
    (req) => publicCatalog(pool, (c) => listCategories(c, req.query)),
  );
  app.get(
    "/categories/:slug",
    {
      schema: {
        tags: ["Catalog"],
        params: slugParams,
        response: { ...errors, 200: categoryDto },
      },
    },
    (req) => publicCatalog(pool, (c) => getCategory(c, req.params.slug)),
  );
  app.get(
    "/events",
    {
      schema: {
        tags: ["Catalog"],
        querystring: eventQuery,
        response: { ...errors, 200: eventPage },
      },
    },
    (req) => publicCatalog(pool, (c) => listEvents(c, req.query)),
  );
  app.get(
    "/events/:slug",
    {
      schema: {
        tags: ["Catalog"],
        params: slugParams,
        response: { ...errors, 200: eventDetailDto },
      },
    },
    (req) => publicCatalog(pool, (c) => getEvent(c, req.params.slug)),
  );
  app.get(
    "/markets",
    {
      schema: {
        tags: ["Catalog"],
        querystring: marketQuery,
        response: { ...errors, 200: marketPage },
      },
    },
    (req) => publicCatalog(pool, (c) => listMarkets(c, req.query)),
  );
  app.get(
    "/markets/:slug",
    {
      schema: {
        tags: ["Catalog"],
        params: slugParams,
        response: { ...errors, 200: marketDetailDto },
      },
    },
    (req) => publicCatalog(pool, (c) => getMarket(c, req.params.slug)),
  );
  app.get(
    "/markets/:slug/history",
    {
      schema: {
        tags: ["Catalog"],
        params: slugParams,
        querystring: historyQuery,
        response: { ...errors, 200: historyDto },
      },
    },
    (req) =>
      publicCatalog(pool, (c) =>
        getHistory(c, req.params.slug, req.query.points),
      ),
  );
}
