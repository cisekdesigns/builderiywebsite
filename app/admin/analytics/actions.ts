"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAnalyticsAdmin } from "@/lib/analytics/auth";

export async function setAnalyticsCollectionEnabled(formData: FormData) {
  const { supabase } = await requireAnalyticsAdmin();
  const enabledRaw = String(formData.get("enabled") || "");
  const enabled = enabledRaw === "true";

  const { error } = await supabase.rpc(
    "admin_set_analytics_collection_enabled",
    { enabled },
  );

  if (error) {
    redirect(
      `/admin/analytics?error=${encodeURIComponent(error.message || "kill_switch_failed")}`,
    );
  }

  revalidatePath("/admin/analytics");
  redirect(
    `/admin/analytics?saved=1&notice=${enabled ? "collection_enabled" : "collection_disabled"}`,
  );
}
