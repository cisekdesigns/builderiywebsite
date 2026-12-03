"use server";

import { redirect } from "next/navigation";
import { firstAdminHomePath } from "@/lib/analytics/auth";
import { createClient } from "@/lib/supabase/server";

export async function signInWithPassword(formData: FormData) {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  if (!email || !password) {
    redirect("/admin/login?error=missing");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    redirect("/admin/login?error=invalid");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login?error=invalid");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_guide_admin, is_inspo_admin, is_analytics_admin")
    .eq("id", user.id)
    .maybeSingle();

  const isGuideAdmin = Boolean(profile?.is_guide_admin);
  const isInspoAdmin = Boolean(profile?.is_inspo_admin);
  const isAnalyticsAdmin = Boolean(profile?.is_analytics_admin);

  if (!isGuideAdmin && !isInspoAdmin && !isAnalyticsAdmin) {
    await supabase.auth.signOut();
    redirect("/admin/login?error=unauthorized");
  }

  redirect(
    firstAdminHomePath({ isGuideAdmin, isInspoAdmin, isAnalyticsAdmin }),
  );
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
