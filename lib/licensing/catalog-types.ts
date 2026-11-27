export type CatalogKind = "core_app" | "companion" | "module" | "vertical" | "web_app";

export interface CatalogApp {
  id: string;
  name: string;
  kind: CatalogKind;
  default_seats: number;
  /** Business-type groups whose default bundle includes this app (restaurant, retail, clinic…). */
  bundle_groups: string[];
  sort_order: number;
  is_active: boolean;
}
