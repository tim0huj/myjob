"use client";

import { memo, useEffect, useRef, useState } from "react";
import { t, type Lang } from "@/app/text";
import { AI_TYPES, impactOfIsco } from "@/lib/aiImpact";
import type { MapData, MapGroup, MapPoint, Pin } from "@/lib/pins";
import { AI_COLOR } from "./AiImpactCard";
import { Caricature, ItemArt } from "./Caricature";
import { PinColors, PINS_KEY, readOwnPins } from "./PinMe";

const SIZE = 1000; // the map runs from 0 to SIZE on both axes
const MIN_WIDTH = 50; // the closest zoom, in map units across
const MAX_WIDTH = 1300;
const LEVELS = [1, 2, 3, 4, 5] as const;
const GENDERS = ["NO_INFO", "MALE", "FEMALE"] as const;

type View = { x: number; y: number; w: number }; // top left corner and width, in map units
type MapText = ReturnType<typeof t>["map"];
type ErrorKey = keyof MapText["errors"];

type Size = { width: number; height: number };

const count = (n: number) => n.toLocaleString("en-US");

// The whole map, centred in a frame of this size.
function whole(size: Size): View {
  const w = Math.max(SIZE, (SIZE * size.width) / size.height) * 1.04;
  return { w, x: (SIZE - w) / 2, y: (SIZE - (w * size.height) / size.width) / 2 };
}

const centred = (x: number, y: number, w: number, size: Size): View => ({ w, x: x - w / 2, y: y - (w * (size.height / size.width)) / 2 });

// The view after zooming by `factor`, keeping the map point `at` where it is on screen.
function zoomed(old: View, factor: number, at: { x: number; y: number }): View {
  const w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, old.w * factor));
  const scale = w / old.w;
  return { w, x: at.x - (at.x - old.x) * scale, y: at.y - (at.y - old.y) * scale };
}

// The dots never change, so they are drawn once; zooming only changes the viewBox around them.
const Dots = memo(function Dots({ points }: { points: MapPoint[] }) {
  return (
    <g className="dots">
      {points.map((point) => (
        <circle key={point.id} cx={point.x} cy={point.y} r={2.4} data-ai={impactOfIsco(point.code)?.type} />
      ))}
    </g>
  );
});

