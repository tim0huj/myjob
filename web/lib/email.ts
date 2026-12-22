// Sends the site's few emails: a queued analysis is ready, or a report link the
// person asked to have sent to themselves. Works with Brevo (BREVO_API_KEY; free
// plan 300 emails a day) or Resend (RESEND_API_KEY; free plan 100 a day).
// The sender is EMAIL_FROM, e.g. "MYJOB <results@myjobmap.io>"; its domain must be
// verified with the provider. Addresses are never stored by this module.

export const emailConfigured = () => Boolean(process.env.BREVO_API_KEY || process.env.RESEND_API_KEY);

export const siteUrl = () => (process.env.SITE_URL || "https://myjobmap.io").replace(/\/$/, "");

const sender = () => {
  const from = process.env.EMAIL_FROM || "MYJOB <results@myjobmap.io>";
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return match ? { name: match[1] || "MYJOB", email: match[2] } : { name: "MYJOB", email: from.trim() };
};

export type Mail = { to: string; subject: string; text: string; html: string };

export async function sendEmail(mail: Mail): Promise<void> {
  const from = sender();
  let response: Response;
  if (process.env.BREVO_API_KEY) {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: from,
        to: [{ email: mail.to }],
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } else if (process.env.RESEND_API_KEY) {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `${from.name} <${from.email}>`, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
      signal: AbortSignal.timeout(15_000),
    });
  } else throw new Error("email is not set up");
  if (!response.ok) throw new Error(`email provider answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

// ---------------------------------------------------------------------------
// The messages. Only text written here and links the site made go in: nothing
// the visitor typed, so there is nothing to escape but the link itself.

type Lang = "en" | "ko";
const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const page = (lines: string[], link: string, button: string, foot: string) => {
  const url = escape(link);
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f4f7;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:28px">
<p style="margin:0 0 18px;font-weight:700;letter-spacing:.04em">MYJOB</p>
${lines.map((line) => `<p style="margin:0 0 14px;line-height:1.55">${escape(line)}</p>`).join("\n")}
<p style="margin:22px 0"><a href="${url}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#111;color:#fff;text-decoration:none;font-weight:600">${escape(button)}</a></p>
<p style="margin:0 0 14px;font-size:13px;color:#555;word-break:break-all">${url}</p>
<p style="margin:18px 0 0;font-size:12px;color:#777;line-height:1.5">${escape(foot)}</p>
</div></body></html>`;
};

const mail = (to: string, subject: string, lines: string[], link: string, button: string, foot: string): Mail => ({
  to,
  subject,
  text: [...lines, "", link, "", foot].join("\n"),
  html: page(lines, link, button, foot),
});

const FOOT = {
  en: "You asked for this email on MYJOB. We do not keep your address: it was used only to send this message.",
  ko: "MYJOB에서 요청하신 메일입니다. 이메일 주소는 이 메일을 보내는 데에만 쓰고 저장하지 않습니다.",
};

export function queueReadyMail(lang: Lang, to: string, link: string, ok: boolean): Mail {
  if (lang === "ko")
    return ok
      ? mail(to, "MYJOB 분석 결과가 준비되었습니다", ["기다려 주셔서 감사합니다. 대기열에 올리신 분석이 끝났습니다.", "아래 링크에서 리포트를 확인하세요. 링크가 있으면 누구나 리포트를 볼 수 있으니 원할 때만 공유하세요. 결과는 30일 동안 보관됩니다."], link, "결과 보기", FOOT.ko)
      : mail(to, "MYJOB 분석을 마치지 못했습니다", ["기다려 주셨는데 죄송합니다. 올리신 자료로는 분석을 마치지 못했습니다.", "아래 링크에서 이유를 확인하고, 필요하면 다른 문서로 다시 시도해 주세요. 올리신 파일은 삭제했습니다."], link, "자세히 보기", FOOT.ko);
  return ok
    ? mail(to, "Your MYJOB report is ready", ["Thank you for waiting. The analysis you queued has finished.", "Open your report with the link below. Anyone with the link can see it, so share it only when you want to. The result is kept for 30 days."], link, "See my report", FOOT.en)
    : mail(to, "We could not finish your MYJOB analysis", ["Sorry for the wait. We could not finish the analysis with the material you sent.", "The link below shows why; you can try again with another document. Your files have been deleted."], link, "See why", FOOT.en);
}

export function reportLinkMail(lang: Lang, to: string, link: string): Mail {
  if (lang === "ko")
    return mail(to, "MYJOB 리포트 링크", ["요청하신 MYJOB 리포트 링크입니다.", "링크가 있으면 누구나 리포트를 볼 수 있습니다. 리포트를 지우려면 만든 브라우저에서 '내 정보 삭제'를 누르세요."], link, "리포트 보기", FOOT.ko);
  return mail(to, "Your MYJOB report link", ["Here is the link to your MYJOB report.", "Anyone with the link can see the report. To delete it, press \"Delete my data\" in the browser that made it."], link, "Open my report", FOOT.en);
}
