import type { ReactNode } from "react";
import type { Avatar } from "@/lib/avatar";

const SKIN: Record<Avatar["skin"], [string, string]> = {
  // [skin, shade]
  s1: ["#fde3d0", "#efc4a8"],
  s2: ["#f7d0b0", "#e5b08a"],
  s3: ["#edbf94", "#d6a172"],
  s4: ["#d49d6a", "#b97f4c"],
  s5: ["#a9713f", "#8c5a2e"],
  s6: ["#6f4526", "#57341b"],
};
const HAIR: Record<Avatar["hairColor"], string> = {
  black: "#26211f",
  brown: "#6b4226",
  blonde: "#e0b35a",
  red: "#b5522d",
  gray: "#8f9296",
  white: "#e9e9e6",
};
const INK = "#2a2522";

const cap = "M70 100 C66 50 174 50 170 100 C160 78 140 68 120 68 C100 68 80 78 70 100Z";
const swept = "M68 104 C62 46 178 46 172 104 C168 84 150 70 128 72 C112 88 88 92 68 104Z";

// Hair is drawn in two layers: behind the head, and over the forehead.
const HAIR_SHAPES: Record<Avatar["hair"], { back?: ReactNode; front?: ReactNode }> = {
  short: { front: <path d={cap} /> },
  side: { front: <path d={swept} /> },
  buzz: { front: <path d="M71 96 C70 54 170 54 169 96 C158 76 140 68 120 68 C100 68 82 76 71 96Z" opacity="0.8" /> },
  bald: {},
  bob: { back: <path d="M62 100 C56 40 184 40 178 100 L181 150 C160 164 80 164 59 150Z" />, front: <path d={swept} /> },
  long: { back: <path d="M64 100 C56 40 184 40 176 100 L184 196 C160 206 80 206 56 196Z" />, front: <path d={cap} /> },
  ponytail: {
    back: <path d="M160 62 C204 56 210 120 192 156 C188 132 180 110 164 96Z" />,
    front: <path d={cap} />,
  },
  bun: { back: <circle cx="120" cy="42" r="19" />, front: <path d={cap} /> },
  curly: {
    back: (
      <>
        {[[72, 84], [78, 62], [96, 48], [120, 43], [144, 48], [162, 62], [168, 84], [66, 106], [174, 106]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="17" />
        ))}
      </>
    ),
    front: (
      <>
        {[[84, 76], [102, 68], [120, 66], [138, 68], [156, 76]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="13" />
        ))}
      </>
    ),
  },
};

const TORSO = "M40 280 C40 214 70 188 104 181 L136 181 C170 188 200 214 200 280Z";
const torso = (fill: string) => <path d={TORSO} fill={fill} />;
const collar = (fill: string) => (
  <>
    <path d="M104 181 L120 204 L98 210Z" fill={fill} />
    <path d="M136 181 L120 204 L142 210Z" fill={fill} />
  </>
);
const vee = (fill: string, depth = 222) => <path d={`M102 181 L138 181 L120 ${depth}Z`} fill={fill} />;

