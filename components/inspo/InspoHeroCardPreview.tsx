"use client";

import { Aboreto } from "next/font/google";

/**
 * Live visual twin of mobile `components/inspo/InspoHeroCard.tsx`.
 * Width mirrors an iPhone-class content column: 390 − 16×2 horizontal padding.
 */
export const INSPO_HERO_PREVIEW_WIDTH_PX = 358;

const EYEBROW = "EXPLORE THE POSSIBILITIES";
const CTA_LABEL = "EXPLORE COLLECTION →";

const aboreto = Aboreto({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
});

type InspoHeroCardPreviewProps = {
  title: string;
  description: string;
  coverImageUrl: string | null;
};

export default function InspoHeroCardPreview({
  title,
  description,
  coverImageUrl,
}: InspoHeroCardPreviewProps) {
  const displayTitle = title.trim() || "Collection title";
  const displayDescription =
    description.trim() || "Short description that wraps like the app.";

  return (
    <div className="space-y-3">
      <p className="text-xs uppercase tracking-[0.22em] text-[#9A9A9A]">
        Hero Card Preview
      </p>
      <div
        className={aboreto.className}
        style={{
          width: INSPO_HERO_PREVIEW_WIDTH_PX,
          maxWidth: "100%",
          borderRadius: 24,
          overflow: "hidden",
          backgroundColor: "#121212",
          borderWidth: 1,
          borderStyle: "solid",
          borderColor: "rgba(237,235,228,0.14)",
        }}
      >
        <div
          style={{
            width: "100%",
            aspectRatio: "4 / 3",
            backgroundColor: "#1C1C1C",
            position: "relative",
          }}
        >
          {coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverImageUrl}
              alt=""
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
              }}
            />
          ) : (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "rgba(237,235,228,0.35)",
                fontSize: 11,
                letterSpacing: 1.2,
              }}
            >
              Cover image
            </div>
          )}
        </div>

        <div
          style={{
            backgroundColor: "#0E0E0E",
            paddingLeft: 18,
            paddingRight: 18,
            paddingTop: 18,
            paddingBottom: 20,
          }}
        >
          <p
            style={{
              fontSize: 10,
              letterSpacing: 1.8,
              color: "rgba(237,235,228,0.55)",
              marginBottom: 10,
              marginTop: 0,
            }}
          >
            {EYEBROW}
          </p>
          <p
            style={{
              fontSize: 22,
              letterSpacing: 0.5,
              color: title.trim() ? "#EDEBE4" : "rgba(237,235,228,0.35)",
              marginBottom: 8,
              marginTop: 0,
              lineHeight: 1.25,
            }}
          >
            {displayTitle}
          </p>
          <p
            style={{
              fontFamily: 'Georgia, "Times New Roman", serif',
              fontSize: 14,
              letterSpacing: 0.35,
              lineHeight: "20px",
              color: description.trim()
                ? "rgba(237,235,228,0.68)"
                : "rgba(237,235,228,0.28)",
              marginBottom: 16,
              marginTop: 0,
            }}
          >
            {displayDescription}
          </p>
          <div style={{ alignSelf: "flex-start", paddingTop: 4, paddingBottom: 4 }}>
            <span
              style={{
                fontSize: 13,
                letterSpacing: 0.8,
                color: "#EDEBE4",
              }}
            >
              {CTA_LABEL}
            </span>
          </div>
        </div>
      </div>
      <p className="text-[10px] text-[#6A6A6A]">
        {INSPO_HERO_PREVIEW_WIDTH_PX}px · matches mobile Featured hero
      </p>
    </div>
  );
}
