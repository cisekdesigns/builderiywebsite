import Link from "next/link";
import { requireAnalyticsAdmin } from "@/lib/analytics/auth";
import type { AnalyticsJourneyEvent } from "@/lib/analytics/types";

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

export default async function AdminAnalyticsInstallationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    range?: string;
    platform?: string;
    app_version?: string;
  }>;
}) {
  const { supabase } = await requireAnalyticsAdmin();
  const { id } = await params;
  const query = await searchParams;

  const backParams = new URLSearchParams();
  if (query.range) backParams.set("range", query.range);
  if (query.platform) backParams.set("platform", query.platform);
  if (query.app_version) backParams.set("app_version", query.app_version);
  const backHref = backParams.toString()
    ? `/admin/analytics?${backParams.toString()}`
    : "/admin/analytics";

  const { data, error } = await supabase.rpc(
    "admin_analytics_installation_journey",
    { p_installation_id: id },
  );

  const payload = data as {
    found?: boolean;
    installation?: {
      installation_id: string;
      platform: string;
      app_version: string | null;
      build_number: string | null;
      os_version: string | null;
      first_seen_at: string;
      last_seen_at: string;
      has_linked_user: boolean;
      registered_from_tracking: boolean;
    };
    events?: AnalyticsJourneyEvent[];
    notes?: Record<string, string>;
  } | null;

  if (error) {
    return (
      <div className="space-y-6">
        <Link
          href={backHref}
          className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
        >
          ← Analytics
        </Link>
        <p className="rounded-xl border border-[#A64632]/50 bg-[#A64632]/15 px-4 py-3 text-sm text-[#EDEBE4]">
          Failed to load journey: {error.message}
        </p>
      </div>
    );
  }

  if (!payload?.found || !payload.installation) {
    return (
      <div className="space-y-6">
        <Link
          href={backHref}
          className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
        >
          ← Analytics
        </Link>
        <p className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] p-6 text-sm text-[#9A9A9A]">
          Installation not found.
        </p>
      </div>
    );
  }

  const installation = payload.installation;
  const events = payload.events || [];
  const attemptedAuth = events.some(
    (event) => event.event_name === "auth_attempted",
  );
  const hadAuthFailure = events.some(
    (event) => event.event_name === "auth_failed",
  );
  const viewedAuth = events.some(
    (event) =>
      event.event_name === "sign_in_screen_viewed" ||
      event.event_name === "create_account_screen_viewed",
  );

  let summary = "No registration attempt";
  if (installation.registered_from_tracking) {
    summary = "Registered from tracked visitor cohort";
  } else if (hadAuthFailure) {
    summary = "Encountered authentication errors";
  } else if (attemptedAuth) {
    summary = "Attempted authentication without registration";
  } else if (viewedAuth) {
    summary = "Viewed auth screens without attempting";
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link
          href={backHref}
          className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
        >
          ← Analytics
        </Link>
        <h1
          className="text-2xl tracking-[0.14em]"
          style={{ fontFamily: "Aboreto, serif" }}
        >
          INSTALLATION JOURNEY
        </h1>
        <p className="font-mono text-sm text-[#EDEBE4]">
          {installation.installation_id}
        </p>
      </div>

      <section className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] px-5 py-5">
        <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
          Summary
        </h2>
        <p className="mt-3 text-lg text-[#FFFFFF]">{summary}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <p className="text-sm text-[#9A9A9A]">
            Platform:{" "}
            <span className="uppercase text-[#EDEBE4]">
              {installation.platform}
            </span>
          </p>
          <p className="text-sm text-[#9A9A9A]">
            App version:{" "}
            <span className="text-[#EDEBE4]">
              {installation.app_version || "—"}
              {installation.build_number
                ? ` (${installation.build_number})`
                : ""}
            </span>
          </p>
          <p className="text-sm text-[#9A9A9A]">
            OS:{" "}
            <span className="text-[#EDEBE4]">
              {installation.os_version || "—"}
            </span>
          </p>
          <p className="text-sm text-[#9A9A9A]">
            Linked user:{" "}
            <span className="text-[#EDEBE4]">
              {installation.has_linked_user ? "Yes" : "No"}
            </span>
          </p>
          <p className="text-sm text-[#9A9A9A]">
            First seen:{" "}
            <span className="text-[#EDEBE4]">
              {formatTimestamp(installation.first_seen_at)}
            </span>
          </p>
          <p className="text-sm text-[#9A9A9A]">
            Last seen:{" "}
            <span className="text-[#EDEBE4]">
              {formatTimestamp(installation.last_seen_at)}
            </span>
          </p>
        </div>
        <p className="mt-4 text-xs text-[#9A9A9A]">
          first_seen_at is first analytics contact, not a store download
          timestamp. No emails, tokens, or raw auth payloads are shown.
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
          Event timeline
        </h2>
        <div className="space-y-3">
          {events.length === 0 ? (
            <p className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] p-6 text-sm text-[#9A9A9A]">
              No events recorded for this installation.
            </p>
          ) : (
            events.map((event) => (
              <div
                key={event.event_id}
                className="rounded-[1.25rem] border border-[#2A2A2A] bg-[#121212] px-5 py-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm text-[#FFFFFF]">{event.event_name}</p>
                    <p className="mt-1 text-xs uppercase tracking-[0.16em] text-[#9A9A9A]">
                      {event.platform}
                      {event.app_version ? ` · ${event.app_version}` : ""}
                      {event.auth_method
                        ? ` · ${event.auth_method}`
                        : ""}
                    </p>
                  </div>
                  <p className="text-xs text-[#9A9A9A]">
                    {formatTimestamp(event.occurred_at)}
                  </p>
                </div>
                {event.attempt_id ? (
                  <p className="mt-3 font-mono text-xs text-[#9A9A9A]">
                    attempt_id {event.attempt_id}
                  </p>
                ) : null}
                {event.error_code || event.error_description ? (
                  <p className="mt-2 text-sm text-[#EDEBE4]">
                    {event.error_code || "unknown"}
                    {event.error_description
                      ? `: ${event.error_description}`
                      : ""}
                  </p>
                ) : null}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
