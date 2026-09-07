import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/* ------------------------------------------------------------------
   App-release distribution data layer (app_releases + Storage bucket
   `app-releases`). Replaces the release_publisher desktop tool.
   All functions run server-side on the service-role client and are
   only reachable after requireAdmin() in the calling RSC/action.
   ------------------------------------------------------------------ */

export interface AppRelease {
  id: string;
  app_name: string;
  platform: string;
  version: string;
  build_number: number;
  download_url: string;
  file_size: number | null;
  checksum_sha256: string | null;
  release_notes: string | null;
  is_mandatory: boolean | null;
  is_active: boolean | null;
  rollout_percentage: number | null;
  min_supported_version: string | null;
  published_at: string | null;
  created_at: string;
}

/** Apps that can receive releases (mirrors the monorepo apps). */
export const RELEASE_APPS = [
  "sahara_pos",
  "sahara_kds",
  "sahara_waiter",
  "clinic",
  "ecosystem_admin",
] as const;

export const RELEASE_PLATFORMS = ["windows", "android", "linux", "macos"] as const;

export interface ReleaseFilters {
  app?: string;
  platform?: string;
  active?: "all" | "active" | "inactive";
  mandatory?: "all" | "mandatory";
}

export async function listReleases(filters: ReleaseFilters = {}): Promise<AppRelease[]> {
  const db = createAdminClient();

  let query = db
    .from("app_releases")
    .select("*")
    .order("build_number", { ascending: false })
    .limit(100);

  if (filters.app) query = query.eq("app_name", filters.app);
  if (filters.platform) query = query.eq("platform", filters.platform);
  if (filters.active === "active") query = query.eq("is_active", true);
  if (filters.active === "inactive") query = query.eq("is_active", false);
  if (filters.mandatory === "mandatory") query = query.eq("is_mandatory", true);

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as AppRelease[];
}

export interface ReleaseStats {
  total: number;
  active: number;
  mandatory: number;
  /** Latest active version per app (across platforms). */
  latestByApp: Record<string, string>;
}

export async function getReleaseStats(): Promise<ReleaseStats> {
  const releases = await listReleases();
  const latestByApp: Record<string, string> = {};
  for (const r of releases) {
    if (r.is_active && !latestByApp[r.app_name]) latestByApp[r.app_name] = r.version;
  }
  return {
    total: releases.length,
    active: releases.filter((r) => r.is_active).length,
    mandatory: releases.filter((r) => r.is_mandatory).length,
    latestByApp,
  };
}

/** Extract the Storage object path from a download_url (for deletion). */
export function storagePathFromUrl(downloadUrl: string, bucket = "app-releases"): string | null {
  const marker = `/object/public/${bucket}/`;
  const idx = downloadUrl.indexOf(marker);
  if (idx === -1) return null;
  return downloadUrl.slice(idx + marker.length);
}
