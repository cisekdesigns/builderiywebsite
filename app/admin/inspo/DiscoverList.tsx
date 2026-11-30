"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { reorderDiscoverCollections } from "@/app/admin/inspo/actions";
import type { InspoCollectionRow } from "@/lib/inspo/types";

type DiscoverItem = InspoCollectionRow & { cover_signed_url?: string | null };

export default function DiscoverList({
  collections,
}: {
  collections: DiscoverItem[];
}) {
  const [items, setItems] = useState(collections);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onDrop(toIndex: number) {
    if (dragIndex == null || dragIndex === toIndex) return;
    const next = [...items];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(toIndex, 0, moved);
    setItems(next);
    setDragIndex(null);
    setMessage(null);
    startTransition(async () => {
      const result = await reorderDiscoverCollections(next.map((item) => item.id));
      if (!result.ok) {
        setMessage(result.error);
        setItems(collections);
        return;
      }
      setMessage("Discover order saved.");
    });
  }

  if (items.length === 0) {
    return (
      <p className="rounded-[1.5rem] border border-[#2A2A2A] bg-[#121212] p-6 text-sm text-[#9A9A9A]">
        No Discover More collections yet.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {message ? (
        <p className="text-sm text-[#9A9A9A]">{message}</p>
      ) : null}
      {items.map((collection, index) => (
        <div
          key={collection.id}
          draggable
          onDragStart={() => setDragIndex(index)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => onDrop(index)}
          className="flex flex-wrap items-center justify-between gap-4 rounded-[1.25rem] border border-[#2A2A2A] bg-[#121212] px-5 py-4"
        >
          <div className="flex items-center gap-4">
            {collection.cover_signed_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={collection.cover_signed_url}
                alt=""
                className="h-16 w-10 rounded-lg object-cover"
              />
            ) : (
              <div className="flex h-16 w-10 items-center justify-center rounded-lg bg-[#1C1C1C] text-[10px] text-[#9A9A9A]">
                N/A
              </div>
            )}
            <div>
              <p className="text-base text-[#FFFFFF]">{collection.title}</p>
              <p className="mt-1 text-xs uppercase tracking-[0.16em] text-[#9A9A9A]">
                {collection.status === "published" ? "Published" : "Draft"}
                {pending ? " · Saving order…" : " · Drag to reorder"}
              </p>
            </div>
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
  );
}
