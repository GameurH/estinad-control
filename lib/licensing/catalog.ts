import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

import { catalogFromResult } from "./catalog-result";
import type { CatalogApp } from "./catalog-types";

export type { CatalogApp, CatalogKind } from "./catalog-types";
export { CatalogUnavailableError } from "./catalog-result";

/**
 * Read the commercial app registry (server-side, service-role). A read error
 * or an empty catalog throws CatalogUnavailableError: pages show the error
 * and issuing refuses (CEN-5). There is no built-in fallback list.
 */
export async function getCatalog(): Promise<CatalogApp[]> {
  const result = await createAdminClient()
    .from("product_catalog")
    .select("*")
    .eq("is_active", true)
    .order("sort_order");
  return catalogFromResult(result);
}

/** Business-type → default product bundle, derived from the catalog. */
export function bundleForBusinessType(
  catalog: CatalogApp[],
  businessType: string | null | undefined,
): string[] {
  if (!businessType) return ["pos"];
  const ids = catalog
    .filter((a) => a.bundle_groups.includes(businessType))
    .map((a) => a.id);
  return ids.length > 0 ? ids : ["pos"];
}
