import Link from "next/link";
import InspoCollectionForm from "@/app/admin/inspo/InspoCollectionForm";
import { requireInspoAdmin } from "@/lib/inspo/auth";

export default async function NewInspoCollectionPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireInspoAdmin();
  const query = await searchParams;

  return (
    <div>
      <div className="mb-8 flex items-center justify-between gap-4">
        <h1
          className="text-2xl tracking-[0.14em]"
          style={{ fontFamily: "Aboreto, serif" }}
        >
          NEW COLLECTION
        </h1>
        <Link
          href="/admin/inspo"
          className="text-sm text-[#9A9A9A] transition hover:text-[#FFFFFF]"
        >
          Back
        </Link>
      </div>
      <InspoCollectionForm error={query.error || null} />
    </div>
  );
}
