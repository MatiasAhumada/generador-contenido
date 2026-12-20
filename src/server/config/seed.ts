import { DEFAULT_SEED_ACCOUNT } from "@/constants/operator-account.constant";
import { seedOperatorAccountSchema } from "@/schemas/operator-account.schema";

export function readSeedAccount() {
  return seedOperatorAccountSchema.parse(DEFAULT_SEED_ACCOUNT);
}