// Clothes for the upper body, by kind of work.
function outfit(kind: Avatar["outfit"], skin: string): ReactNode {
  switch (kind) {
    case "suit":
      return (
        <>
          {torso("#27344d")}
          {vee("#ffffff", 236)}
          <path d="M116 200 L124 200 L128 232 L120 242 L112 232Z" fill="#c0392b" />
          <path d="M102 181 L120 236 L92 222 L88 196Z" fill="#1c2638" />
          <path d="M138 181 L120 236 L148 222 L152 196Z" fill="#1c2638" />
          <path d="M150 238 h18 v5 h-18z" fill="#ffffff" opacity="0.85" />
        </>
      );
    case "shirt":
      return (
        <>
          {torso("#8fb8e8")}
          {collar("#ffffff")}
          <path d="M120 204 V280" stroke="#6d9ad0" strokeWidth="2" />
          {[222, 244, 266].map((y) => (
            <circle key={y} cx="120" cy={y} r="2.6" fill="#ffffff" />
          ))}
          <path d="M146 226 h22 v20 h-22z" fill="none" stroke="#6d9ad0" strokeWidth="2" />
        </>
      );
    case "hoodie":
      return (
        <>
          <path d="M76 196 C80 150 160 150 164 196Z" fill="#59606b" />
          {torso("#6f7783")}
          <path d="M100 181 C108 204 132 204 140 181 L134 181 C128 194 112 194 106 181Z" fill="#59606b" />
          <path d="M110 198 V232 M130 198 V232" stroke="#ecebe6" strokeWidth="3" strokeLinecap="round" />
          <path d="M86 248 H154 V280 H86Z" fill="#646b77" />
        </>
      );
    case "labcoat":
      return (
        <>
          {torso("#f7f7f4")}
          <path d={TORSO} fill="none" stroke="#cfd2d6" strokeWidth="2" />
          {vee("#3aa6a0", 232)}
          <path d="M102 181 L120 232 L94 218 L90 196Z" fill="#ffffff" stroke="#cfd2d6" strokeWidth="2" />
          <path d="M138 181 L120 232 L146 218 L150 196Z" fill="#ffffff" stroke="#cfd2d6" strokeWidth="2" />
          <path d="M146 236 h24 v24 h-24z" fill="none" stroke="#cfd2d6" strokeWidth="2" />
          <path d="M152 228 v16 M158 230 v14" stroke="#257de0" strokeWidth="3" strokeLinecap="round" />
        </>
      );
    case "scrubs":
      return (
        <>
          {torso("#2fa39b")}
          {vee(skin, 212)}
          <path d="M102 181 L120 212 L138 181" fill="none" stroke="#238179" strokeWidth="4" strokeLinejoin="round" />
          <path d="M144 232 h24 v22 h-24z" fill="none" stroke="#238179" strokeWidth="2.5" />
        </>
      );
    case "apron":
      return (
        <>
          {torso("#f3f1ea")}
          {collar("#ffffff")}
          <path d="M100 184 L92 214 M140 184 L148 214" stroke="#b5472f" strokeWidth="6" strokeLinecap="round" />
          <path d="M88 212 H152 L160 280 H80Z" fill="#c9553a" />
          <path d="M104 244 h32 v22 h-32z" fill="none" stroke="#a8432c" strokeWidth="2.5" />
        </>
      );
    case "hivis":
      return (
        <>
          {torso("#7d8794")}
          <path d="M72 198 L104 181 L120 216 L136 181 L168 198 L176 280 H64Z" fill="#ff8a1f" />
          <path d="M104 181 L120 216 L136 181" fill="none" stroke="#e06f0a" strokeWidth="3" />
          <path d="M84 200 L80 280 M156 200 L160 280" stroke="#f4f0a0" strokeWidth="8" />
          <path d="M66 252 H174" stroke="#f4f0a0" strokeWidth="8" />
        </>
      );
    case "overalls":
      return (
        <>
          {torso("#c9523f")}
          {collar("#b24333")}
          <path d="M98 184 L92 226 M142 184 L148 226" stroke="#3f6ea8" strokeWidth="9" strokeLinecap="round" />
          <path d="M86 222 H154 V280 H86Z" fill="#4a7dbb" />
          <circle cx="93" cy="228" r="3.4" fill="#f1c84b" />
          <circle cx="147" cy="228" r="3.4" fill="#f1c84b" />
          <path d="M106 240 h28 v18 h-28z" fill="none" stroke="#3f6ea8" strokeWidth="2.5" />
        </>
      );
    case "uniform":
      return (
        <>
          {torso("#2d4a7a")}
          {collar("#243c63")}
          <path d="M117 204 h6 l3 26 l-6 8 l-6 -8z" fill="#16233b" />
          <path d="M60 204 l24 -10 l4 9 l-24 11z M180 204 l-24 -10 l-4 9 l24 11z" fill="#f1c84b" />
          <path d="M150 228 l8 -4 l8 4 v9 c0 6 -8 10 -8 10 s-8 -4 -8 -10z" fill="#f1c84b" />
          {[236, 258].map((y) => (
            <circle key={y} cx="120" cy={y + 10} r="2.6" fill="#f1c84b" />
          ))}
        </>
      );
    case "cardigan":
      return (
        <>
          {torso("#f3f1ea")}
          {collar("#ffffff")}
          <path d="M40 280 C40 214 70 188 102 181 L112 280Z" fill="#b9805a" />
          <path d="M200 280 C200 214 170 188 138 181 L128 280Z" fill="#b9805a" />
          {[232, 256].map((y) => (
            <circle key={y} cx="107" cy={y} r="3" fill="#7c5236" />
          ))}
        </>
      );
    case "turtleneck":
      return (
        <>
          {torso("#2b2b30")}
          <path d="M103 170 H137 V190 C130 196 110 196 103 190Z" fill="#3a3a41" />
          <path d="M110 174 V192 M120 174 V194 M130 174 V192" stroke="#2b2b30" strokeWidth="1.5" />
        </>
      );
    case "sportswear":
      return (
        <>
          {torso("#e9483f")}
          <path d="M104 181 C108 198 132 198 136 181" fill={skin} stroke="#ffffff" strokeWidth="5" />
          <path d="M62 204 L52 280 M178 204 L188 280" stroke="#ffffff" strokeWidth="7" />
          <path d="M140 226 l6 12 l13 1 l-10 9 l3 13 l-12 -7 l-12 7 l3 -13 l-10 -9 l13 -1z" fill="#ffffff" transform="translate(48 30) scale(0.5)" />
        </>
      );
  }
}

