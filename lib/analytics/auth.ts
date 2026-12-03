import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireAnalyticsAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_analytics_admin")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.is_analytics_admin) {
    await supabase.auth.signOut();
    redirect("/admin/login?error=unauthorized");
  }

  return { supabase, user };
}

export function firstAdminHomePath(flags: {
  isGuideAdmin: boolean;
  isInspoAdmin: boolean;
  isAnalyticsAdmin: boolean;
}) {
  if (flags.isGuideAdmin) return "/admin/guides";
  if (flags.isInspoAdmin) return "/admin/inspo";
  if (flags.isAnalyticsAdmin) return "/admin/analytics";
  return "/admin/login";
}
