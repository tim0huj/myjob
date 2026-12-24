import { ImageResponse } from "next/og";
import { label } from "@/app/report";
import { t, type Lang } from "@/app/text";
import { aiIndicator, type AiType } from "@/lib/aiImpact";
import { aiWeek } from "@/lib/aiWeek";
import { withKo } from "@/lib/koNames";
import { loadShared } from "@/lib/shared";

// The preview picture a chat app or social site shows for a shared report link
// (/r/<id>). Like the result card (components/ShareCardButton.tsx) it holds only the AI
// type, the scores and the largest occupations: never words from the documents.

export const alt = "MYJOB · AI career check-up";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const COLOR: Record<AiType, string> = { risk: "#f06a6b", reorganize: "#e3a21a", grow: "#19c3a0", steady: "#7d86a0" };

// Google Fonts sends a font cut down to exactly the characters asked for, which keeps
// Korean (thousands of glyphs) small. Without it the picture falls back to the built-in
// Latin font, so Korean names would not show: then the English names are used.
async function font(text: string, weight: number): Promise<ArrayBuffer | null> {
  try {
    const css = await fetch(
      `https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@${weight}&text=${encodeURIComponent(text)}`,
      { cache: "force-cache" },
    ).then((response) => (response.ok ? response.text() : ""));
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!url) return null;
    const response = await fetch(url, { cache: "force-cache" });
    return response.ok ? await response.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const saved = process.env.DATABASE_URL ? await loadShared(id) : null;
  const report = saved ? withKo(saved.report) : null;
  const indicator = report ? aiIndicator(report) : null;
  let lang: Lang = saved?.lang === "ko" ? "ko" : "en";

  if (!report || !indicator) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0a0b12", color: "#eef0f7", fontSize: 72, fontWeight: 900 }}>
          MYJOB AI
        </div>
      ),
      size,
    );
  }

  const week = aiWeek(report);
  const top = [...report.occupations].sort((a, b) => b.share - a.share).slice(0, 3);
  const words = (l: Lang) => {
    const text = t(l);
    return {
      card: text.summary.card,
      type: text.ai.types[indicator.type].name,
      week: week ? text.summary.weekUnit(String(week.freed)) : "—",
      work: top.map((item) => ({ name: label(item, l), share: `${Math.round(item.share * 100)}%`, width: item.share })),
    };
  };
  let w = words(lang);
  const all = (v: ReturnType<typeof words>) =>
    ["MYJOB AI 0123456789%—→.", v.card.title, v.card.exposure, v.card.week, v.card.work, v.card.cta, v.card.footer, v.type, v.week, ...v.work.map((item) => item.name)].join("");
  const [regular, bold] = await Promise.all([font(all(w), 400), font(all(w), 800)]);
  const fonts = [
    ...(regular ? [{ name: "Noto Sans KR", data: regular, weight: 400 as const }] : []),
    ...(bold ? [{ name: "Noto Sans KR", data: bold, weight: 800 as const }] : []),
  ];
  if (!fonts.length && lang === "ko") {
    lang = "en";
    w = words(lang);
  }
  const color = COLOR[indicator.type];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "44px 60px",
          background: "radial-gradient(circle at 85% -10%, rgba(143,123,255,0.45), #0a0b12 60%)",
          color: "#eef0f7",
          fontFamily: fonts.length ? "Noto Sans KR" : undefined,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 800 }}>
            MYJOB<span style={{ color: "#8f7bff", marginLeft: 12 }}>AI</span>
          </div>
          <div style={{ display: "flex", fontSize: 24, color: "#9aa0b4" }}>{w.card.footer.replace(/^MYJOB\s*·\s*/, "")}</div>
        </div>
        <div style={{ display: "flex", fontSize: 46, fontWeight: 800, marginTop: 18, flexShrink: 0 }}>{w.card.title}</div>
        <div style={{ display: "flex", marginTop: 24, gap: 24, flex: 1, minHeight: 0 }}>
          <div style={{ display: "flex", flexDirection: "column", width: 400, gap: 16 }}>
            <div style={{ display: "flex", alignSelf: "flex-start", padding: "8px 22px", borderRadius: 32, background: `${color}33`, color, fontSize: 24, fontWeight: 800 }}>
              {w.type}
            </div>
            <div style={{ display: "flex", flexDirection: "column", padding: "14px 26px", borderRadius: 22, background: "#14151f", border: "2px solid #272a3a" }}>
              <div style={{ display: "flex", fontSize: 56, fontWeight: 800 }}>{indicator.exposure}</div>
              <div style={{ display: "flex", fontSize: 22, color: "#9aa0b4" }}>{w.card.exposure}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", padding: "14px 26px", borderRadius: 22, background: "#14151f", border: "2px solid #272a3a" }}>
              <div style={{ display: "flex", fontSize: 40, fontWeight: 800 }}>{w.week}</div>
              <div style={{ display: "flex", fontSize: 22, color: "#9aa0b4" }}>{w.card.week}</div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "22px 30px", borderRadius: 22, background: "#14151f", border: "2px solid #272a3a", gap: 16 }}>
            <div style={{ display: "flex", fontSize: 24, color: "#9aa0b4" }}>{w.card.work}</div>
            {w.work.map((item) => (
              <div key={item.name} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28 }}>
                  <span style={{ maxWidth: 520, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{item.name}</span>
                  <span style={{ fontWeight: 800 }}>{item.share}</span>
                </div>
                <div style={{ display: "flex", height: 12, borderRadius: 6, background: "#222433" }}>
                  <div style={{ display: "flex", width: `${Math.max(3, item.width * 100)}%`, borderRadius: 7, background: "#8f7bff" }} />
                </div>
              </div>
            ))}
            <div style={{ display: "flex", marginTop: "auto", alignSelf: "flex-end", padding: "10px 24px", borderRadius: 16, background: "#8f7bff", color: "#fff", fontSize: 24, fontWeight: 800 }}>
              {w.card.cta} → myjobmap.io
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
