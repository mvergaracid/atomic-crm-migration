import { env } from "../../support/env";
import { angularAdapter } from "./angular";
import { reactAdapter, type Adapter } from "./react";

export type { Adapter };

export const adapter: Adapter =
  env.adapter === "angular" ? angularAdapter : reactAdapter;
