"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Insights } from "@/components/Insights";
import { PinMe, PINS_KEY } from "@/components/PinMe";
import { PhotoPicker, type Photo } from "@/components/PhotoPicker";
import { PrintButton } from "@/components/PrintButton";
import { ReportView } from "@/components/ReportView";
import { Survey } from "@/components/Survey";
import { ACCESSORIES, BEARDS, CUTS, HAIR_COLORS, HAIRS, MAX_ITEMS, MAX_TRAITS, OUTFITS, SKINS, TRAIT_SHARE, type Avatar } from "@/lib/avatar";
import type { Report } from "../report";
import { t, type Lang } from "../text";
import {
  ACCEPT,
  accepted,
  clearTemp,
  INTERVIEW_FILE,
  loadTemp,
  MAX_BYTES,
  MAX_INTERVIEW,
  putTemp,
  removeTemp,
  SLOTS,
  toBase64,
  type Slot,
} from "./tempFiles";
import { VoiceInterview } from "./VoiceInterview";

type FormText = ReturnType<typeof t>["form"];
type Step = keyof FormText["steps"];
type ErrorKey = keyof FormText["errors"];
type Files = Partial<Record<Slot, File>>;

type FileSlot = Exclude<Slot, "interview">;
const MAIN: FileSlot[] = ["resume", "job_description"];
const MORE: FileSlot[] = ["kpi", "output", "work_log"];
const LABEL = { resume: "resume", job_description: "jd", kpi: "kpi", output: "output", work_log: "work_log" } as const;
// Material that shows the person's own work; a job description alone does not.
const ownWork = (files: Files) => SLOTS.some((slot) => slot !== "job_description" && files[slot]);
const STEPS = ["extract", "search", "skills", "occupations"] as const;
type View = "form" | "working" | "queued" | "result";

// A request waiting in line (lib/queue.ts): the ticket and where it stands.
const QUEUE_KEY = "myjob-queue";
// seen: its finished report was shown once already, so the page no longer opens on it
// (the private link still does). Kept so "Delete my data" can remove it from the site.
type Ticket = { id: string; secret: string; seen?: boolean };
// priority: paid to skip the line; pay: the price of doing so, when payments are on (lib/pay.ts).
type Place = { status: "waiting" | "running"; position: number; minutes: number; readyAt: string; today: boolean; cap: number; priority?: boolean; pay?: string | null };
// A checkout started for a ticket, kept while the person is on Polar's page.
const PAY_KEY = "myjob-pay";
const readTickets = (): Ticket[] => {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]");
  } catch {
    return [];
  }
};
const keepTicket = (ticket: Ticket) =>
  localStorage.setItem(QUEUE_KEY, JSON.stringify([...readTickets().filter((t) => t.id !== ticket.id), ticket]));
const dropTicket = (id: string) => {
  const left = readTickets().filter((t) => t.id !== id);
  if (left.length > 0) localStorage.setItem(QUEUE_KEY, JSON.stringify(left));
  else localStorage.removeItem(QUEUE_KEY);
};
// The private link: the secret sits after "#", so it never reaches a server log.
const ticketFromHash = (): Ticket | null => {
  const match = /(?:^#|&)q=([0-9a-f-]{36})\.([\w-]{10,100})/.exec(window.location.hash);
  return match ? { id: match[1], secret: match[2] } : null;
};
const queueStatus = (ticket: Ticket) =>
  fetch(`/api/queue/${ticket.id}`, { headers: { "x-queue-secret": ticket.secret }, cache: "no-store" });

// Share links made in this browser, with the token that lets it delete them.
// The parts of the caricature a person can change by hand after it is drawn.
const PARTS = { skin: SKINS, hair: HAIRS, hairColor: HAIR_COLORS, beard: BEARDS, cut: CUTS, outfit: OUTFITS, accessory: ACCESSORIES } as const;

const SHARED_KEY = "myjob-shared";
// Analysis records that hold this person's wording (they agreed to it), deletable the same way.
const LOGS_KEY = "myjob-logs";
type SharedRecord = { id: string; token: string };
const readShared = (key = SHARED_KEY): SharedRecord[] => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]");
  } catch {
    return [];
  }
};

