import Link from "next/link";
import { notFound } from "next/navigation";
import InspoCollectionForm from "@/app/admin/inspo/InspoCollectionForm";
import { requireInspoAdmin } from "@/lib/inspo/auth";
import { createInspoSignedUrl, createInspoSignedUrlMap } from "@/lib/inspo/storage";
import type {
  InspoCollectionRow,
  InspoPhotographRow,
  InspoPhotographWithUrl,
} from "@/lib/inspo/types";

export default async function EditInspoCollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { supabase } = await requireInspoAdmin();
  const { id } = await params;
  const query = await searchParams;

  const { data, error } = await supabase
    .from("inspo_collections")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    notFound();
  }

  const collection = data as InspoCollectionRow;

  const { data: photoRows } = await supabase
    .from("inspo_photographs")
    .select("*")
    .eq("collection_id", id)
    .is("removed_from_discovery_at", null)
    .order("sort_order", { ascending: true });

  const photographs = (photoRows || []) as InspoPhotographRow[];
  const signedMap = await createInspoSignedUrlMap(
    supabase,
    photographs.map((photo) => photo.image_path),
  );
  const coverSignedUrl = await createInspoSignedUrl(
    supabase,
    collection.cover_image_path,
  );

  const photographsWithUrls: InspoPhotographWithUrl[] = photographs.map(
    (photo) => ({
      ...photo,
      signed_url: signedMap[photo.image_path] || null,
    }),
  );

  return (
    <div>
      <div className="mb-8 flex items-center justify-between gap-4">
        <h1
          className="text-2xl tracking-[0.14em]"
          style={{ fontFamily: "Aboreto, serif" }}
        >
          {collection.is_featured ? "EDIT FEATURED" : "EDIT COLLECTION"}
        </h1>
        <Link
          href="/admin/inspo"
          className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
        >
          Back
        </Link>
      </div>
      <InspoCollectionForm
        collection={collection}
        photographs={photographsWithUrls}
        coverSignedUrl={coverSignedUrl}
        error={query.error || null}
        saved={query.saved === "1"}
      />
    </div>
  );
}
