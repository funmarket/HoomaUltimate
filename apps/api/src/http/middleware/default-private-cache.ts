import type { RequestHandler } from "express";

/**
 * An API answer may hold one person's data, so no shared cache may keep it. A route that
 * is safe to share sets its own Cache-Control, which replaces this one.
 */
export const defaultPrivateCache: RequestHandler = (_request, response, next) => {
  response.setHeader("Cache-Control", "private, no-store");
  next();
};