// Worn on the head or round the neck.
function accessory(kind: Avatar["accessory"]): ReactNode {
  switch (kind) {
    case "none":
      return null;
    case "hardhat":
      return (
        <>
          <path d="M68 84 C68 28 172 28 172 84Z" fill="#f6c21c" />
          <path d="M112 36 h16 v48 h-16z" fill="#e3ae0b" />
          <path d="M58 82 H182 a5 5 0 0 1 0 10 H58 a5 5 0 0 1 0 -10z" fill="#e3ae0b" />
        </>
      );
    case "headset":
      return (
        <>
          <path d="M68 108 C60 30 180 30 172 108" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />
          <rect x="58" y="98" width="16" height="30" rx="7" fill={INK} />
          <rect x="166" y="98" width="16" height="30" rx="7" fill={INK} />
          <path d="M66 126 C66 150 86 152 100 148" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <rect x="96" y="143" width="14" height="9" rx="4.5" fill={INK} />
        </>
      );
    case "chefhat":
      return (
        <>
          <path d="M80 76 C52 70 56 30 86 36 C92 12 148 12 154 36 C184 30 188 70 160 76Z" fill="#ffffff" stroke="#d9d9d4" strokeWidth="2" />
          <path d="M78 72 H162 V90 H78Z" fill="#ffffff" stroke="#d9d9d4" strokeWidth="2" />
        </>
      );
    case "stethoscope":
      return (
        <>
          <path d="M96 182 C92 220 104 236 120 236 C136 236 148 220 144 182" fill="none" stroke="#3b4350" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M120 236 V250" stroke="#3b4350" strokeWidth="4.5" />
          <circle cx="120" cy="257" r="8" fill="#c9ced6" stroke="#3b4350" strokeWidth="3" />
        </>
      );
    case "cap":
      return (
        <>
          <path d="M70 86 C70 34 170 34 170 86Z" fill="#2f6fb5" />
          <path d="M70 82 H170 C196 82 204 94 200 98 H70Z" fill="#245a94" />
          <circle cx="120" cy="46" r="5" fill="#245a94" />
        </>
      );
    case "beret":
      return (
        <>
          <path d="M62 78 C58 34 176 26 182 66 C184 82 150 84 120 82 C96 80 70 90 62 78Z" fill="#b7352f" />
          <path d="M120 34 v-10" stroke="#b7352f" strokeWidth="5" strokeLinecap="round" />
        </>
      );
    case "gradcap":
      return (
        <>
          <path d="M82 62 H158 V84 H82Z" fill="#23262d" />
          <path d="M120 34 L190 58 L120 82 L50 58Z" fill="#2f333c" />
          <path d="M184 60 V92" stroke="#f1c84b" strokeWidth="3" />
          <circle cx="184" cy="96" r="5" fill="#f1c84b" />
        </>
      );
  }
}

