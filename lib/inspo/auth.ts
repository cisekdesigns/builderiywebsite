import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireInspoAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_inspo_admin")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.is_inspo_admin) {
    await supabase.auth.signOut();
    redirect("/admin/login?error=unauthorized");
  }

  return { supabase, user };
}

export async function getAdminFlags() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      supabase,
      user: null,
      isGuideAdmin: false,
      isInspoAdmin: false,
      isAnalyticsAdmin: false,
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_guide_admin, is_inspo_admin, is_analytics_admin")
    .eq("id", user.id)
    .maybeSingle();

  return {
    supabase,
    user,
    isGuideAdmin: Boolean(profile?.is_guide_admin),
    isInspoAdmin: Boolean(profile?.is_inspo_admin),
    isAnalyticsAdmin: Boolean(profile?.is_analytics_admin),
  };
}
