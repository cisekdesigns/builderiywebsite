import Link from "next/link";
import { setAnalyticsCollectionEnabled } from "@/app/admin/analytics/actions";
import { requireAnalyticsAdmin } from "@/lib/analytics/auth";
import {
  ANALYTICS_RANGE_OPTIONS,
  type AnalyticsAuthMethodRow,
  type AnalyticsDashboardSummary,
  type AnalyticsErrorRow,
  type AnalyticsInstallationRow,
  type AnalyticsRange,
} from "@/lib/analytics/types";

function parseRange(value: string | undefined): AnalyticsRange {
  if (
    value === "today" ||
    value === "yesterday" ||
    value === "last_7_days" ||
    value === "last_30_days"
  ) {
    return value;
  }
  return "last_7_days";
}

function parsePlatform(value: string | undefined): "" | "ios" | "android" {
  if (value === "ios" || value === "android") return value;
  return "";
}

function formatNumber(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US").format(value);
}

function formatPercent(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value}%`;
}

function formatTimestamp(value: string | null | undefined) {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "America/New_York",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function MetricCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-[1.25rem] border border-[#2A2A2A] bg-[#121212] px-5 py-4">
      <p className="text-xs uppercase tracking-[0.18em] text-[#9A9A9A]">
        {label}
      </p>
      <p className="mt-3 text-2xl text-[#FFFFFF]">{value}</p>
      {hint ? <p className="mt-2 text-xs text-[#9A9A9A]">{hint}</p> : null}
    </div>
  );
}

function journeyStatus(row: AnalyticsInstallationRow) {
  if (row.registered_from_tracking) return "Registered";
  if (row.ever_auth_failed) return "Auth errors";
  if (row.ever_attempted_auth) return "Attempted auth";
  if (row.viewed_auth_screens) return "Viewed auth screens";
  return "No registration attempt";
}

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{
    range?: string;
    platform?: string;
    app_version?: string;
    error?: string;
    saved?: string;
    notice?: string;
    offset?: string;
  }>;
}) {
  const { supabase } = await requireAnalyticsAdmin();
  const query = await searchParams;

  const range = parseRange(query.range);
  const platform = parsePlatform(query.platform);
  const appVersion = (query.app_version || "").trim();
  const offset = Math.max(0, Number.parseInt(query.offset || "0", 10) || 0);
  const pageSize = 25;

  const filterArgs = {
    p_range: range,
    p_platform: platform || null,
    p_app_version: appVersion || null,
  };

  const [
    settingsResult,
    versionsResult,
    summaryResult,
    breakdownResult,
    errorsResult,
    installationsResult,
  ] = await Promise.all([
    supabase.rpc("admin_get_analytics_settings"),
    supabase.rpc("admin_analytics_app_versions"),
    supabase.rpc("admin_analytics_dashboard_summary", filterArgs),
    supabase.rpc("admin_analytics_auth_breakdown", filterArgs),
    supabase.rpc("admin_analytics_error_log", {
      ...filterArgs,
      p_limit: 50,
    }),
    supabase.rpc("admin_analytics_list_installations", {
      ...filterArgs,
      p_limit: pageSize,
      p_offset: offset,
    }),
  ]);

  const settingsRow = Array.isArray(settingsResult.data)
    ? settingsResult.data[0]
    : settingsResult.data;
  const collectionEnabled = Boolean(settingsRow?.collection_enabled);
  const retentionDays = settingsRow?.retention_days ?? 90;

  const appVersions = ((versionsResult.data || []) as { app_version: string }[])
    .map((row) => row.app_version)
    .filter(Boolean);

  const summary = summaryResult.data as AnalyticsDashboardSummary | null;
  const metrics = summary?.metrics;
  const methods = ((breakdownResult.data as { methods?: AnalyticsAuthMethodRow[] } | null)
    ?.methods || []) as AnalyticsAuthMethodRow[];
  const errors = ((errorsResult.data as { errors?: AnalyticsErrorRow[] } | null)
    ?.errors || []) as AnalyticsErrorRow[];
  const installationsPayload = installationsResult.data as {
    installations?: AnalyticsInstallationRow[];
    total_count?: number;
  } | null;
  const installations = (installationsPayload?.installations ||
    []) as AnalyticsInstallationRow[];
  const totalInstallations = installationsPayload?.total_count || 0;

  const buildHref = (overrides: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const next = {
      range,
      platform,
      app_version: appVersion,
      offset,
      ...overrides,
    };
    if (next.range) params.set("range", String(next.range));
    if (next.platform) params.set("platform", String(next.platform));
    if (next.app_version) params.set("app_version", String(next.app_version));
    if (Number(next.offset) > 0) params.set("offset", String(next.offset));
    const qs = params.toString();
    return qs ? `/admin/analytics?${qs}` : "/admin/analytics";
  };

  const loadError =
    settingsResult.error?.message ||
    versionsResult.error?.message ||
    summaryResult.error?.message ||
    breakdownResult.error?.message ||
    errorsResult.error?.message ||
    installationsResult.error?.message ||
    null;

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl tracking-[0.14em]"
            style={{ fontFamily: "Aboreto, serif" }}
          >
            ANALYTICS ADMIN
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#9A9A9A]">
            Staging visitor and authentication monitoring. Newly tracked
            installations measure first analytics contact, not store downloads.
            Day windows use America/New_York.
          </p>
        </div>
      </div>

      {query.error ? (
        <p className="rounded-xl border border-[#A64632]/50 bg-[#A64632]/15 px-4 py-3 text-sm text-[#EDEBE4]">
          {query.error}
        </p>
      ) : null}
      {query.saved === "1" ? (
        <p className="rounded-xl border border-[#3DDC84]/40 bg-[#3DDC84]/10 px-4 py-3 text-sm text-[#EDEBE4]">
          {query.notice === "collection_disabled"
            ? "Analytics collection disabled. Mobile clients will discard queued events on the next ingest response."
            : "Analytics collection enabled."}
        </p>
      ) : null}
      {loadError ? (
        <p className="rounded-xl border border-[#A64632]/50 bg-[#A64632]/15 px-4 py-3 text-sm text-[#EDEBE4]">
          Failed to load analytics: {loadError}
        </p>
      ) : null}

      <section className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] px-5 py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
              Collection kill switch
            </h2>
            <p className="mt-3 text-sm text-[#EDEBE4]">
              Status:{" "}
              <span className="text-[#FFFFFF]">
                {collectionEnabled ? "Enabled" : "Disabled"}
              </span>
              {" · "}
              Retention {retentionDays} days
            </p>
            <p className="mt-2 max-w-xl text-xs text-[#9A9A9A]">
              Disabling stops ingest without an app release. Existing Guide Admin
              and Inspo Admin flows are unaffected.
            </p>
          </div>
          <form action={setAnalyticsCollectionEnabled}>
            <input
              type="hidden"
              name="enabled"
              value={collectionEnabled ? "false" : "true"}
            />
            <button
              type="submit"
              className={
                collectionEnabled
                  ? "rounded-xl border border-[#A64632]/60 bg-[#A64632]/15 px-4 py-2 text-sm text-[#EDEBE4] transition hover:bg-[#A64632]/25"
                  : "rounded-xl border border-[#D8D6D1] bg-[#E6E1D8] px-4 py-2 text-sm font-medium text-[#1F1E1C] transition hover:bg-[#EDEBE4]"
              }
            >
              {collectionEnabled ? "Disable collection" : "Enable collection"}
            </button>
          </form>
        </div>
      </section>

      <section className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] px-5 py-5">
        <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
          Filters
        </h2>
        <form method="get" className="mt-4 flex flex-wrap items-end gap-3">
          <label className="space-y-2 text-sm text-[#9A9A9A]">
            <span className="block text-xs uppercase tracking-[0.16em]">
              Range
            </span>
            <select
              name="range"
              defaultValue={range}
              className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-3 py-2 text-[#EDEBE4]"
            >
              {ANALYTICS_RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-2 text-sm text-[#9A9A9A]">
            <span className="block text-xs uppercase tracking-[0.16em]">
              Platform
            </span>
            <select
              name="platform"
              defaultValue={platform}
              className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-3 py-2 text-[#EDEBE4]"
            >
              <option value="">All</option>
              <option value="ios">iOS</option>
              <option value="android">Android</option>
            </select>
          </label>
          <label className="space-y-2 text-sm text-[#9A9A9A]">
            <span className="block text-xs uppercase tracking-[0.16em]">
              App version
            </span>
            <select
              name="app_version"
              defaultValue={appVersion}
              className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-3 py-2 text-[#EDEBE4]"
            >
              <option value="">All</option>
              {appVersions.map((version) => (
                <option key={version} value={version}>
                  {version}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="rounded-xl border border-[#D8D6D1] bg-[#E6E1D8] px-4 py-2 text-sm font-medium text-[#1F1E1C] transition hover:bg-[#EDEBE4]"
          >
            Apply
          </button>
        </form>
        {summary ? (
          <p className="mt-3 text-xs text-[#9A9A9A]">
            {summary.range_label}: {formatTimestamp(summary.range_start)} →{" "}
            {formatTimestamp(summary.range_end)} ({summary.timezone})
          </p>
        ) : null}
      </section>

      <section className="space-y-4">
        <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
          Overview
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard
            label="Newly tracked installations"
            value={formatNumber(metrics?.newly_tracked_installations)}
            hint="First analytics contact — not downloads"
          />
          <MetricCard
            label="Unique active installations"
            value={formatNumber(metrics?.unique_active_installations)}
          />
          <MetricCard
            label="Returning visitors"
            value={formatNumber(metrics?.returning_visitors)}
            hint="Active now, first seen before this range"
          />
          <MetricCard
            label="New registered accounts"
            value={formatNumber(metrics?.new_registered_accounts)}
            hint="Authoritative auth.users count (all platforms)"
          />
          <MetricCard
            label="Tracked visitor registrations"
            value={formatNumber(metrics?.tracked_registrations)}
            hint="Same newly-tracked installation cohort"
          />
          <MetricCard
            label="Tracked registration conversion"
            value={formatPercent(
              metrics?.tracked_registration_conversion_rate ?? null,
            )}
            hint="Tracked registrations ÷ newly tracked installations"
          />
          <MetricCard
            label="Authentication attempts"
            value={formatNumber(metrics?.auth_attempts)}
            hint="Distinct attempt_id"
          />
          <MetricCard
            label="Successful authentications"
            value={formatNumber(metrics?.auth_succeeded)}
            hint="Distinct attempt_id"
          />
          <MetricCard
            label="Failed authentications"
            value={formatNumber(metrics?.auth_failed)}
            hint="Distinct attempt_id"
          />
          <MetricCard
            label="Cancelled authentications"
            value={formatNumber(metrics?.auth_cancelled)}
            hint="Distinct attempt_id"
          />
          <MetricCard
            label="Incomplete authentication attempts"
            value={formatNumber(metrics?.auth_incomplete)}
            hint="Distinct attempt_id"
          />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
          Authentication by method
        </h2>
        <div className="overflow-x-auto rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212]">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[#2A2A2A] text-xs uppercase tracking-[0.16em] text-[#9A9A9A]">
              <tr>
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 font-medium">Attempts</th>
                <th className="px-5 py-3 font-medium">Succeeded</th>
                <th className="px-5 py-3 font-medium">Failed</th>
                <th className="px-5 py-3 font-medium">Cancelled</th>
                <th className="px-5 py-3 font-medium">Incomplete</th>
              </tr>
            </thead>
            <tbody>
              {methods.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-6 text-sm text-[#9A9A9A]"
                  >
                    No authentication activity in this range.
                  </td>
                </tr>
              ) : (
                methods.map((row) => (
                  <tr
                    key={row.auth_method}
                    className="border-t border-[#2A2A2A]"
                  >
                    <td className="px-5 py-3 capitalize text-[#FFFFFF]">
                      {row.auth_method}
                    </td>
                    <td className="px-5 py-3 text-[#EDEBE4]">
                      {formatNumber(row.auth_attempts)}
                    </td>
                    <td className="px-5 py-3 text-[#EDEBE4]">
                      {formatNumber(row.auth_succeeded)}
                    </td>
                    <td className="px-5 py-3 text-[#EDEBE4]">
                      {formatNumber(row.auth_failed)}
                    </td>
                    <td className="px-5 py-3 text-[#EDEBE4]">
                      {formatNumber(row.auth_cancelled)}
                    </td>
                    <td className="px-5 py-3 text-[#EDEBE4]">
                      {formatNumber(row.auth_incomplete)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
          Authentication error log
        </h2>
        <div className="overflow-x-auto rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212]">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-[#2A2A2A] text-xs uppercase tracking-[0.16em] text-[#9A9A9A]">
              <tr>
                <th className="px-5 py-3 font-medium">Code</th>
                <th className="px-5 py-3 font-medium">Description</th>
                <th className="px-5 py-3 font-medium">Method</th>
                <th className="px-5 py-3 font-medium">Platform</th>
                <th className="px-5 py-3 font-medium">Version</th>
                <th className="px-5 py-3 font-medium">Count</th>
                <th className="px-5 py-3 font-medium">Last</th>
              </tr>
            </thead>
            <tbody>
              {errors.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-6 text-sm text-[#9A9A9A]"
                  >
                    No failed authentication events in this range.
                  </td>
                </tr>
              ) : (
                errors.map((row, index) => (
                  <tr
                    key={`${row.error_code}-${row.error_description}-${row.platform}-${row.app_version}-${row.auth_method}-${index}`}
                    className="border-t border-[#2A2A2A]"
                  >
                    <td className="px-5 py-3 text-[#FFFFFF]">{row.error_code}</td>
                    <td className="max-w-xs px-5 py-3 text-[#EDEBE4]">
                      {row.error_description || "—"}
                    </td>
                    <td className="px-5 py-3 capitalize text-[#EDEBE4]">
                      {row.auth_method || "—"}
                    </td>
                    <td className="px-5 py-3 uppercase text-[#EDEBE4]">
                      {row.platform}
                    </td>
                    <td className="px-5 py-3 text-[#EDEBE4]">
                      {row.app_version || "—"}
                    </td>
                    <td className="px-5 py-3 text-[#EDEBE4]">
                      {formatNumber(row.occurrence_count)}
                    </td>
                    <td className="px-5 py-3 text-[#EDEBE4]">
                      {formatTimestamp(row.last_occurrence_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
              Installation journeys
            </h2>
            <p className="mt-2 text-sm text-[#9A9A9A]">
              Inspect anonymous installations to separate visitors who never
              attempted registration from those who hit auth errors.
            </p>
          </div>
          <p className="text-xs text-[#9A9A9A]">
            Showing {installations.length} of {formatNumber(totalInstallations)}
          </p>
        </div>

        <div className="space-y-3">
          {installations.length === 0 ? (
            <p className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] p-6 text-sm text-[#9A9A9A]">
              No active installations in this filtered range.
            </p>
          ) : (
            installations.map((row) => (
              <div
                key={row.installation_id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[1.25rem] border border-[#2A2A2A] bg-[#121212] px-5 py-4"
              >
                <div>
                  <p className="font-mono text-sm text-[#FFFFFF]">
                    {row.installation_id.slice(0, 8)}…
                  </p>
                  <p className="mt-1 text-xs uppercase tracking-[0.16em] text-[#9A9A9A]">
                    {row.platform}
                    {row.app_version ? ` · ${row.app_version}` : ""}
                    {" · "}
                    {journeyStatus(row)}
                  </p>
                  <p className="mt-2 text-xs text-[#9A9A9A]">
                    First seen {formatTimestamp(row.first_seen_at)} · Last in
                    range {formatTimestamp(row.last_activity_in_range)}
                  </p>
                </div>
                <Link
                  href={`/admin/analytics/installations/${row.installation_id}?range=${range}${platform ? `&platform=${platform}` : ""}${appVersion ? `&app_version=${encodeURIComponent(appVersion)}` : ""}`}
                  className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-4 py-2 text-sm text-[#EDEBE4] transition hover:border-[#D8D6D1]"
                >
                  Inspect
                </Link>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          {offset > 0 ? (
            <Link
              href={buildHref({ offset: Math.max(0, offset - pageSize) })}
              className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          {offset + pageSize < totalInstallations ? (
            <Link
              href={buildHref({ offset: offset + pageSize })}
              className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
            >
              Next
            </Link>
          ) : (
            <span />
          )}
        </div>
      </section>
    </div>
  );
}
