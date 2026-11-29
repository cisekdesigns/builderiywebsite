import Link from "next/link";
import DiscoverList from "@/app/admin/inspo/DiscoverList";
import { requireInspoAdmin } from "@/lib/inspo/auth";
import { createInspoSignedUrlMap } from "@/lib/inspo/storage";
import type { InspoCollectionRow } from "@/lib/inspo/types";

export default async function AdminInspoPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { supabase } = await requireInspoAdmin();
  const query = await searchParams;

  const { data, error } = await supabase
    .from("inspo_collections")
    .select("*")
    .neq("status", "archived")
    .order("is_featured", { ascending: false })
    .order("discover_sort", { ascending: true, nullsFirst: false })
    .order("updated_at", { ascending: false });

  const collections = (data || []) as InspoCollectionRow[];
  const featured = collections.find((item) => item.is_featured) || null;
  const discoverPublished = collections.filter(
    (item) => !item.is_featured && item.status === "published",
  );
  const discoverDrafts = collections.filter(
    (item) => !item.is_featured && item.status !== "published",
  );

  const signedMap = await createInspoSignedUrlMap(
    supabase,
    collections.map((item) => item.cover_image_path),
  );

  const discoverWithUrls = discoverPublished.map((item) => ({
    ...item,
    cover_signed_url: item.cover_image_path
      ? signedMap[item.cover_image_path] || null
      : null,
  }));

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1
          className="text-2xl tracking-[0.14em]"
          style={{ fontFamily: "Aboreto, serif" }}
        >
          INSPO ADMIN
        </h1>
        <Link
          href="/admin/inspo/new"
          className="rounded-2xl border border-[#D8D6D1] bg-[#E6E1D8] px-5 py-2.5 text-sm font-medium text-[#1F1E1C] transition hover:bg-[#EDEBE4]"
        >
          + NEW COLLECTION
        </Link>
      </div>

      {query.error ? (
        <p className="rounded-xl border border-[#A64632]/50 bg-[#A64632]/15 px-4 py-3 text-sm text-[#EDEBE4]">
          {query.error}
        </p>
      ) : null}
      {query.saved === "1" ? (
        <p className="rounded-xl border border-[#3DDC84]/40 bg-[#3DDC84]/10 px-4 py-3 text-sm text-[#EDEBE4]">
          Changes saved.
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-[#A64632]/50 bg-[#A64632]/15 px-4 py-3 text-sm text-[#EDEBE4]">
          Failed to load collections: {error.message}
        </p>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
          Featured
        </h2>
        {featured ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[1.5rem] border border-[#D8D6D1]/30 bg-[#121212] px-5 py-5">
            <div className="flex items-center gap-4">
              {featured.cover_image_path && signedMap[featured.cover_image_path] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={signedMap[featured.cover_image_path]}
                  alt=""
                  className="h-28 w-16 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-28 w-16 items-center justify-center rounded-xl bg-[#1C1C1C] text-xs text-[#9A9A9A]">
                  No cover
                </div>
              )}
              <div>
                <p className="text-lg text-[#FFFFFF]">{featured.title}</p>
                <p className="mt-1 max-w-xl text-sm text-[#9A9A9A]">
                  {featured.description || "No description"}
                </p>
                <p className="mt-2 text-xs uppercase tracking-[0.16em] text-[#EDEBE4]">
                  {featured.status === "published" ? "Published" : "Draft"} · Featured
                </p>
              </div>
            </div>
            <Link
              href={`/admin/inspo/${featured.id}`}
              className="rounded-xl border border-[#D8D6D1] bg-[#E6E1D8] px-4 py-2 text-sm font-medium text-[#1F1E1C]"
            >
              Edit Featured
            </Link>
          </div>
        ) : (
          <p className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] p-6 text-sm text-[#9A9A9A]">
            No Featured collection yet. Publish a collection and use Set as
            Featured.
          </p>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
          Discover More
        </h2>
        <DiscoverList collections={discoverWithUrls} />
      </section>

      {discoverDrafts.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
            Drafts
          </h2>
          <div className="space-y-3">
            {discoverDrafts.map((collection) => (
              <div
                key={collection.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[1.25rem] border border-[#2A2A2A] bg-[#121212] px-5 py-4"
              >
                <div>
                  <p className="text-base text-[#FFFFFF]">{collection.title}</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.16em] text-[#9A9A9A]">
                    Draft
                  </p>
                </div>
                <Link
                  href={`/admin/inspo/${collection.id}`}
                  className="rounded-xl border border-[#2A2A2A] bg-[#1C1C1C] px-4 py-2 text-sm text-[#EDEBE4] transition hover:border-[#D8D6D1]"
                >
                  Edit
                </Link>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
