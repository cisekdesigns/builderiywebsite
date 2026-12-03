import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { firstAdminHomePath } from "@/lib/analytics/auth";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isAdminRoute = pathname.startsWith("/admin");
  const isLoginRoute = pathname === "/admin/login";

  if (!isAdminRoute) {
    return supabaseResponse;
  }

  if (!user && !isLoginRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/admin/login";
    return NextResponse.redirect(url);
  }

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_guide_admin, is_inspo_admin, is_analytics_admin")
      .eq("id", user.id)
      .maybeSingle();

    const isGuideAdmin = Boolean(profile?.is_guide_admin);
    const isInspoAdmin = Boolean(profile?.is_inspo_admin);
    const isAnalyticsAdmin = Boolean(profile?.is_analytics_admin);
    const isAnyAdmin = isGuideAdmin || isInspoAdmin || isAnalyticsAdmin;
    const home = firstAdminHomePath({
      isGuideAdmin,
      isInspoAdmin,
      isAnalyticsAdmin,
    });

    if (!isAnyAdmin) {
      await supabase.auth.signOut();
      if (
        !isLoginRoute ||
        request.nextUrl.searchParams.get("error") !== "unauthorized"
      ) {
        const url = request.nextUrl.clone();
        url.pathname = "/admin/login";
        url.searchParams.set("error", "unauthorized");
        return NextResponse.redirect(url);
      }
      return supabaseResponse;
    }

    if (pathname.startsWith("/admin/guides") && !isGuideAdmin) {
      const url = request.nextUrl.clone();
      url.pathname = home;
      return NextResponse.redirect(url);
    }

    if (pathname.startsWith("/admin/inspo") && !isInspoAdmin) {
      const url = request.nextUrl.clone();
      url.pathname = home;
      return NextResponse.redirect(url);
    }

    if (pathname.startsWith("/admin/analytics") && !isAnalyticsAdmin) {
      const url = request.nextUrl.clone();
      url.pathname = home;
      return NextResponse.redirect(url);
    }

    if (isLoginRoute) {
      const url = request.nextUrl.clone();
      url.pathname = home;
      return NextResponse.redirect(url);
    }

    if (pathname === "/admin" || pathname === "/admin/") {
      const url = request.nextUrl.clone();
      url.pathname = home;
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}