// Line pictures for skills, on a 24 by 24 grid.
const ICONS: Record<Avatar["items"][number], string> = {
  laptop: "M5 6h14v9H5z M2.5 18.5h19",
  code: "M9 7l-5 5 5 5 M15 7l5 5-5 5",
  database: "M5 6.5c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z M5 6.5v11c0 1.7 3.1 3 7 3s7-1.3 7-3v-11 M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
  chart: "M4 4v16h16 M8.5 16v-4 M12.5 16V8 M16.5 16v-6",
  calculator: "M6 3h12v18H6z M9 7h6 M9 12h.01 M12 12h.01 M15 12h.01 M9 16h.01 M12 16h.01 M15 16h.01",
  coin: "M12 3a9 9 0 100 18 9 9 0 000-18z M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.6.8-2.6 2s1 1.7 2.6 2 2.6.8 2.6 2-1.1 2-2.6 2c-1.100 0-2-.4-2.500-1.200 M12 6.500v11",
  clipboard: "M8 5H6v16h12V5h-2 M9 3.5h6v3H9z M9 11h6 M9 15h6",
  pen: "M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19z M14 6.500l3.500 3.500",
  book: "M4 5c3-1 5.500-.500 8 1v13c-2.500-1.500-5-2-8-1z M20 5c-3-1-5.500-.500-8 1v13c2.500-1.500 5-2 8-1z",
  megaphone: "M4 10v4h3l8 4V6l-8 4z M18 9.500a3.500 3.500 0 010 5 M7 14l1 5h2.500",
  handshake: "M2.500 8l4-2 4.500 1.500L13.500 6l4 0 4 2v6l-2.500 1-5 4-6.500-4.500-2.500-.500z M11 7.500l-2.500 3c1 1 2.500 1 3.500 0l1.500-1.500 5.500 5",
  people: "M8.500 11a3 3 0 100-6 3 3 0 000 6z M2.500 19c0-3 2.700-5 6-5s6 2 6 5 M16 11a2.500 2.500 0 100-5 M17.500 14.200c2.300.500 4 2.300 4 4.800",
  speech: "M4 5h16v11h-9l-4.500 4v-4H4z M8 9.500h8 M8 12.500h5",
  globe: "M12 3a9 9 0 100 18 9 9 0 000-18z M3 12h18 M12 3c2.500 2.500 3.500 5.500 3.500 9s-1 6.500-3.500 9c-2.500-2.500-3.500-5.500-3.500-9s1-6.500 3.500-9z",
  magnifier: "M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13z M15.500 15.500L20.500 20.500",
  lightbulb: "M9 17h6 M10 20.500h4 M12 3.500a6 6 0 00-3.500 10.900c.500.400.500 1.100.500 2.600h6c0-1.500 0-2.200.500-2.600A6 6 0 0012 3.500z",
  gear: "M12 8.500a3.500 3.500 0 100 7 3.500 3.500 0 000-7z M12 2.500v3 M12 18.500v3 M2.500 12h3 M18.500 12h3 M5.300 5.300l2.100 2.100 M16.600 16.600l2.100 2.100 M5.300 18.700l2.100-2.100 M16.600 7.400l2.100-2.100",
  wrench: "M20 6.500a4.500 4.500 0 01-6.300 4.100L6 18.500 3.500 16l7.900-7.700A4.500 4.500 0 0117.500 4l-3 3 .500 2 2 .500z",
  flask: "M9.500 3.500h5 M10.500 3.500v6L5 19c-.500 1 0 1.500 1 1.500h12c1 0 1.500-.500 1-1.500l-5.500-9.500v-6 M7.500 15h9",
  heart: "M12 20s-7.500-4.500-7.500-10A4.200 4.200 0 0112 7.500 4.200 4.200 0 0119.500 10c0 5.500-7.500 10-7.500 10z",
  shield: "M12 3l7.500 2.500v6c0 4.500-3 7.500-7.500 9.500-4.500-2-7.500-5-7.500-9.500v-6z M8.500 12l2.500 2.500 4.500-5",
  scales: "M12 4v16 M7.500 20h9 M5 7.500h14 M5 7.500l-2.500 6a2.500 2.500 0 005 0z M19 7.500l-2.500 6a2.500 2.500 0 005 0z",
  truck: "M2.500 6.500h11v10h-11z M13.500 10h4l3 3v3.500h-7z M6.500 19a2 2 0 100-4 2 2 0 000 4z M17 19a2 2 0 100-4 2 2 0 000 4z",
  cart: "M3 4h2.500l2.500 11h10l2-8H7 M9.500 20a1.300 1.300 0 100-2.600 1.300 1.300 0 000 2.600z M16.500 20a1.300 1.300 0 100-2.600 1.300 1.300 0 000 2.600z",
  camera: "M3.500 8h4l1.500-2.500h6L16.500 8h4v11h-17z M12 10.500a3.200 3.200 0 100 6.400 3.200 3.200 0 000-6.400z",
  palette: "M12 3.500a8.500 8.500 0 100 17c1.500 0 2-1 1.500-2-.700-1.500.200-2.500 1.500-2.500h2a3.500 3.500 0 003.500-3.500c0-5-4-9-8.500-9z M7.500 12h.01 M9.500 8h.01 M14 7.500h.01 M17 11h.01",
  leaf: "M5 19c0-9 5-14 15-14 0 10-5 15-14 14z M5 19c3-5 6-8 10-10",
  phone: "M8 3h8v18H8z M11 18h2",
};