// Picks the labels that fit without covering one another, first come first served.
function fitLabels<T extends { name: string; x: number; y: number }>(items: T[], view: View, k: number, height: number, taken: number[][]) {
  const shown: T[] = [];
  for (const item of items) {
    const cx = (item.x - view.x) / k;
    const cy = (item.y - view.y) / k;
    const half = (item.name.length * 6.4) / 2 + 6;
    const box = [cx - half, cy - 10, cx + half, cy + 10];
    if (box[2] < 0 || box[0] > view.w / k || box[3] < 0 || box[1] > height) continue;
    if (taken.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
    taken.push(box);
    shown.push(item);
  }
  return shown;
}

// The skill pictures stand in a ring round the face, the first at the top.
const RING = 84; // px from the middle of the face to the middle of a picture

// A small profile: the face in a circle with the skill pictures round it.
// Once the card is fixed by a click, pointing at a picture shows that skill's level.
function PinCardView({ pin, text, locked }: { pin: Pin; text: MapText; locked: boolean }) {
  const card = pin.card;
  const [picked, setPicked] = useState<string | null>(null);
  const skill = card.skills.find((item) => item.name === picked) ?? null;
  return (
    <div className="profile">
      <div className="profile-ring">
        <div className="face" style={{ borderColor: pin.color }}>
          {card.avatar ? (
            <Caricature avatar={card.avatar} title={text.card.caricature(card.occupation)} />
          ) : (
            // No caricature was made for this report: a plain figure in the pin's colour.
            <svg className="portrait" viewBox="0 0 48 48" role="img" aria-label={text.card.portrait}>
              <circle cx="24" cy="24" r="24" fill={pin.color} opacity="0.18" />
              <circle cx="24" cy="19" r="8" fill={pin.color} />
              <path d="M8 44c1-10 8-15 16-15s15 5 16 15" fill={pin.color} />
            </svg>
          )}
        </div>
        {card.skills.map((item, i) => {
          const angle = (i / card.skills.length) * 2 * Math.PI - Math.PI / 2;
          const at = card.avatar ? card.avatar.skills.indexOf(item.name) : -1;
          const art = at >= 0 ? card.avatar!.items[at] : undefined;
          return (
            <button
              key={item.name}
              type="button"
              className={`skill-spot${item.name === picked ? " on" : ""}`}
              style={{ left: `calc(50% + ${(Math.cos(angle) * RING).toFixed(1)}px)`, top: `calc(50% + ${(Math.sin(angle) * RING).toFixed(1)}px)` }}
              aria-label={`${item.name}, ${item.level ? text.card.level(item.level) : text.card.noLevel}`}
              onPointerEnter={() => setPicked(item.name)}
              onPointerLeave={(event) => event.pointerType !== "touch" && setPicked(null)}
              onFocus={() => setPicked(item.name)}
              onBlur={() => setPicked(null)}
              onClick={() => setPicked(item.name)}
            >
              {art ? <ItemArt item={art} size={26} /> : <span aria-hidden="true">{i + 1}</span>}
            </button>
          );
        })}
      </div>
      <strong>{card.occupation}</strong>
      <div className="skill-readout" aria-live="polite">
        {skill ? (
          <>
            <span>{skill.name}</span>
            {skill.level ? (
              <span className="skill-level">
                <span className="level small" aria-hidden="true">
                  {LEVELS.map((n) => (
                    <span key={n} className={n <= skill.level! ? "on" : undefined} />
                  ))}
                </span>
                {text.card.level(skill.level)}
              </span>
            ) : (
              <span className="muted">{text.card.noLevel}</span>
            )}
          </>
        ) : (
          card.skills.length > 0 && <span className="muted">{locked ? text.card.hintLocked : text.card.hintOpen}</span>
        )}
      </div>
    </div>
  );
}

// The full map: every occupation as a dot, and on top of them the pins people saved.
export function MapView({ lang, focus }: { lang: Lang; focus: string | null }) {
  const text = t(lang).map;
  const aiText = t(lang).ai;
  const [data, setData] = useState<MapData | null>(null);
  const [pins, setPins] = useState<Pin[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "empty" | "failed">("loading");
  const [box, setBox] = useState({ width: 800, height: 600 });
  const [view, setView] = useState<View>({ x: 0, y: 0, w: SIZE });
  const [hover, setHover] = useState<MapPoint | null>(null);
  // On a touch screen there is no pointing, so a tap on an occupation shows its tip, with a link.
  const [tapped, setTapped] = useState(false);
  const [active, setActive] = useState<string | null>(null); // the pin whose card shows
  const [locked, setLocked] = useState(false); // opened by a click, so it stays
  const [own, setOwn] = useState<Record<string, string>>({}); // pin id -> its code, where this browser knows it
  const [found, setFound] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  // The pins most like the one whose card is open, fetched when the card is opened by a click.
  const [similar, setSimilar] = useState<{ of: string; items: { id: string; score: number; occupation: string }[] } | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);
  const pressed = useRef<string | null>(null); // the pin a press started on

  const k = view.w / box.width; // map units per screen pixel
  const height = view.w * (box.height / box.width);

  useEffect(() => {
    let alive = true;
    Promise.all([fetch("/api/map"), fetch("/api/pins")])
      .then(async ([map, list]) => {
        if (!map.ok) throw new Error("map");
        const loaded: MapData = await map.json();
        const saved: Pin[] = list.ok ? (await list.json()).pins : [];
        if (!alive) return;
        setData(loaded);
        setPins(saved);
        setStatus(loaded.points.length > 0 ? "ready" : "empty");
        setOwn(Object.fromEntries(readOwnPins().map((pin) => [pin.id, pin.token])));
      })
      .catch(() => alive && setStatus("failed"));
    return () => {
      alive = false;
    };
  }, []);

  // Follows the frame's size. Until the person moves the map it shows all of it,
  // or, when the link names a pin, that pin with its card open.
  const touched = useRef(false);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const size = { width: element.clientWidth, height: element.clientHeight };
      if (size.width === 0 || size.height === 0) return;
      setBox(size);
      if (touched.current) return;
      const pin = focus ? pins.find((item) => item.id === focus) : undefined;
      if (pin) {
        touched.current = true;
        setView(centred(pin.x, pin.y, 260, size));
        setActive(pin.id);
        setLocked(true);
      } else setView(whole(size));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [status, focus, pins]);

  useEffect(() => {
    if (!active || !locked) return;
    let alive = true;
    fetch(`/api/pins/similar?pin=${active}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body) => alive && setSimilar({ of: active, items: body?.similar ?? [] }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [active, locked]);

  const middle = () => ({ x: view.x + view.w / 2, y: view.y + height / 2 });
  function zoom(factor: number, at = middle()) {
    touched.current = true;
    setView((old) => zoomed(old, factor, at));
  }

  function toMap(event: { clientX: number; clientY: number }) {
    const rect = svg.current!.getBoundingClientRect();
    return { x: view.x + (event.clientX - rect.left) * k, y: view.y + (event.clientY - rect.top) * k };
  }

  // Scrolling over the map zooms it instead of the page.
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      touched.current = true;
      setView((old) => {
        const unit = old.w / rect.width;
        const at = { x: old.x + (event.clientX - rect.left) * unit, y: old.y + (event.clientY - rect.top) * unit };
        return zoomed(old, Math.exp(event.deltaY * 0.0015), at);
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [status]);

  function onPointerDown(event: React.PointerEvent<SVGSVGElement>) {
    touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved.current = false;
    // Captured for dragging, the press no longer reaches a pin's own click handler,
    // so the pin under the press is remembered here and opened on release.
    pressed.current = (event.target as Element).closest<SVGGElement>(".pin")?.dataset.id ?? null;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const before = touches.current.get(event.pointerId);
    if (before) {
      const dx = event.clientX - before.x;
      const dy = event.clientY - before.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved.current = true;
      if (touches.current.size === 2) {
        // Two fingers: the distance between them sets the zoom.
        const [other] = [...touches.current].filter(([id]) => id !== event.pointerId).map(([, point]) => point);
        const was = Math.hypot(before.x - other.x, before.y - other.y);
        const now = Math.hypot(event.clientX - other.x, event.clientY - other.y);
        if (was > 0 && now > 0) zoom(was / now, toMap({ clientX: (event.clientX + other.x) / 2, clientY: (event.clientY + other.y) / 2 }));
      } else if (moved.current) {
        touched.current = true;
        setView((old) => ({ ...old, x: old.x - dx * k, y: old.y - dy * k }));
      }
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (hover) setHover(null);
      return;
    }
    if (!data || event.pointerType === "touch") return;
    const best = nearestPoint(event, 9);
    if (best?.id !== hover?.id) {
      setHover(best);
      setTapped(false);
    }
  }

  // The occupation nearest to the pointer, if it is within `reach` screen pixels.
  function nearestPoint(event: { clientX: number; clientY: number }, reach: number): MapPoint | null {
    if (!data) return null;
    const at = toMap(event);
    let best: MapPoint | null = null;
    let nearest = (reach * k) ** 2;
    for (const point of data.points) {
      const distance = (point.x - at.x) ** 2 + (point.y - at.y) ** 2;
      if (distance < nearest) {
        nearest = distance;
        best = point;
      }
    }
    return best;
  }

  function onPointerUp(event: React.PointerEvent<SVGSVGElement>) {
    touches.current.delete(event.pointerId);
    if (moved.current) return;
    // A click on a pin opens its card, and it stays open until its × is pressed (HeeJae's rule).
    // A plain click on the map closes only a card shown by pointing.
    if (pressed.current) {
      setActive(pressed.current);
      setLocked(true);
    } else if (!locked) setActive(null);
    // A tap (no pin under it) shows the nearest occupation, a finger's width around.
    if (event.pointerType === "touch" && !pressed.current) {
      const best = nearestPoint(event, 16);
      setHover(best);
      setTapped(best !== null);
    }
  }

  function close() {
    setLocked(false);
    setActive(null);
  }

  // Esc does what × does, for people on a keyboard.
  useEffect(() => {
    if (!locked) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked]);

  // The owner gives their pin another colour. Shown at once, saved a moment later,
  // so dragging through the colour wheel sends one request, not dozens.
  const recolorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function recolor(pin: Pin, color: string) {
    const before = pin.color;
    setPins((list) => list.map((item) => (item.id === pin.id ? { ...item, color } : item)));
    if (recolorTimer.current) clearTimeout(recolorTimer.current);
    recolorTimer.current = setTimeout(async () => {
      const response = await fetch("/api/pins", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pin.id, token: own[pin.id], color }),
      }).catch(() => null);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (body?.updated) return setMessage(text.card.recolored);
      setPins((list) => list.map((item) => (item.id === pin.id ? { ...item, color: before } : item)));
      setMessage(text.errors.failed);
    }, 600);
  }

  const groupNames = new Map((data?.groups ?? []).map((group) => [group.code, group.name]));
  const labels = { groups: [] as MapGroup[], names: [] as MapPoint[] };
  if (data) {
    const taken: number[][] = [];
    labels.groups = fitLabels(data.groups.filter((group) => group.code.length === 2), view, k, box.height, taken);
    // Close in, the occupations themselves are named.
    if (view.w <= 330) labels.names = fitLabels(data.points, { ...view, y: view.y - 13 * k }, k, box.height, taken).slice(0, 70);
  }

  const marked = new Set([...Object.keys(own), ...found]);
  // Drawn last is drawn on top: marked pins over the others, the open one over all.
  const rank = (pin: Pin) => (pin.id === active ? 2 : marked.has(pin.id) ? 1 : 0);
  const ordered = [...pins].sort((a, b) => rank(a) - rank(b));
  const shown = pins.find((pin) => pin.id === active) ?? null;

  async function remove(pin: Pin) {
    const response = await fetch("/api/pins", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: pin.id, token: own[pin.id] }),
    }).catch(() => null);
    const body = response?.ok ? await response.json().catch(() => null) : null;
    if (!body?.deleted) return setMessage(text.errors.failed);
    setPins((list) => list.filter((item) => item.id !== pin.id));
    setOwn((old) => Object.fromEntries(Object.entries(old).filter(([id]) => id !== pin.id)));
    setFound((list) => list.filter((id) => id !== pin.id));
    const left = readOwnPins().filter((item) => item.id !== pin.id);
    if (left.length > 0) localStorage.setItem(PINS_KEY, JSON.stringify(left));
    else localStorage.removeItem(PINS_KEY);
    setActive(null);
    setLocked(false);
    setMessage(text.card.removed);
  }

  function show(pin: Pin) {
    touched.current = true;
    setView(centred(pin.x, pin.y, Math.min(view.w, 260), box));
    setActive(pin.id);
    setLocked(true);
    frame.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  if (status === "loading") return <p className="empty">{text.loading}</p>;
  if (status === "failed") return <p className="error" role="alert">{text.failed}</p>;
  if (status === "empty" || !data) return <p className="empty">{text.notReady}</p>;

  // Where the open card goes: above its pin, or below when there is no room above.
  const cardAt = shown && { left: (shown.x - view.x) / k, top: (shown.y - view.y) / k };
  const below = cardAt ? cardAt.top < 380 : false;

  return (
    <>
      <p className="lead">{text.lead(count(data.points.length), count(pins.length))}</p>
      <ul className="ai-legend only-ai" aria-label={aiText.mapLegend}>
        {AI_TYPES.map((type) => (
          <li key={type}>
            <span className="swatch" style={{ background: AI_COLOR[type] }} />
            <span className="name">{aiText.types[type].name}</span>
          </li>
        ))}
      </ul>
      <div className="map-frame" ref={frame}>
        <svg
          ref={svg}
          viewBox={`${view.x} ${view.y} ${view.w} ${height}`}
          style={{ "--k": k } as React.CSSProperties}
          role="img"
          aria-label={text.title}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={(event) => touches.current.delete(event.pointerId)}
          onPointerLeave={() => setHover(null)}
        >
          <Dots points={data.points} />
          {hover && <circle className="dot-hover" cx={hover.x} cy={hover.y} r={5 * k} />}
          <g className="map-labels">
            {labels.groups.map((group) => (
              <text key={group.code} x={group.x} y={group.y} className="region">
                {group.name}
              </text>
            ))}
            {labels.names.map((point) => (
              <text key={point.id} x={point.x} y={point.y + 13 * k}>
                {point.name}
              </text>
            ))}
          </g>
          <g className="pins">
            {ordered.map((pin) => (
              <g
                key={pin.id}
                data-id={pin.id}
                className={`pin${marked.has(pin.id) ? " marked" : ""}${pin.id === active ? " active" : ""}`}
                style={{ transform: `translate(${pin.x}px, ${pin.y}px) scale(${k})` }}
                tabIndex={0}
                role="button"
                aria-label={`${pin.card.occupation}${own[pin.id] ? ` (${text.myPin})` : ""}`}
                onPointerEnter={(event) => {
                  if (event.pointerType !== "touch" && !locked) setActive(pin.id);
                }}
                onPointerLeave={() => {
                  if (!locked) setActive(null);
                }}
                onFocus={() => {
                  if (!locked) setActive(pin.id);
                }}
                onBlur={() => {
                  if (!locked) setActive(null);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  setActive(pin.id);
                  setLocked(true);
                }}
              >
                {marked.has(pin.id) && <circle className="halo" cx="0" cy="-17" r="15" />}
                <path d="M0 0C-5-8-10-12-10-18a10 10 0 1 1 20 0c0 6-5 10-10 18Z" fill={pin.color} />
                <circle className="eye" cx="0" cy="-18" r="3.6" />
                {marked.has(pin.id) && (
                  <text y="-36" className="pin-tag">
                    {own[pin.id] ? text.myPin : text.found}
                  </text>
                )}
              </g>
            ))}
          </g>
        </svg>

        {hover && !shown && (
          <div className={`map-tip${tapped ? " tapped" : ""}`} style={{ left: (hover.x - view.x) / k, top: (hover.y - view.y) / k }}>
            <strong>{hover.name}</strong>
            <span className="muted">{groupNames.get(hover.code.slice(0, 2)) ?? text.unclassified}</span>
            <span className="muted only-ai">✦ {impactOfIsco(hover.code) ? aiText.types[impactOfIsco(hover.code)!.type].name : aiText.unknown}</span>
            {tapped && <a href={`/jobs/${hover.id}?lang=${lang}`}>{text.openJob}</a>}
          </div>
        )}

        {shown && cardAt && (
          <div
            className={`pin-card${below ? " below" : ""}${locked ? " locked" : ""}`}
            style={{ left: Math.min(Math.max(cardAt.left, 150), Math.max(box.width - 150, 150)), top: cardAt.top + (below ? 8 : -38) }}
          >
            {locked && (
              <button type="button" className="pin-close" aria-label={text.card.close} title={text.card.close} onClick={close}>
                ×
              </button>
            )}
            <PinCardView key={shown.id} pin={shown} text={text} locked={locked} />
            {locked && own[shown.id] && <PinColors value={shown.color} lang={lang} onPick={(color) => recolor(shown, color)} />}
            {locked && similar?.of === shown.id && similar.items.length > 0 && (
              <>
                <p className="pin-section">{text.card.similar}</p>
                <ol className="pin-list pin-similar">
                  {similar.items.slice(0, 3).map((item) => {
                    const pin = pins.find((other) => other.id === item.id);
                    return pin ? (
                      <li key={item.id}>
                        <button type="button" onClick={() => show(pin)}>
                          {item.occupation}
                        </button>
                        <span className="value muted">{text.card.alike(`${Math.round(item.score * 100)}%`)}</span>
                      </li>
                    ) : null;
                  })}
                </ol>
              </>
            )}
            {locked && (
              <div className="actions">
                <button
                  type="button"
                  className="quiet"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(`${window.location.origin}/map?pin=${shown.id}&lang=${lang}`)
                      .then(() => setMessage(text.card.copied))
                  }
                >
                  {text.card.link}
                </button>
                {own[shown.id] && (
                  <button type="button" className="quiet" onClick={() => remove(shown)}>
                    {text.card.remove}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="map-zoom">
          <button type="button" className="quiet" aria-label={text.zoomIn} title={text.zoomIn} onClick={() => zoom(0.6)}>
            +
          </button>
          <button type="button" className="quiet" aria-label={text.zoomOut} title={text.zoomOut} onClick={() => zoom(1 / 0.6)}>
            −
          </button>
          <button
            type="button"
            className="quiet"
            aria-label={text.reset}
            title={text.reset}
            onClick={() => {
              touched.current = false;
              setView(whole(box));
            }}
          >
            ⤢
          </button>
        </div>
      </div>
      <p className="muted map-hint">{text.hint}</p>
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
      {pins.length === 0 && <p className="empty">{text.empty}</p>}

      <FindPin
        text={text}
        onFound={(ids, code) => {
          setFound(ids);
          // The code proves the pin is theirs, so they may delete it here too.
          if (code && ids.length === 1) setOwn((old) => ({ ...old, [ids[0]]: code }));
          const first = pins.find((pin) => ids.includes(pin.id));
          if (first) show(first);
        }}
      />

      {pins.length > 0 && (
        <details className="card pin-table">
          <summary>{text.list.title(count(pins.length))}</summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{text.list.occupation}</th>
                  <th>{text.list.skill}</th>
                  <th>{text.list.career}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pins.map((pin) => (
                  <tr key={pin.id}>
                    <td>
                      <span className="swatch" style={{ background: pin.color }} /> {pin.card.occupation}
                      {own[pin.id] ? ` · ${text.myPin}` : ""}
                    </td>
                    <td>{pin.card.skill ?? "—"}</td>
                    <td className="value">{pin.card.career_years !== null ? text.list.years(pin.card.career_years) : "—"}</td>
                    <td>
                      <button type="button" className="quiet" onClick={() => show(pin)}>
                        {text.list.show}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}

// "Find my pin": with the code, or with the birth date and gender stored with the pin.
function FindPin({ text, onFound }: { text: MapText; onFound: (ids: string[], code: string | null) => void }) {
  const [mode, setMode] = useState<"code" | "birth">("code");
  const [code, setCode] = useState("");
  const [birth, setBirth] = useState("");
  const [gender, setGender] = useState<(typeof GENDERS)[number]>("NO_INFO");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);

  async function find(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/pins/find", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "code" ? { code } : { birth_date: birth, gender }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return setError(body.error in text.errors ? body.error : "failed");
      setResult(body.ids.length > 0 ? text.find.some(body.ids.length) : text.find.none);
      onFound(body.ids, mode === "code" ? code : null);
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="card find-pin">
      <summary>{text.find.title}</summary>
      <form className="form" onSubmit={find}>
        <div className="tabs" role="tablist">
          {(["code", "birth"] as const).map((value) => (
            <button key={value} type="button" role="tab" aria-selected={mode === value} className="quiet" onClick={() => setMode(value)}>
              {value === "code" ? text.find.byCode : text.find.byBirth}
            </button>
          ))}
        </div>
        {mode === "code" ? (
          <label className="field">
            <span className="label">{text.find.code}</span>
            <input type="text" autoComplete="off" maxLength={12} placeholder="ABCD-2345" value={code} onChange={(event) => setCode(event.target.value)} />
            <span className="muted">{text.find.codeHint}</span>
          </label>
        ) : (
          <>
            <div className="pin-hidden">
              <label className="field">
                <span className="label">YYYYMMDD</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={8}
                  placeholder="19900214"
                  value={birth}
                  onChange={(event) => setBirth(event.target.value.replace(/\D/g, ""))}
                />
              </label>
              <label className="field">
                <span className="label">MALE / FEMALE / No Info</span>
                <select value={gender} onChange={(event) => setGender(event.target.value as typeof gender)}>
                  {GENDERS.map((value) => (
                    <option key={value} value={value}>
                      {value === "NO_INFO" ? "No Info" : value}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="muted">{text.find.birthHint}</p>
          </>
        )}
        <button type="submit" disabled={busy}>
          {busy ? text.find.searching : text.find.button}
        </button>
        {result && <p role="status">{result}</p>}
        {error && (
          <p className="error" role="alert">
            {text.errors[error]}
          </p>
        )}
      </form>
    </details>
  );
}
