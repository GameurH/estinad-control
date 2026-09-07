"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  publishReleaseAction,
  updateReleaseAction,
  deleteReleaseAction,
} from "@/lib/releases/actions";
import { ActionDialog } from "@/components/action-dialog";
import { Button, Field, Input, Mono, Select } from "@/components/ui";

const RELEASE_APPS = ["sahara_pos", "sahara_kds", "sahara_waiter", "clinic", "ecosystem_admin"];
const RELEASE_PLATFORMS = ["windows", "android", "linux", "macos"];

/* ------------------------------------------------------------------ */
/* Publish form                                                        */
/* ------------------------------------------------------------------ */

interface VersionJson {
  version?: string;
  build_number?: number | string;
  file_size?: number | string;
  checksum_sha256?: string;
  release_notes?: string;
}

export function PublishReleaseForm() {
  const [state, formAction, pending] = useActionState(publishReleaseAction, null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [jsonName, setJsonName] = useState<string | null>(null);

  const onVersionJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setJsonName(file.name);
    file
      .text()
      .then((raw) => {
        const j = JSON.parse(raw) as VersionJson;
        const set = (name: string, value: string) => {
          const el = document.querySelector<HTMLInputElement>(`[name="${name}"]`);
          if (el && value) el.value = value;
        };
        set("version", j.version ?? "");
        set("build_number", String(j.build_number ?? ""));
        set("release_notes", j.release_notes ?? "");
        const sizeEl = document.querySelector<HTMLInputElement>('[name="file_size_hint"]');
        if (sizeEl) sizeEl.value = String(j.file_size ?? "");
      })
      .catch(() => {
        /* invalid json — user fills manually */
      });
  };

  return (
    <form action={formAction} className="grid gap-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="App *" htmlFor="r-app">
        <Select id="r-app" name="app_name" className="w-full" required>
          {RELEASE_APPS.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </Select>
      </Field>
      <Field label="Platform *" htmlFor="r-platform">
        <Select id="r-platform" name="platform" className="w-full" required defaultValue="windows">
          {RELEASE_PLATFORMS.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </Select>
      </Field>
      <Field label="version.json (auto-fill)" htmlFor="r-json">
        <input
          id="r-json"
          type="file"
          accept=".json"
          onChange={onVersionJson}
          className="hairline h-10 w-full bg-surface-2/50 px-3 py-2 text-xs text-muted file:mr-2 file:border-0 file:bg-transparent file:text-xs file:text-ink"
        />
      </Field>
      {jsonName ? (
        <Mono className="text-[0.65rem] text-faint sm:col-span-2 lg:col-span-3">loaded {jsonName}</Mono>
      ) : null}

      <Field label="Version *" htmlFor="r-version">
        <Input id="r-version" name="version" required placeholder="1.0.9" />
      </Field>
      <Field label="Build number *" htmlFor="r-build">
        <Input id="r-build" name="build_number" type="number" min={1} required placeholder="9" />
      </Field>
      <Field label="Release ZIP * (up to 500 MB)" htmlFor="r-zip">
        <input
          id="r-zip"
          name="zip"
          type="file"
          accept=".zip"
          required
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
          className="hairline h-10 w-full bg-surface-2/50 px-3 py-2 text-xs text-muted file:mr-2 file:border-0 file:bg-transparent file:text-xs file:text-ink"
        />
      </Field>
      {fileName ? (
        <Mono className="text-[0.65rem] text-faint sm:col-span-2 lg:col-span-3">{fileName}</Mono>
      ) : null}

      <Field label="Release notes" htmlFor="r-notes">
        <Input id="r-notes" name="release_notes" placeholder="Bug fixes and improvements…" />
      </Field>
      <Field label="Rollout % (1–100)" htmlFor="r-rollout">
        <Input id="r-rollout" name="rollout_percentage" type="number" min={1} max={100} defaultValue={100} />
      </Field>
      <div className="flex items-end gap-2 pb-1">
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" name="is_mandatory" className="accent-[var(--color-ink)]" />
          Mandatory update
        </label>
      </div>

      <div className="sm:col-span-2 lg:col-span-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Publishing…" : "Publish release"}
        </Button>
      </div>

      {state?.error ? (
        <p role="alert" className="text-sm sm:col-span-2 lg:col-span-3" style={{ color: "var(--status-danger-fg)" }}>
          {state.error}
        </p>
      ) : null}
      {state?.ok && state.message ? (
        <p role="status" className="text-sm sm:col-span-2 lg:col-span-3" style={{ color: "var(--status-ok-fg)" }}>
          {state.message} — the ZIP checksum was computed and stored server-side.
        </p>
      ) : null}
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Per-row lifecycle actions                                           */
/* ------------------------------------------------------------------ */

export interface ReleaseRow {
  id: string;
  app_name: string;
  platform: string;
  version: string;
  build_number: number;
  download_url: string;
  release_notes: string | null;
  is_mandatory: boolean | null;
  is_active: boolean | null;
  rollout_percentage: number | null;
}

export function ReleaseRowActions({ release }: { release: ReleaseRow }) {
  const [editOpen, setEditOpen] = useState(false);
  const [rollout, setRollout] = useState(release.rollout_percentage ?? 100);
  const [mandatory, setMandatory] = useState(release.is_mandatory ?? false);
  const [notes, setNotes] = useState(release.release_notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const toggleActive = () => {
    setError(null);
    startTransition(async () => {
      const r = await updateReleaseAction({
        id: release.id,
        appId: release.app_name,
        version: release.version,
        buildNumber: release.build_number,
        isActive: !release.is_active,
      });
      if (r.ok) router.refresh();
      else setError(r.error ?? "Toggle failed.");
    });
  };

  const saveEdit = () => {
    setError(null);
    startTransition(async () => {
      const r = await updateReleaseAction({
        id: release.id,
        appId: release.app_name,
        version: release.version,
        buildNumber: release.build_number,
        rolloutPercentage: rollout,
        isMandatory: mandatory,
        releaseNotes: notes,
      });
      if (r.ok) {
        setEditOpen(false);
        router.refresh();
      } else {
        setError(r.error ?? "Update failed.");
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {error ? <Mono className="text-[0.65rem]" style={{ color: "var(--status-danger-fg)" }}>{error}</Mono> : null}

      <button
        type="button"
        onClick={toggleActive}
        disabled={pending}
        className="hairline h-8 bg-bg px-3 text-xs text-muted transition-colors hover:text-ink disabled:opacity-40"
      >
        {release.is_active ? "Deactivate" : "Activate"}
      </button>

      <button
        type="button"
        onClick={() => setEditOpen(true)}
        className="hairline h-8 bg-bg px-3 text-xs text-muted transition-colors hover:text-ink"
      >
        Edit
      </button>

      <ActionDialog
        label="Delete"
        title={`Delete ${release.app_name} v${release.version}?`}
        description={`Deletes the release row and its ZIP from storage (build ${release.build_number}, ${release.platform}). This cannot be undone — devices that already downloaded keep working, but new downloads fail.`}
        confirmLabel="Delete release"
        danger
        requireText="DELETE"
        action={deleteReleaseAction.bind(null, {
          id: release.id,
          appId: release.app_name,
          version: release.version,
          buildNumber: release.build_number,
          downloadUrl: release.download_url,
        })}
      />

      {editOpen ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/30 px-4"
          onClick={() => !pending && setEditOpen(false)}
          role="presentation"
        >
          <div
            className="hairline w-full max-w-md bg-card shadow-lift"
            role="dialog"
            aria-modal="true"
            aria-label="Edit release"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hairline-b px-4 py-3">
              <h3 className="text-sm font-semibold text-ink">
                Edit · {release.app_name} v{release.version} ({release.platform})
              </h3>
            </div>
            <div className="grid gap-4 px-4 py-4">
              <Field label="Rollout %" htmlFor="er-rollout">
                <Input id="er-rollout" type="number" min={1} max={100} value={rollout} onChange={(e) => setRollout(Number(e.target.value))} />
              </Field>
              <label className="flex items-center gap-2 text-sm text-muted">
                <input type="checkbox" checked={mandatory} onChange={(e) => setMandatory(e.target.checked)} className="accent-[var(--color-ink)]" />
                Mandatory update
              </label>
              <Field label="Release notes" htmlFor="er-notes">
                <Input id="er-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
              {error ? (
                <p role="alert" className="text-sm" style={{ color: "var(--status-danger-fg)" }}>
                  {error}
                </p>
              ) : null}
            </div>
            <div className="hairline-t flex justify-end gap-2 bg-surface-2/50 px-4 py-3">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                disabled={pending}
                className="hairline h-8 bg-bg px-3 text-xs text-muted transition-colors hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEdit}
                disabled={pending}
                className="h-8 bg-ink px-3 text-xs font-medium text-bg disabled:opacity-40"
              >
                {pending ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