const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
const SPOTS = [
  [40, 70],
  [280, 70],
  [280, 176],
];

// The person as a cartoon: looks from their photo, clothes from their top
// occupation, and a picture for each top skill around them.
export function Caricature({ avatar, title }: { avatar: Avatar; title: string }) {
  const [skin, shade] = SKIN[avatar.skin];
  const hair = HAIR[avatar.hairColor];
  const shapes = HAIR_SHAPES[avatar.hair];
  // A hat sits where the hair on top would be; keep only what shows below it.
  const hat = ["hardhat", "chefhat", "cap", "beret", "gradcap"].includes(avatar.accessory);
  return (
    <figure className="caricature">
      <svg viewBox="0 0 320 280" role="img" aria-label={title}>
        <circle cx="160" cy="150" r="124" fill="var(--track)" />
        <g transform="translate(40 0)">
          <g fill={hair}>{shapes.back}</g>
          <rect x="106" y="150" width="28" height="36" rx="10" fill={shade} />
          {outfit(avatar.outfit, skin)}
          <circle cx="70" cy="114" r="9" fill={skin} />
          <circle cx="170" cy="114" r="9" fill={skin} />
          <ellipse cx="120" cy="108" rx="50" ry="56" fill={skin} />
          {avatar.beard === "stubble" && (
            <path d="M74 124 C78 168 162 168 166 124 C156 150 144 158 120 158 C96 158 84 150 74 124Z" fill={INK} opacity="0.16" />
          )}
          {avatar.beard === "full" && (
            <path d="M71 116 C72 176 168 176 169 116 C162 138 150 142 120 142 C90 142 78 138 71 116Z" fill={hair} />
          )}
          <circle cx="88" cy="128" r="9" fill="#f26d6d" opacity="0.22" />
          <circle cx="152" cy="128" r="9" fill="#f26d6d" opacity="0.22" />
          <circle cx="101" cy="110" r="4.6" fill={INK} />
          <circle cx="139" cy="110" r="4.6" fill={INK} />
          <circle cx="102.6" cy="108.400" r="1.500" fill="#ffffff" />
          <circle cx="140.600" cy="108.400" r="1.500" fill="#ffffff" />
          <path d="M92 97 q9 -6 18 -1 M130 96 q9 -5 18 1" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" opacity="0.8" />
          <path d="M117 121 q3 4 6 0" fill="none" stroke={shade} strokeWidth="3" strokeLinecap="round" />
          <path d="M105 134 Q120 149 135 134" fill="#ffffff" stroke={INK} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          {avatar.beard === "mustache" && <path d="M102 131 C108 122 116 124 120 128 C124 124 132 122 138 131 C130 130 124 132 120 131 C116 132 110 130 102 131Z" fill={hair} />}
          {!hat && <g fill={hair}>{shapes.front}</g>}
          {hat && avatar.hair !== "bald" && <path d="M70 104 C70 92 74 86 80 82 L78 100Z M170 104 C170 92 166 86 160 82 L162 100Z" fill={hair} />}
          {avatar.glasses && (
            <g fill="rgb(255 255 255 / 0.25)" stroke={INK} strokeWidth="3">
              <rect x="86" y="98" width="30" height="24" rx="10" />
              <rect x="124" y="98" width="30" height="24" rx="10" />
              <path d="M116 108 h8 M86 106 l-14 -3 M154 106 l14 -3" fill="none" />
            </g>
          )}
          {accessory(avatar.accessory)}
        </g>
        {avatar.items.slice(0, SPOTS.length).map((item, i) => (
          <g key={`${item}-${i}`} transform={`translate(${SPOTS[i][0]} ${SPOTS[i][1]})`}>
            <title>{avatar.skills[i]}</title>
            <circle r="29" fill="var(--surface-1)" stroke={SERIES[i]} strokeWidth="3.500" />
            <path
              d={ICONS[item]}
              transform="translate(-18 -18) scale(1.500)"
              fill="none"
              stroke={SERIES[i]}
              strokeWidth="1.700"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ))}
      </svg>
      {avatar.skills.length > 0 && (
        <figcaption>
          {avatar.skills.map((skill, i) => (
            <span key={skill}>
              <i style={{ background: SERIES[i] }} />
              {skill}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