const payload = (files: Files) =>
  Promise.all(
    SLOTS.filter((slot) => files[slot]).map(async (slot) => ({
      kind: slot,
      name: files[slot]!.name,
      data: await toBase64(files[slot]!),
    })),
  );

type Props = {
  lang: Lang;
  codeRequired: boolean;
  // Arriving from the front page with a resume just dropped there: start at once.
  autoStart: boolean;
  // Whether the site can send email (lib/email.ts); the email boxes show only then.
  emailOn: boolean;
};

export function AnalyzeForm({ lang, codeRequired, autoStart, emailOn }: Props) {
  const text = t(lang).form;
  const pdf = t(lang).pdf;
  const money = t(lang).money.pay;
  const router = useRouter();
  const [files, setFiles] = useState<Files>({});
  // What the person said or typed about their job. It travels as files.interview.
  const [interview, setInterview] = useState("");
  const saving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [restored, setRestored] = useState(false);
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [view, setView] = useState<View>("form");
  const busy = view === "working";
  const [step, setStep] = useState<Step>("extract");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [stopped, setStopped] = useState(false); // the error ended a running analysis
  const [report, setReport] = useState<Report | null>(null);
  // The report from the documents alone; `report` may carry survey corrections on top.
  const [base, setBase] = useState<Report | null>(null);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [improve, setImprove] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shared, setShared] = useState<{ url: string; kept: boolean; id: string; token: string } | null>(null);
  // Sending a link by email (the queued result, or a shared report): the address typed and what happened.
  const [email, setEmail] = useState("");
  const [mailing, setMailing] = useState(false);
  const [mailed, setMailed] = useState<string | null>(null);
  const [mailError, setMailError] = useState<ErrorKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [erased, setErased] = useState<"done" | "failed" | null>(null);
  const hasFiles = Object.keys(files).length > 0;
  // The photo for the caricature lives in this page's memory only, until the drawing is made.
  const [photo, setPhotoState] = useState<Photo | null>(null);
  const photoRef = useRef<Photo | null>(null);
  const setPhoto = (next: Photo | null) => {
    photoRef.current = next;
    setPhotoState(next);
  };
  const [drawing, setDrawing] = useState(false);
  const [drawError, setDrawError] = useState<ErrorKey | null>(null);
  const [fromPhoto, setFromPhoto] = useState(false);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [queueNote, setQueueNote] = useState<"ready" | "gone" | "cancelled" | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [payNote, setPayNote] = useState<"paying" | "checking" | "paid" | "late" | "failed" | null>(null);
  const queueLink = ticket ? `${typeof window === "undefined" ? "" : window.location.origin}/analyze?lang=${lang}#q=${ticket.id}.${ticket.secret}` : "";

  // A request waiting in line, from the private link or remembered by this browser.
  useEffect(() => {
    const fromLink = ticketFromHash();
    const remembered = readTickets().filter((t) => !t.seen).at(-1);
    const found = fromLink ?? remembered;
    if (!found) return;
    if (fromLink && !readTickets().some((t) => t.id === fromLink.id)) keepTicket(fromLink);
    // Back from Polar's checkout: confirm the payment first, then show the place.
    const paid = new URLSearchParams(window.location.search).get("paid");
    const payingFor = localStorage.getItem(PAY_KEY);
    const paidTicket = readTickets().find((t) => t.id === payingFor);
    if (paid && paidTicket) {
      history.replaceState(null, "", `/analyze?lang=${lang}#q=${paidTicket.id}.${paidTicket.secret}`);
      void confirmPayment(paid, paidTicket, 0);
      return;
    }
    void checkQueue(found, true);
    // Runs once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While waiting, ask again: often when it runs today, rarely when it is days away.
  useEffect(() => {
    if (view !== "queued" || !ticket) return;
    const soon = !place || place.status === "running" || place.today;
    const timer = setTimeout(() => void checkQueue(ticket, false), soon ? 20_000 : 5 * 60_000);
    return () => clearTimeout(timer);
    // checkQueue changes on every render; the place is what matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, ticket, place]);

  // Files left from an earlier visit: show them and ask what to do.
  useEffect(() => {
    loadTemp()
      .then((found) => {
        if (Object.keys(found).length === 0) return;
        setFiles(found);
        void found.interview?.text().then(setInterview);
        if (autoStart && found.resume && !codeRequired) {
          // Drop the marker so a reload does not run (and pay for) it again.
          router.replace(`/analyze?lang=${lang}`);
          void analyse(found);
        } else setRestored(true);
      })
      .catch(() => {});
    // Runs once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Closing the tab or reloading: the browser only allows its own generic question here.
  useEffect(() => {
    if (!hasFiles) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasFiles]);

  // Links inside the site: ask whether to delete the files first.
  useEffect(() => {
    if (!hasFiles) return;
    const intercept = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.("a[href]");
      const href = link?.getAttribute("href");
      if (!href || !href.startsWith("/") || link?.hasAttribute("data-stay")) return;
      event.preventDefault();
      setLeaveTo(href);
    };
    document.addEventListener("click", intercept, true);
    return () => document.removeEventListener("click", intercept, true);
  }, [hasFiles]);

  async function choose(slot: Slot, file: File | undefined) {
    setStopped(false);
    setError(null);
    setRestored(false);
    setErased(null);
    if (!file) return;
    const others = SLOTS.filter((s) => s !== slot).reduce((sum, s) => sum + (files[s]?.size ?? 0), 0);
    if (file.size + others > MAX_BYTES) return setError("too_long");
    if (!accepted(file.name)) return setError("unsupported");
    setFiles((current) => ({ ...current, [slot]: file }));
    await putTemp(slot, file).catch(() => {});
  }

  function tell(value: string) {
    const said = value.slice(0, MAX_INTERVIEW);
    setInterview(said);
    setStopped(false);
    setError(null);
    setErased(null);
    const file = said.trim() ? new File([said], INTERVIEW_FILE, { type: "text/plain" }) : null;
    setFiles((current) => {
      const rest = Object.fromEntries(Object.entries(current).filter(([key]) => key !== "interview"));
      return file ? { ...rest, interview: file } : rest;
    });
    // Typing changes it on every key: store it once the person pauses.
    clearTimeout(saving.current);
    saving.current = setTimeout(() => {
      void (file ? putTemp("interview", file) : removeTemp("interview")).catch(() => {});
    }, 400);
  }

  // Empties the interview box, and stops a pending save from bringing it back.
  function forgetInterview() {
    clearTimeout(saving.current);
    setInterview("");
  }

  async function remove(slot: Slot) {
    setFiles((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== slot)));
    await removeTemp(slot).catch(() => {});
  }

  async function removeAll() {
    forgetInterview();
    setFiles({});
    setRestored(false);
    await clearTemp().catch(() => {});
  }

  // "Delete my data": the files kept in this browser, what is on screen, and
  // every report (with its files) this browser stored for sharing.
  async function eraseAll() {
    setErased(null);
    forgetInterview();
    await clearTemp().catch(() => {});
    setFiles({});
    setRestored(false);
    setReport(null);
    setPhoto(null);
    setDrawError(null);
    setView("form");
    setShared(null);
    setCode("");
    setShowCode(false);
    setError(null);
    let failed = false;
    for (const [key, url] of [
      [SHARED_KEY, "/api/share"],
      [LOGS_KEY, "/api/analyze"],
      [PINS_KEY, "/api/pins"],
    ]) {
      const left: SharedRecord[] = [];
      for (const record of readShared(key)) {
        const ok = await fetch(url, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(record),
        }).then((response) => response.ok, () => false);
        if (!ok) left.push(record);
      }
      if (left.length > 0) localStorage.setItem(key, JSON.stringify(left));
      else localStorage.removeItem(key);
      failed ||= left.length > 0;
    }
    for (const queued of readTickets()) {
      const ok = await fetch(`/api/queue/${queued.id}`, { method: "DELETE", headers: { "x-queue-secret": queued.secret } }).then(
        (response) => response.ok,
        () => false,
      );
      if (ok) dropTicket(queued.id);
      failed ||= !ok;
    }
    setTicket(null);
    setPlace(null);
    if (ticketFromHash()) history.replaceState(null, "", `/analyze?lang=${lang}`);
    setImprove(false);
    setErased(failed ? "failed" : "done");
  }

  async function leave(deleteFiles: boolean) {
    const to = leaveTo!;
    clearTimeout(saving.current);
    if (deleteFiles) await clearTemp().catch(() => {});
    else if (files.interview) await putTemp("interview", files.interview).catch(() => {});
    setFiles({}); // also switches the leave checks off
    setLeaveTo(null);
    router.push(to);
  }

  const known = (key: unknown): ErrorKey => (typeof key === "string" && key in text.errors ? (key as ErrorKey) : "failed");

  // Back to the form with the reason shown on top of it.
  function stop(reason: ErrorKey) {
    setStopped(true);
    setError(reason);
    setView("form");
    window.scrollTo(0, 0);
  }

  function startOver() {
    setQueueNote(null);
    if (ticketFromHash()) history.replaceState(null, "", `/analyze?lang=${lang}`);
    setReport(null);
    setShared(null);
    setError(null);
    setView("form");
    window.scrollTo(0, 0);
  }

  // Draws the caricature for a report: looks from the photo (if any), clothes
  // and items from the top occupation and skills. The photo is dropped after.
  async function draw(forReport: Report, using: Photo | null) {
    const occupation = forReport.occupations[0]?.name ?? forReport.job_titles[0];
    if (!occupation) return setDrawError("nothing_found");
    setDrawError(null);
    setDrawing(true);
    try {
      const response = await fetch("/api/caricature", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          photo: using ?? undefined,
          occupation,
          group: forReport.occupations[0]?.group,
          skills: forReport.skills.slice(0, MAX_ITEMS).map((skill) => skill.name),
          // Every occupation holding 5% or more of the career gets its own mark on the drawing.
          occupations: [...forReport.occupations, ...(forReport.minor_occupations ?? [])]
            .filter((item) => item.share >= TRAIT_SHARE)
            .sort((a, b) => b.share - a.share)
            .slice(0, MAX_TRAITS)
            .map(({ name, share }) => ({ name, share })),
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.avatar) return setDrawError(known(body.error ?? (response.status === 504 ? "timeout" : "busy")));
      setReport((current) => (current ? { ...current, avatar: body.avatar as Avatar } : current));
      setFromPhoto(Boolean(using));
      setPhoto(null);
    } catch {
      setDrawError("connection");
    } finally {
      setDrawing(false);
    }
  }

  const setPart = (part: Partial<Avatar>) =>
    setReport((current) => (current?.avatar ? { ...current, avatar: { ...current.avatar, ...part } } : current));

  function showReport(next: Report) {
    setReport(next);
    setBase(next);
    setView("result");
    window.scrollTo(0, 0);
    // A photo added while waiting: draw the caricature straight away.
    if (photoRef.current) void draw(next, photoRef.current);
  }

  const saveLog = (log: unknown) => {
    const record = log as SharedRecord | null;
    if (record?.id && !readShared(LOGS_KEY).some((item) => item.id === record.id))
      localStorage.setItem(LOGS_KEY, JSON.stringify([...readShared(LOGS_KEY), record]));
  };

  // Where a queued request stands. opening: the page has just opened (a result that
  // is ready replaces the form; a failed one is only reported).
  async function checkQueue(using: Ticket, opening: boolean) {
    setTicket(using);
    let response: Response;
    try {
      response = await queueStatus(using);
    } catch {
      return; // offline for a moment: the next check will try again
    }
    if (response.status === 404) {
      dropTicket(using.id);
      setTicket(null);
      setPlace(null);
      if (opening && ticketFromHash()) setQueueNote("gone");
      if (!opening) setView("form");
      return;
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return;
    if (body.status === "waiting" || body.status === "running") {
      setPlace(body as Place);
      setView((current) => (current === "result" ? current : "queued"));
      return;
    }
    if (body.status === "failed") {
      dropTicket(using.id);
      setTicket(null);
      return stop(known(body.error));
    }
    if (body.status === "done") {
      setPlace(null);
      saveLog(body.result?.log);
      if (body.result?.error) {
        dropTicket(using.id);
        setTicket(null);
        return stop(known(body.result.error));
      }
      keepTicket({ id: using.id, secret: using.secret, seen: true });
      setQueueNote("ready");
      showReport(body.result.report as Report);
    }
  }

  // Sends the person to Polar to pay for skipping the line.
  async function skipLine() {
    if (!ticket) return;
    setPayNote("paying");
    const url = await fetch("/api/pay", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ticket.id, secret: ticket.secret, lang }),
    })
      .then((response) => response.json())
      .then((body) => (typeof body.url === "string" ? body.url : null), () => null);
    if (!url) return setPayNote("failed");
    localStorage.setItem(PAY_KEY, ticket.id);
    window.location.assign(url);
  }

  // Asks the site whether Polar took the payment; Polar may need a few seconds.
  async function confirmPayment(checkout: string, using: Ticket, tries: number) {
    setTicket(using);
    setView("queued");
    setPayNote("checking");
    const body = await fetch("/api/pay/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkout, id: using.id, secret: using.secret }),
    })
      .then((response) => response.json())
      .catch(() => ({}));
    if (body.result === "pending" && tries < 8) return void setTimeout(() => void confirmPayment(checkout, using, tries + 1), 4000);
    localStorage.removeItem(PAY_KEY);
    setPayNote(body.result === "ok" ? "paid" : body.result === "late" ? "late" : "failed");
    void checkQueue(using, true);
  }

  // Sends (or, for a queued result, arranges) an email with the link.
  async function mailLink(event: FormEvent) {
    event.preventDefault();
    const to = email.trim();
    if (!to) return;
    setMailing(true);
    setMailError(null);
    try {
      const response = shared
        ? await fetch("/api/share/email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: shared.id, token: shared.token, email: to, lang }),
          })
        : ticket
          ? await fetch(`/api/queue/${ticket.id}`, {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-queue-secret": ticket.secret },
              body: JSON.stringify({ email: to }),
            })
          : null;
      if (!response) return;
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return setMailError(body.error === "invalid" ? "email_failed" : known(body.error ?? "email_failed"));
      setMailed(to);
      setEmail("");
    } catch {
      setMailError("connection");
    } finally {
      setMailing(false);
    }
  }

  const mailForm = (label: string, button: string, note: string, done: string | null) => (
    <form className="mail" onSubmit={mailLink}>
      {done ? (
        <p role="status">{done}</p>
      ) : (
        <>
          <label>
            <span className="label">{label}</span>
            <input type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <button type="submit" className="quiet" disabled={mailing}>
            {mailing ? text.share.emailSending : button}
          </button>
          <p className="muted">{note}</p>
        </>
      )}
      {mailError && (
        <p className="error" role="alert">
          {text.errors[mailError]}
        </p>
      )}
    </form>
  );

  async function leaveQueue() {
    if (!ticket) return;
    const ok = await fetch(`/api/queue/${ticket.id}`, { method: "DELETE", headers: { "x-queue-secret": ticket.secret } })
      .then((response) => response.json())
      .then((body) => body.deleted === true, () => false);
    if (!ok) return void checkQueue(ticket, false); // it may have started running meanwhile
    dropTicket(ticket.id);
    setTicket(null);
    setPlace(null);
    setQueueNote("cancelled");
    setView("form");
    history.replaceState(null, "", `/analyze?lang=${lang}`);
  }

  async function analyse(using: Files = files) {
    setStopped(false);
    setError(null);
    setReport(null);
    setShared(null);
    if (!ownWork(using)) return setError("invalid");
    setStep("extract");
    setView("working");
    window.scrollTo(0, 0);
    let response: Response;
    try {
      response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, improve, lang, files: await payload(using) }),
      });
    } catch {
      return stop("connection");
    }
    if (response.status === 202) {
      // Today's analyses are used up: the request waits in line on the site, which
      // now holds the files, so the copies kept in this browser go.
      const body = await response.json().catch(() => ({}));
      if (!body.queued?.id) return stop("failed");
      const queued: Ticket = { id: body.queued.id, secret: body.queued.secret };
      keepTicket(queued);
      setTicket(queued);
      setPlace(body.queued as Place);
      forgetInterview();
      await clearTemp().catch(() => {});
      setFiles({});
      history.replaceState(null, "", `/analyze?lang=${lang}#q=${queued.id}.${queued.secret}`);
      setView("queued");
      window.scrollTo(0, 0);
      return;
    }
    if (!response.ok || !response.body) {
      const body = await response.json().catch(() => ({}));
      if (body.error) return stop(known(body.error));
      // No explanation from the site itself: the platform cut the request off.
      return stop(response.status === 413 ? "too_long" : response.status === 504 ? "timeout" : "busy");
    }
    try {
      // The answer arrives as one JSON object per line.
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        buffer += value ?? "";
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const event = JSON.parse(line);
          if (event.step) setStep(event.step);
          saveLog(event.log);
          if (event.error) return stop(known(event.error));
          if (event.report) return showReport(event.report);
        }
        if (done) break;
      }
      // The stream ended without a result: the time limit was reached.
      stop("timeout");
    } catch {
      stop("connection");
    }
  }

  async function share() {
    setError(null);
    setSharing(true);
    try {
      const response = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, lang, report, files: consent ? await payload(files) : [] }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.id) return setError(body.error in text.errors ? body.error : "failed");
      localStorage.setItem(SHARED_KEY, JSON.stringify([...readShared(), { id: body.id, token: body.token }]));
      // Stored with the report or not, the temporary copies in the browser go now.
      forgetInterview();
      await clearTemp().catch(() => {});
      setFiles({});
      setShared({ url: `${window.location.origin}/r/${body.id}`, kept: consent, id: body.id, token: body.token });
      setMailed(null);
      setMailError(null);
    } catch {
      setError("failed");
    } finally {
      setSharing(false);
    }
  }

  const field = (slot: FileSlot) => (
          <div key={slot} className="field">
        <span className="label">{text[LABEL[slot]]}</span>
        {files[slot] ? (
          <div className="file">
            <span className="name">{files[slot]!.name}</span>
            <span className="muted">{Math.max(1, Math.round(files[slot]!.size / 1024))} KB</span>
            <button type="button" className="quiet" disabled={busy} onClick={() => remove(slot)}>
              {text.remove}
            </button>
          </div>
        ) : (
          <label className="picker">
            <input
              type="file"
              accept={ACCEPT}
              disabled={busy}
              onChange={(event) => {
                void choose(slot, event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <span>{text.choose}</span>
          </label>
        )}
      </div>
    
  );

  return (
    <>
      {/* Shown once there is something of the person's to delete, so the empty form does not open with a warning. */}
      {(erased || restored || view !== "form" || Object.keys(files).length > 0 || interview.trim() !== "" || photo || ticket || shared) && (
        <div className="erase">
          <p className="muted">{erased ? text.erase[erased] : text.erase.note}</p>
          <button type="button" className="quiet" disabled={busy || sharing} onClick={eraseAll}>
            {text.erase.button}
          </button>
        </div>
      )}

      {view === "form" && (
        <section className="intro">
          <h1>{text.title}</h1>
          <p className="muted">{text.intro}</p>
        </section>
      )}

      {view === "working" && (
        <section className="card working" role="status" aria-live="polite">
          <div className="reader" aria-hidden="true">
            <span /><span /><span /><span />
            <i />
          </div>
          <h1>{text.working}</h1>
          <p className="muted">{text.workingNote}</p>
          <ol className="steps">
            {STEPS.map((name, index) => {
              const at = STEPS.indexOf(step);
              return (
                <li key={name} className={index < at ? "done" : index === at ? "now" : undefined}>
                  {text.steps[name]}
                </li>
              );
            })}
          </ol>
          <div className="waiting">
            <h2>{text.caricature.waitTitle}</h2>
            <p className="muted">{text.caricature.intro}</p>
            <PhotoPicker photo={photo} onChange={setPhoto} text={text.caricature.photo} />
            <p className="muted">{text.caricature.privacy}</p>
          </div>
        </section>
      )}

      {view === "queued" && (
        <section className="card queued" role="status" aria-live="polite">
          <h1>{text.queue.title}</h1>
          {!place ? (
            <p className="muted">{text.queue.checking}</p>
          ) : place.status === "running" ? (
            <p className="place">{text.queue.running}</p>
          ) : (
            <>
              <p className="place">{text.queue.place(place.position)}</p>
              {place.minutes > 0 ? (
                <p>
                  {text.queue.wait(text.queue.minutes(place.minutes))}
                  <br />
                  {text.queue.readyBy(
                    new Date(place.readyAt).toLocaleString(lang === "ko" ? "ko-KR" : "en-US", {
                      month: "long",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    }),
                  )}
                </p>
              ) : (
                <p>{text.queue.unknown}</p>
              )}
              <p className="muted">{text.queue.why(place.cap)}</p>
              <p className="muted">{text.queue.later}</p>
            </>
          )}
          {(payNote || place?.priority || place?.pay) && (
            <div className="skip-line">
              {payNote === "checking" ? (
                <p>{money.checking}</p>
              ) : place?.priority ? (
                <p className="place">{money.paid}</p>
              ) : place?.pay && place.status === "waiting" ? (
                <>
                  <h2>{money.title}</h2>
                  <p className="muted">{money.lead}</p>
                  <button type="button" onClick={skipLine} disabled={payNote === "paying"}>
                    {money.button(place.pay)}
                  </button>
                  <p className="muted small">{money.fine}</p>
                </>
              ) : null}
              {payNote === "late" && <p>{money.late}</p>}
              {payNote === "failed" && <p role="alert">{money.failed}</p>}
            </div>
          )}
          <div className="ticket">
            <h2>{text.queue.linkTitle}</h2>
            <p className="link">
              <a href={queueLink} data-stay>
                {queueLink}
              </a>
            </p>
            <p className="muted">{text.queue.linkNote}</p>
            <button type="button" className="quiet" onClick={() => navigator.clipboard.writeText(queueLink).then(() => setLinkCopied(true))}>
              {linkCopied ? text.queue.copied : text.queue.copy}
            </button>
          </div>
          {emailOn && (
          <div className="ticket">
            <h2>{text.queue.emailTitle}</h2>
            {mailForm(text.queue.emailLabel, text.queue.emailButton, text.queue.emailNote, mailed && text.queue.emailSaved(mailed))}
          </div>
          )}
          <div className="pins-invite">
            <p>{text.queue.pins}</p>
            <a className="button" href={`/map?lang=${lang}`}>
              {text.queue.pinsButton}
            </a>
          </div>
          {place?.status !== "running" && (
            <button type="button" className="quiet" onClick={leaveQueue}>
              {text.queue.cancel}
            </button>
          )}
        </section>
      )}

      {queueNote && (view === "form" || view === "result") && (
        <div className="card notice" role="status">
          <p>{text.queue[queueNote]}</p>
        </div>
      )}

      {view === "form" && error && (
        <div className="card problem" role="alert">
          {stopped && <h2>{text.errorTitle}</h2>}
          <p>{text.errors[error]}</p>
        </div>
      )}

      {view === "form" && restored && (
        <div className="card notice" role="status">
          <p>{text.restored.title}</p>
          <div className="actions">
            <button type="button" onClick={() => setRestored(false)}>
              {text.restored.keep}
            </button>
            <button type="button" className="quiet" onClick={removeAll}>
              {text.restored.remove}
            </button>
          </div>
        </div>
      )}

      {view === "form" && (
      <form
        className="card form"
        onSubmit={(event) => {
          event.preventDefault();
          void analyse();
        }}
      >
        {MAIN.map(field)}
        <VoiceInterview lang={lang} text={text.interview} value={interview} onChange={tell} />
        <details className="more" open={MORE.some((slot) => files[slot]) || undefined}>
          <summary>{text.more}</summary>
          <p className="muted">{text.moreNote}</p>
          {MORE.map(field)}
        </details>
        <p className="muted">
          {text.fileHint} {hasFiles && text.tempNote}
        </p>
        {codeRequired && (
        <label className="field">
          <span className="label">{text.code}</span>
          <span className="secret">
            <input
              type={showCode ? "text" : "password"}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              disabled={busy}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <button
              type="button"
              className="eye"
              aria-label={showCode ? text.hideCode : text.showCode}
              aria-pressed={showCode}
              title={showCode ? text.hideCode : text.showCode}
              onClick={() => setShowCode((shown) => !shown)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
                {showCode && <path d="M4 4l16 16" />}
              </svg>
            </button>
          </span>
        </label>
        )}
        <label className="check">
          <input type="checkbox" checked={improve} onChange={(event) => setImprove(event.target.checked)} />
          <span>{text.improve}</span>
        </label>
        <p className="muted">{text.improveNote}</p>
        <button type="submit">{text.submit}</button>
      </form>
      )}

      {view === "result" && report && (
        <>
          {report.avatar ? (
            <details className="card redraw">
              <summary>{text.caricature.adjust}</summary>
              {fromPhoto && <p className="muted">{text.caricature.made}</p>}
              <div className="adjust">
                {(Object.keys(PARTS) as (keyof typeof PARTS)[]).map((part) => (
                  <label key={part}>
                    {text.caricature.parts[part]}
                    <select value={report.avatar![part] ?? PARTS[part][0]} onChange={(event) => setPart({ [part]: event.target.value })}>
                      {PARTS[part].map((option) => (
                        <option key={option} value={option}>
                          {text.caricature.options[option]}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={report.avatar.glasses}
                    onChange={(event) => setPart({ glasses: event.target.checked })}
                  />
                  <span>{text.caricature.parts.glasses}</span>
                </label>
              </div>
              <div className="actions">
                <button type="button" className="quiet" onClick={() => setReport({ ...report, avatar: undefined })}>
                  {text.caricature.redo}
                </button>
              </div>
            </details>
          ) : (
            <section className="card form">
              <h2>{text.caricature.title}</h2>
              {drawing ? (
                <p className="status" role="status">
                  {text.caricature.making}
                </p>
              ) : (
                <>
                  <p className="muted">{text.caricature.intro}</p>
                  <PhotoPicker photo={photo} onChange={setPhoto} text={text.caricature.photo} />
                  <div className="actions">
                    <button type="button" disabled={!photo} onClick={() => draw(report, photo)}>
                      {text.caricature.make}
                    </button>
                    <button type="button" className="quiet" onClick={() => draw(report, null)}>
                      {text.caricature.makeWithout}
                    </button>
                  </div>
                  <p className="muted">{text.caricature.privacy}</p>
                </>
              )}
              {drawError && !drawing && (
                <p className="error" role="alert">
                  {text.errors[drawError]}
                </p>
              )}
            </section>
          )}
          <ReportView report={report} lang={lang} tag={text.result} />
          {base && base.skills.length > 0 && (
            <Survey
              key={lang}
              original={base}
              lang={lang}
              code={code}
              onChange={(next) => {
                // The caricature belongs to the person, not to one version of the numbers.
                setReport((current) => ({ ...next, avatar: current?.avatar }));
                setShared(null); // a link made earlier shows the earlier numbers
              }}
            />
          )}
          {/* Worked out again whenever the survey changes the numbers. */}
          <Insights
            key={[...report.occupations.map((item) => `${item.id}:${item.share.toFixed(3)}`), ...report.skills.map((item) => `${item.id}:${item.level ?? 0}`)].join("|")}
            report={report}
            lang={lang}
          />
          <PinMe report={report} lang={lang} />
          <section className="card form">
            <h2>{text.share.title}</h2>
            {shared ? (
              <>
                <p>{shared.kept ? text.share.filesKept : text.share.filesDeleted}</p>
                <p className="link">
                  {text.share.done}{" "}
                  <a href={shared.url} data-stay target="_blank" rel="noreferrer">
                    {shared.url}
                  </a>
                </p>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(shared.url).then(() => setCopied(true))}
                >
                  {copied ? text.share.copied : text.share.copy}
                </button>
                {emailOn && mailForm(text.share.emailLabel, text.share.emailButton, text.share.emailNote, mailed && text.share.emailSent(mailed))}
              </>
            ) : (
              <>
                <label className="check">
                  <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
                  <span>{text.share.consent}</span>
                </label>
                <p className="muted">{text.share.consentNote}</p>
                <button type="button" disabled={sharing} onClick={share}>
                  {sharing ? text.share.saving : text.share.button}
                </button>
                {error && (
                  <p className="error" role="alert">
                    {text.errors[error]}
                  </p>
                )}
              </>
            )}
          </section>
          <PrintButton label={pdf.button} note={pdf.note} title={pdf.title(report.job_titles[0] ?? "")} />
          <button type="button" className="quiet again" onClick={startOver}>
            {text.again}
          </button>
        </>
      )}

      {leaveTo && (
        <div className="overlay">
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="leave-title">
            <h2 id="leave-title">{text.leave.title}</h2>
            <p className="muted">{text.leave.body}</p>
            <div className="actions">
              <button type="button" onClick={() => leave(true)}>
                {text.leave.remove}
              </button>
              <button type="button" className="quiet" onClick={() => leave(false)}>
                {text.leave.keep}
              </button>
              <button type="button" className="quiet" onClick={() => setLeaveTo(null)}>
                {text.leave.cancel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
