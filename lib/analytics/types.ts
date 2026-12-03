export type AnalyticsRange =
  | "today"
  | "yesterday"
  | "last_7_days"
  | "last_30_days";

export type AnalyticsPlatformFilter = "ios" | "android" | "";

export type AnalyticsDashboardSummary = {
  range: string;
  range_label: string;
  range_start: string;
  range_end: string;
  platform: string | null;
  app_version: string | null;
  timezone: string;
  metrics: {
    newly_tracked_installations: number;
    unique_active_installations: number;
    returning_visitors: number;
    new_registered_accounts: number;
    tracked_registrations: number;
    tracked_registration_conversion_rate: number | null;
    auth_attempts: number;
    auth_succeeded: number;
    auth_failed: number;
    auth_cancelled: number;
    auth_incomplete: number;
  };
  notes: Record<string, string>;
};

export type AnalyticsAuthMethodRow = {
  auth_method: "apple" | "google" | "email";
  auth_attempts: number;
  auth_succeeded: number;
  auth_failed: number;
  auth_cancelled: number;
  auth_incomplete: number;
};

export type AnalyticsErrorRow = {
  error_code: string;
  error_description: string;
  platform: string;
  app_version: string | null;
  auth_method: string | null;
  occurrence_count: number;
  last_occurrence_at: string;
};

export type AnalyticsInstallationRow = {
  installation_id: string;
  platform: string;
  app_version: string | null;
  build_number: string | null;
  os_version: string | null;
  first_seen_at: string;
  last_seen_at: string;
  has_linked_user: boolean;
  ever_attempted_auth: boolean;
  ever_auth_failed: boolean;
  ever_auth_succeeded: boolean;
  viewed_auth_screens: boolean;
  registered_from_tracking: boolean;
  last_activity_in_range: string | null;
};

export type AnalyticsJourneyEvent = {
  event_id: string;
  event_name: string;
  occurred_at: string;
  received_at: string;
  platform: string;
  app_version: string | null;
  build_number: string | null;
  os_version: string | null;
  auth_method: string | null;
  attempt_id: string | null;
  error_code: string | null;
  error_description: string | null;
  has_user: boolean;
};

export const ANALYTICS_RANGE_OPTIONS: { value: AnalyticsRange; label: string }[] =
  [
    { value: "today", label: "Today" },
    { value: "yesterday", label: "Yesterday" },
    { value: "last_7_days", label: "Last 7 Days" },
    { value: "last_30_days", label: "Last 30 Days" },
  ];
