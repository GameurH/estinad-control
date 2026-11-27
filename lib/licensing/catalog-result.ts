import type { CatalogApp } from "./catalog-types";

/** The catalog could not be read; nothing may be issued against a guess (CEN-5). */
export class CatalogUnavailableError extends Error {
  constructor(reason: string) {
    super(`The app catalog could not be read (${reason}). Nothing was issued; try again.`);
    this.name = "CatalogUnavailableError";
  }
}

/**
 * The catalog from a `product_catalog` read. An error or an empty result
 * throws: there is no built-in fallback list, because a stale list would
 * issue licences for app ids the hosts do not use.
 */
export function catalogFromResult(result: {
  data: unknown[] | null;
  error: { message: string } | null;
}): CatalogApp[] {
  if (result.error) throw new CatalogUnavailableError(result.error.message);
  if (!result.data || result.data.length === 0) throw new CatalogUnavailableError("no active apps");
  return result.data as CatalogApp[];
}
