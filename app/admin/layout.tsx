import Link from "next/link";
import { signOut } from "@/app/admin/login/actions";
import { firstAdminHomePath } from "@/lib/analytics/auth";
import { getAdminFlags } from "@/lib/inspo/auth";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isGuideAdmin, isInspoAdmin, isAnalyticsAdmin } =
    await getAdminFlags();

  if (!user || (!isGuideAdmin && !isInspoAdmin && !isAnalyticsAdmin)) {
    return <>{children}</>;
  }

  const home = firstAdminHomePath({
    isGuideAdmin,
    isInspoAdmin,
    isAnalyticsAdmin,
  });

  return (
    <div className="min-h-screen bg-[#000000] text-[#FFFFFF]">
      <header className="border-b border-[rgba(255,255,255,0.16)] bg-[#000000]/90">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-6">
            <Link
              href={home}
              className="text-sm tracking-[0.14em]"
              style={{ fontFamily: "Aboreto, serif" }}
            >
              BUILDERIY ADMIN
            </Link>
            {isGuideAdmin ? (
              <Link
                href="/admin/guides"
                className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
              >
                Guides
              </Link>
            ) : null}
            {isInspoAdmin ? (
              <Link
                href="/admin/inspo"
                className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
              >
                Inspo
              </Link>
            ) : null}
            {isAnalyticsAdmin ? (
              <Link
                href="/admin/analytics"
                className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
              >
                Analytics
              </Link>
            ) : null}
          </div>
          <form action={signOut}>
            <button
              type="submit"
              className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>
      <div className="mx-auto w-full max-w-5xl px-6 py-10">{children}</div>
    </div>
  );
}
