"use server";

import { revalidatePath } from "next/cache";
import { createHash } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePermission } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { storagePathFromUrl, RELEASE_APPS, RELEASE_PLATFORMS } from "./queries";

export interface ActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

const BUCKET = "app-releases";
const MAX_ZIP_BYTES = 500 * 1024 * 1024;

function fail(error: unknown, fallback: string): ActionResult {
  return { ok: false, error: error instanceof Error ? error.message : fallback };
}

function refresh() {
  revalidatePath("/releases");
  revalidatePath("/dashboard");
}

/* ------------------------------------------------------------------
   Publish a release (INT-513).
   Mirrors the release_publisher desktop tool: upload ZIP to the
   `app-releases` bucket, then insert the app_releases row.
   The service key never leaves the server; every publish is audited.
   ------------------------------------------------------------------ */
export async function publishReleaseAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const admin = await requirePermission("provision");

    const appName = String(formData.get("app_name") ?? "").trim();
    const platform = String(formData.get("platform") ?? "").trim();
    const version = String(formData.get("version") ?? "").trim();
    const buildNumber = Number(formData.get("build_number"));
    const releaseNotes = String(formData.get("release_notes") ?? "").trim();
    const isMandatory = formData.get("is_mandatory") === "on" || formData.get("is_mandatory") === "true";
    const rollout = Number(formData.get("rollout_percentage") ?? 100);
    const zip = formData.get("zip");

    if (!RELEASE_APPS.includes(appName as (typeof RELEASE_APPS)[number]))
      return { ok: false, error: "Unknown app." };
    if (!RELEASE_PLATFORMS.includes(platform as (typeof RELEASE_PLATFORMS)[number]))
      return { ok: false, error: "Unknown platform." };
    if (!version) return { ok: false, error: "Version is required." };
    if (!Number.isInteger(buildNumber) || buildNumber <= 0)
      return { ok: false, error: "Build number must be a positive integer." };
    if (!(zip instanceof File) || zip.size === 0)
      return { ok: false, error: "Select the release ZIP." };
    if (zip.size > MAX_ZIP_BYTES)
      return { ok: false, error: "ZIP exceeds the 500 MB limit." };
    if (!Number.isFinite(rollout) || rollout < 1 || rollout > 100)
      return { ok: false, error: "Rollout must be between 1 and 100." };

    // Duplicate guard: same app+platform+version+build already published.
    const db = createAdminClient();
    const dup = await db
      .from("app_releases")
      .select("id")
      .eq("app_name", appName)
      .eq("platform", platform)
      .eq("version", version)
      .eq("build_number", buildNumber)
      .maybeSingle();
    if (dup.data)
      return { ok: false, error: `v${version} (build ${buildNumber}) already exists for ${appName}/${platform}.` };

    // Hash the ZIP server-side — the stored checksum is always the real one.
    const bytes = Buffer.from(await zip.arrayBuffer());
    const checksum = createHash("sha256").update(bytes).digest("hex");

    // Upload to Storage (upsert: republishing a version replaces the object).
    const objectPath = `${appName}_${version}.zip`;
    const up = await db.storage.from(BUCKET).upload(objectPath, bytes, {
      contentType: "application/zip",
      upsert: true,
    });
    if (up.error) return fail(up.error, "ZIP upload failed.");

    const { data: publicUrl } = db.storage.from(BUCKET).getPublicUrl(objectPath);

    const { error: insertError } = await db.from("app_releases").insert({
      app_name: appName,
      platform,
      version,
      build_number: buildNumber,
      download_url: publicUrl.publicUrl,
      file_size: bytes.length,
      checksum_sha256: checksum,
      release_notes: releaseNotes || null,
      is_mandatory: isMandatory,
      is_active: true,
      rollout_percentage: Math.round(rollout),
    });
    if (insertError) {
      // Don't leave an orphaned object when the row insert fails.
      await db.storage.from(BUCKET).remove([objectPath]);
      return fail(insertError, "Could not save the release.");
    }

    await audit({
      tenantId: null,
      action: "release_published_via_control",
      actor: admin,
      details: {
        app: appName,
        platform,
        version,
        build: buildNumber,
        checksum: checksum.slice(0, 16) + "…",
        rollout: Math.round(rollout),
        mandatory: isMandatory,
      },
    });

    refresh();
    return { ok: true, message: `Published ${appName} v${version} (build ${buildNumber}) for ${platform}.` };
  } catch (e) {
    return fail(e, "Publish failed.");
  }
}

/* ------------------------------------------------------------------
   Lifecycle updates (INT-514): active, rollout, mandatory, notes.
   ------------------------------------------------------------------ */
export async function updateReleaseAction(input: {
  id: string;
  appId: string;
  version: string;
  buildNumber: number;
  isActive?: boolean;
  rolloutPercentage?: number;
  isMandatory?: boolean;
  releaseNotes?: string;
}): Promise<ActionResult> {
  try {
    const admin = await requirePermission("provision");

    const patch: Record<string, unknown> = {};
    const changed: string[] = [];
    if (input.isActive !== undefined) {
      patch.is_active = input.isActive;
      changed.push(`active=${input.isActive}`);
    }
    if (input.rolloutPercentage !== undefined) {
      if (!Number.isFinite(input.rolloutPercentage) || input.rolloutPercentage < 1 || input.rolloutPercentage > 100)
        return { ok: false, error: "Rollout must be between 1 and 100." };
      patch.rollout_percentage = Math.round(input.rolloutPercentage);
      changed.push(`rollout=${Math.round(input.rolloutPercentage)}%`);
    }
    if (input.isMandatory !== undefined) {
      patch.is_mandatory = input.isMandatory;
      changed.push(`mandatory=${input.isMandatory}`);
    }
    if (input.releaseNotes !== undefined) {
      patch.release_notes = input.releaseNotes.trim() || null;
      changed.push("notes");
    }
    if (Object.keys(patch).length === 0)
      return { ok: false, error: "Nothing to update." };

    const db = createAdminClient();
    const { error } = await db.from("app_releases").update(patch).eq("id", input.id);
    if (error) return fail(error, "Update failed.");

    await audit({
      tenantId: null,
      action: "release_updated_via_control",
      actor: admin,
      details: {
        app: input.appId,
        version: input.version,
        build: input.buildNumber,
        changes: changed.join(", "),
      },
    });

    refresh();
    return { ok: true, message: `Release updated (${changed.join(", ")}).` };
  } catch (e) {
    return fail(e, "Update failed.");
  }
}

/* ------------------------------------------------------------------
   Delete a release — removes the row AND the Storage object.
   ------------------------------------------------------------------ */
export async function deleteReleaseAction(input: {
  id: string;
  appId: string;
  version: string;
  buildNumber: number;
  downloadUrl: string;
}): Promise<ActionResult> {
  try {
    const admin = await requirePermission("provision");

    const db = createAdminClient();
    const objectPath = storagePathFromUrl(input.downloadUrl, BUCKET);

    const { error } = await db.from("app_releases").delete().eq("id", input.id);
    if (error) return fail(error, "Delete failed.");

    if (objectPath) {
      await db.storage.from(BUCKET).remove([objectPath]);
    }

    await audit({
      tenantId: null,
      action: "release_deleted_via_control",
      actor: admin,
      details: { app: input.appId, version: input.version, build: input.buildNumber },
    });

    refresh();
    return { ok: true, message: `Deleted ${input.appId} v${input.version} (build ${input.buildNumber}).` };
  } catch (e) {
    return fail(e, "Delete failed.");
  }
}
