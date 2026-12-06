import { reactAdapter, type Adapter } from "./react";

/**
 * Adapter for the Angular migration. It starts as the React adapter because the
 * migration must keep the same routes, roles and accessible names; override a
 * function here only when the Angular app genuinely differs (and say why).
 */
export const angularAdapter: Adapter = { ...reactAdapter, name: "angular" };
