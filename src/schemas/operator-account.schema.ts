import { z } from "zod";
import { DEFAULT_SEED_ACCOUNT } from "@/constants/operator-account.constant";

export const operatorAccountSchema = z.object({
  username: z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9._-]+$/).transform((value) => value.toLowerCase()),
  displayName: z.string().trim().min(1).max(100),
  password: z.string().min(12).max(1024),
});

export const seedOperatorAccountSchema = operatorAccountSchema.extend({
  password: operatorAccountSchema.shape.password.or(z.literal(DEFAULT_SEED_ACCOUNT.password)),
});
