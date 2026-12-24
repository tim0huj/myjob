"use client";

import { useState } from "react";
import { t, type Lang } from "@/app/text";
import type { AiType } from "@/lib/aiImpact";

// The colours of the four AI types in the dark view (app/globals.css, data-mode="ai").
const COLOR: Record<AiType, string> = { risk: "#f06a6b", reorganize: "#e3a21a", grow: "#19c3a0", steady: "#7d86a0" };
const W = 1080;
const H = 1350;

type Props = {
  lang: Lang;
  type: AiType;
  exposure: number;
  freed: number | null;
  work: { name: string; share: number }[];
  path: string | null;
  // An occupation page puts the occupation's name in place of "My AI career check-up",
  // and its own label over the bars.
  heading?: string;
  workLabel?: string;
  // The page to send people to, shared with the picture where the phone allows it.
  url?: string;
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// Cuts text to fit a width, with an ellipsis.
function fit(ctx: CanvasRenderingContext2D, value: string, width: number) {
  if (ctx.measureText(value).width <= width) return value;
  let cut = value;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut}…`;
}

// A picture of the result for social media (1080 × 1350). It holds only the AI type, the
// scores, the two largest occupations and one path: never words from the documents.
async function draw(props: Props): Promise<Blob | null> {
  const text = t(props.lang);
  const card = text.summary.card;
  const family = getComputedStyle(document.body).fontFamily;
  await Promise.all(
    ["400", "700", "900"].map((weight) => document.fonts.load(`${weight} 40px ${family}`, "가나다 AI 0123").catch(() => [])),
  );
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const font = (weight: number, size: number) => (ctx.font = `${weight} ${size}px ${family}`);

  ctx.fillStyle = "#0a0b12";
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.8, -100, 0, W * 0.8, -100, 900);
  glow.addColorStop(0, "rgba(143,123,255,0.42)");
  glow.addColorStop(1, "rgba(143,123,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const x = 84;
  ctx.textBaseline = "alphabetic";
  font(900, 30);
  ctx.fillStyle = "#eef0f7";
  ctx.fillText("MYJOB", x, 130);
  ctx.fillStyle = "#8f7bff";
  ctx.fillText("✦ AI", x + ctx.measureText("MYJOB ").width, 130);

  font(900, 66);
  ctx.fillStyle = "#eef0f7";
  ctx.fillText(fit(ctx, props.heading ?? card.title, W - 2 * x), x, 260);

  const typeName = text.ai.types[props.type].name;
  font(800, 34);
  const badgeW = ctx.measureText(typeName).width + 56;
  ctx.fillStyle = `${COLOR[props.type]}33`;
  roundRect(ctx, x, 310, badgeW, 72, 36);
  ctx.fill();
  ctx.fillStyle = COLOR[props.type];
  ctx.fillText(typeName, x + 28, 358);

  const tile = (left: number, top: number, w: number, h: number) => {
    ctx.fillStyle = "#14151f";
    roundRect(ctx, left, top, w, h, 28);
    ctx.fill();
    ctx.strokeStyle = "#272a3a";
    ctx.lineWidth = 2;
    ctx.stroke();
  };
  const half = (W - 2 * x - 24) / 2;
  tile(x, 430, half, 250);
  tile(x + half + 24, 430, half, 250);
  font(900, 96);
  ctx.fillStyle = "#eef0f7";
  ctx.fillText(String(props.exposure), x + 40, 560);
  ctx.fillText(props.freed !== null ? text.summary.weekUnit(String(props.freed)) : "—", x + half + 64, 560);
  font(400, 28);
  ctx.fillStyle = "#9aa0b4";
  ctx.fillText(fit(ctx, card.exposure, half - 80), x + 40, 625);
  ctx.fillText(fit(ctx, card.week, half - 80), x + half + 64, 625);

  tile(x, 710, W - 2 * x, 420);
  font(400, 28);
  ctx.fillStyle = "#9aa0b4";
  ctx.fillText(props.workLabel ?? card.work, x + 40, 775);
  let y = 840;
  for (const item of props.work) {
    font(500, 34);
    ctx.fillStyle = "#eef0f7";
    ctx.fillText(fit(ctx, item.name, W - 2 * x - 220), x + 40, y);
    const share = `${Math.round(item.share * 100)}%`;
    ctx.fillText(share, W - x - 40 - ctx.measureText(share).width, y);
    ctx.fillStyle = "#222433";
    roundRect(ctx, x + 40, y + 22, W - 2 * x - 80, 16, 8);
    ctx.fill();
    ctx.fillStyle = "#8f7bff";
    roundRect(ctx, x + 40, y + 22, Math.max(16, (W - 2 * x - 80) * item.share), 16, 8);
    ctx.fill();
    y += 110;
  }
  if (props.path) {
    font(400, 30);
    ctx.fillStyle = "#9aa0b4";
    ctx.fillText(card.path, x + 40, 1075);
    font(700, 34);
    ctx.fillStyle = COLOR.grow;
    const path = fit(ctx, `${props.path} ↗`, W - 2 * x - 320);
    ctx.fillText(path, W - x - 40 - ctx.measureText(path).width, 1075);
  }

  font(400, 28);
  ctx.fillStyle = "#9aa0b4";
  ctx.fillText(card.footer, x, 1250);
  font(800, 30);
  const ctaW = ctx.measureText(card.cta).width + 64;
  ctx.fillStyle = "#8f7bff";
  roundRect(ctx, W - x - ctaW, 1196, ctaW, 80, 22);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(card.cta, W - x - ctaW + 32, 1247);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export function ShareCardButton(props: Props) {
  const card = t(props.lang).summary.card;
  const [state, setState] = useState<"idle" | "making" | "failed">("idle");

  async function save() {
    setState("making");
    try {
      const blob = await draw(props);
      if (!blob) throw new Error("no canvas");
      const file = new File([blob], "myjob-ai-check-up.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        const url = props.url ?? location.origin;
        await navigator.share({ files: [file], title: props.heading ?? card.title, text: url }).catch(() => {});
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="share-card">
      <button type="button" onClick={() => void save()} disabled={state === "making"}>
        {state === "making" ? card.making : card.button}
      </button>
      {state === "failed" && <span className="error">{card.failed}</span>}
    </div>
  );
}
