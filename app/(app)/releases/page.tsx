import { requireAdmin } from "@/lib/rbac";
import { listReleases, getReleaseStats, type ReleaseFilters } from "@/lib/releases/queries";
import { PublishReleaseForm, ReleaseRowActions, type ReleaseRow } from "./releases-client";
import {
  Badge,
  EmptyState,
  Mono,
  PageBody,
  PageHeader,
  Panel,
  PanelHeader,
  Stat,
  TableWrap,
  Td,
  Th,
  Tag,
  Tr,
} from "@/components/ui";
import { Filters } from "@/components/filters";
import { formatDateTime } from "@/lib/utils";

const RELEASE_APP_OPTIONS = ["sahara_pos", "sahara_kds", "sahara_waiter", "clinic", "ecosystem_admin"];
const RELEASE_PLATFORM_OPTIONS = ["windows", "android", "linux", "macos"];

export const metadata = { title: "Releases" };
export const dynamic = "force-dynamic";

export default async function ReleasesPage({
  searchParams,
}: {
  searchParams: Promise<{ app?: string; platform?: string; active?: string; mandatory?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const filters: ReleaseFilters = {
    app: sp.app,
    platform: sp.platform,
    active: sp.active === "active" || sp.active === "inactive" ? sp.active : "all",
    mandatory: sp.mandatory === "mandatory" ? "mandatory" : "all",
  };

  const [releases, stats] = await Promise.all([listReleases(filters), getReleaseStats()]);

  return (
    <>
      <PageHeader
        eyebrow="Distribution · ops"
        title="Releases"
        description="Publish and manage app releases for the SaharaOS fleet — ZIPs live in Supabase Storage, devices gate on rollout and mandatory flags."
      />

      <PageBody>
        <div className="grid gap-px bg-line sm:grid-cols-4">
          <Stat label="Releases" value={stats.total} meta="all apps & platforms" />
          <Stat label="Active" value={stats.active} meta="downloadable now" />
          <Stat label="Mandatory" value={stats.mandatory} meta="force-update releases" />
          <Stat
            label="Latest versions"
            value={Object.keys(stats.latestByApp).length}
            meta={Object.entries(stats.latestByApp)
              .slice(0, 3)
              .map(([app, v]) => `${app.replace("sahara_", "")} ${v}`)
              .join(" · ") || "—"}
          />
        </div>

        <Panel>
          <PanelHeader title="Publish release" meta="ZIP → storage · audited" />
          <PublishReleaseForm />
        </Panel>

        <Panel>
          <PanelHeader title="All releases" meta={`${releases.length} shown (max 100)`} />
          <Filters
            showSearch={false}
            selects={[
              {
                name: "app",
                label: "App",
                value: sp.app ?? "",
                options: [
                  { value: "", label: "All apps" },
                  ...RELEASE_APP_OPTIONS.map((a) => ({ value: a, label: a })),
                ],
              },
              {
                name: "platform",
                label: "Platform",
                value: sp.platform ?? "",
                options: [
                  { value: "", label: "All platforms" },
                  ...RELEASE_PLATFORM_OPTIONS.map((p) => ({ value: p, label: p })),
                ],
              },
              {
                name: "active",
                label: "Active",
                value: sp.active ?? "all",
                options: [
                  { value: "all", label: "All" },
                  { value: "active", label: "Active" },
                  { value: "inactive", label: "Inactive" },
                ],
              },
              {
                name: "mandatory",
                label: "Mandatory",
                value: sp.mandatory ?? "all",
                options: [
                  { value: "all", label: "All" },
                  { value: "mandatory", label: "Mandatory only" },
                ],
              },
            ]}
          />
          {releases.length === 0 ? (
            <EmptyState
              title="No releases match."
              description="Publish the first build above, or adjust the filters."
            />
          ) : (
            <TableWrap>
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <Th>App / Platform</Th>
                    <Th>Version</Th>
                    <Th>Status</Th>
                    <Th>Rollout</Th>
                    <Th>Size</Th>
                    <Th>Checksum</Th>
                    <Th>Published</Th>
                    <Th className="text-right">Operations</Th>
                  </tr>
                </thead>
                <tbody>
                  {releases.map((r) => (
                    <Tr key={r.id}>
                      <Td>
                        <Mono className="text-xs font-medium text-ink">{r.app_name}</Mono>
                        <Tag>{r.platform}</Tag>
                      </Td>
                      <Td>
                        <Mono className="text-ink">v{r.version}</Mono>
                        <Mono className="block text-[0.65rem] text-faint">build {r.build_number}</Mono>
                      </Td>
                      <Td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={r.is_active ? "ok" : "neutral"} dot>
                            {r.is_active ? "active" : "inactive"}
                          </Badge>
                          {r.is_mandatory ? <Badge tone="danger">mandatory</Badge> : null}
                        </div>
                      </Td>
                      <Td>
                        <Mono>{r.rollout_percentage ?? 100}%</Mono>
                      </Td>
                      <Td>
                        <Mono>{r.file_size ? `${(r.file_size / 1024 / 1024).toFixed(1)} MB` : "—"}</Mono>
                      </Td>
                      <Td>
                        <Mono title={r.checksum_sha256 ?? undefined} className="text-[0.65rem]">
                          {r.checksum_sha256 ? `${r.checksum_sha256.slice(0, 10)}…` : "—"}
                        </Mono>
                      </Td>
                      <Td>
                        <Mono className="text-[0.65rem]">{formatDateTime(r.published_at ?? r.created_at)}</Mono>
                      </Td>
                      <Td>
                        <ReleaseRowActions
                          release={{
                            id: r.id,
                            app_name: r.app_name,
                            platform: r.platform,
                            version: r.version,
                            build_number: r.build_number,
                            download_url: r.download_url,
                            release_notes: r.release_notes,
                            is_mandatory: r.is_mandatory,
                            is_active: r.is_active,
                            rollout_percentage: r.rollout_percentage,
                          } satisfies ReleaseRow}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </Panel>

      </PageBody>
    </>
  );
}
