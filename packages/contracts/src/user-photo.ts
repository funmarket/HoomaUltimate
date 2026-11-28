import { z } from "zod";

export const canonicalUserPhotoUrlSchema = z
  .union([
    z.string().trim().url().max(2000),
    z.string().regex(/^\/api\/public\/v1\/profiles\/avatar\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/),
  ])
  .nullable();
