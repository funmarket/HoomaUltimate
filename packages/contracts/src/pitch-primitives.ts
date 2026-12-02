import { z } from "zod";

export const optionalSearchNumber = (schema: z.ZodNumber) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().pipe(schema).optional(),
  );
