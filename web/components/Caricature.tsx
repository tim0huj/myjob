import { useId, type ReactNode } from "react";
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

// The top curves rise above the crown (y 52) so no skin shows through the hair.
const cap = "M70 100 C60 26 180 26 170 100 C160 78 140 68 120 68 C100 68 80 78 70 100Z";
const swept = "M68 104 C58 24 182 24 172 104 C168 84 150 70 128 72 C112 88 88 92 68 104Z";

// Hair is drawn in two layers: behind the head, and over the forehead.
// `back` goes behind the body too, so long hair never covers the neck; `over` falls in front of the shoulders.
const HAIR_SHAPES: Record<Avatar["hair"], { back?: ReactNode; front?: ReactNode; over?: ReactNode }> = {
  short: { front: <path d={cap} /> },
  side: { front: <path d={swept} /> },
  buzz: { front: <path d="M71 96 C64 28 176 28 169 96 C158 76 140 68 120 68 C100 68 82 76 71 96Z" opacity="0.8" /> },
  bald: {},
  bob: { back: <path d="M62 100 C54 22 186 22 178 100 L181 150 C160 164 80 164 59 150Z" />, front: <path d={swept} /> },
  long: {
    back: <path d="M64 100 C54 22 186 22 176 100 L186 204 C160 214 80 214 54 204Z" />,
    front: <path d={cap} />,
    over: (
      <>
        <path d="M68 96 C58 140 54 200 64 244 C78 242 86 222 84 190 C82 160 80 126 76 104Z" />
        <path d="M172 96 C182 140 186 200 176 244 C162 242 154 222 156 190 C158 160 160 126 164 104Z" />
      </>
    ),
  },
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

// Worn on the head.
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
      return null; // worn round the neck: drawn with the body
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

// The body is drawn full length in a flat style: solid shapes, one darker
// tone for depth, real proportions rather than a big-headed cartoon.
type Look = {
  top: string; // jacket or shirt
  topShade: string;
  sleeves: "long" | "short";
  legs: string;
  legsShade: string;
  shoes: string;
  detail?: (skin: string) => ReactNode; // drawn over the torso and legs
  fittedDetail?: (skin: string) => ReactNode; // used instead of `detail` for the fitted cut
  prop?: ReactNode; // held in the hand on the right, drawn around its grip at 0,0
};

const belt = (fill: string, buckle: string) => (
  <>
    <path d="M88 198 H152 V210 H88Z" fill={fill} />
    <rect x="114" y="199" width="12" height="10" rx="2" fill={buckle} />
  </>
);
const shirtCollar = (fill: string) => <path d="M108 100 L120 116 L132 100 L128 97 L120 106 L112 97Z" fill={fill} />;
const toolBelt = (
  <>
    <path d="M86 200 H154 V212 H86Z" fill="#8a5a33" />
    <rect x="114" y="200" width="12" height="12" rx="2" fill="#d9a441" />
    <path d="M88 210 h20 v24 a6 6 0 0 1 -6 6 h-8 a6 6 0 0 1 -6 -6z" fill="#a6683c" />
    <path d="M94 204 v20 M101 206 v16" stroke="#c9ced6" strokeWidth="4" strokeLinecap="round" />
    <path d="M134 210 h18 v20 a5 5 0 0 1 -5 5 h-8 a5 5 0 0 1 -5 -5z" fill="#a6683c" />
  </>
);

const LOOKS: Record<Avatar["outfit"], Look> = {
  suit: {
    top: "#27344d", topShade: "#1c2638", sleeves: "long", legs: "#27344d", legsShade: "#1c2638", shoes: "#1b1b1f",
    detail: () => (
      <>
        <path d="M106 100 L134 100 L120 168Z" fill="#ffffff" />
        <path d="M117 112 h6 l3 34 l-6 8 l-6 -8z" fill="#c0392b" />
        <path d="M106 100 L120 168 L100 132 L98 108Z M134 100 L120 168 L140 132 L142 108Z" fill="#1c2638" />
        <path d="M120 168 V208" stroke="#1c2638" strokeWidth="2" />
        <circle cx="124" cy="182" r="2.400" fill="#8b93a3" />
        <path d="M136 134 h12 v4 h-12z" fill="#ffffff" />
      </>
    ),
    // A blazer over a blouse, no tie.
    fittedDetail: (skin) => (
      <>
        <path d="M104 99 L136 99 L120 150Z" fill={skin} />
        <path d="M107 104 L133 104 L120 152Z" fill="#ffffff" />
        <path d="M104 99 L120 156 L99 128 L97 106Z M136 99 L120 156 L141 128 L143 106Z" fill="#1c2638" />
        <path d="M120 156 V208" stroke="#1c2638" strokeWidth="2" />
        <circle cx="124" cy="170" r="2.400" fill="#8b93a3" />
      </>
    ),
    prop: (
      <>
        <path d="M-8 6 v-8 a4 4 0 0 1 4 -4 h8 a4 4 0 0 1 4 4 v8" fill="none" stroke="#5b3a21" strokeWidth="4" />
        <rect x="-24" y="6" width="48" height="36" rx="5" fill="#8a5a33" />
        <path d="M-24 20 H24" stroke="#5b3a21" strokeWidth="3" />
        <rect x="-5" y="16" width="10" height="9" rx="2" fill="#d9a441" />
      </>
    ),
  },
  shirt: {
    top: "#8fb8e8", topShade: "#6d9ad0", sleeves: "long", legs: "#4a5261", legsShade: "#3a414e", shoes: "#6b4226",
    detail: () => (
      <>
        {shirtCollar("#ffffff")}
        <path d="M120 116 V198" stroke="#6d9ad0" strokeWidth="2" />
        {[132, 154, 176].map((y) => <circle key={y} cx="120" cy={y} r="2.200" fill="#ffffff" />)}
        <path d="M134 128 h14 v14 h-14z" fill="none" stroke="#6d9ad0" strokeWidth="2" />
        {belt("#3b2a1c", "#d9a441")}
      </>
    ),
    prop: (
      <>
        <rect x="-16" y="-14" width="34" height="46" rx="4" fill="#c9ced6" transform="rotate(8)" />
        <rect x="-11" y="-9" width="24" height="30" rx="2" fill="#3f6ea8" transform="rotate(8)" />
      </>
    ),
  },
  hoodie: {
    top: "#6f7783", topShade: "#59606b", sleeves: "long", legs: "#33507a", legsShade: "#27405f", shoes: "#f3f1ea",
    detail: () => (
      <>
        <path d="M104 98 C108 120 132 120 136 98 L130 98 C126 110 114 110 110 98Z" fill="#59606b" />
        <path d="M113 112 V146 M127 112 V146" stroke="#ecebe6" strokeWidth="3" strokeLinecap="round" />
        <path d="M96 166 H144 L148 198 H92Z" fill="#646b77" />
        <path d="M88 200 H152 V210 H88Z" fill="#59606b" />
      </>
    ),
    prop: (
      <>
        <rect x="-16" y="-12" width="34" height="44" rx="4" fill="#2f3a46" transform="rotate(8)" />
        <circle cx="0" cy="12" r="6" fill="#00b894" />
        <rect x="-2" y="-6" width="12" height="7" rx="2" fill="#f6c21c" transform="rotate(8)" />
      </>
    ),
  },
  labcoat: {
    top: "#f4f4f0", topShade: "#d9dcdf", sleeves: "long", legs: "#5b6472", legsShade: "#4a5260", shoes: "#2f3a46",
    detail: () => (
      <>
        <path d="M84 196 H156 L160 286 H80Z" fill="#f4f4f0" />
        <path d="M106 100 L134 100 L120 150Z" fill="#3aa6a0" />
        <path d="M106 100 L120 150 L100 128 L98 108Z M134 100 L120 150 L140 128 L142 108Z" fill="#ffffff" stroke="#d9dcdf" strokeWidth="2" />
        <path d="M120 150 V286" stroke="#d9dcdf" strokeWidth="2" />
        <path d="M130 132 h16 v16 h-16z M92 226 h20 v24 h-20z M128 226 h20 v24 h-20z" fill="none" stroke="#d9dcdf" strokeWidth="2" />
        <path d="M135 126 v12 M140 128 v10" stroke="#257de0" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
    prop: (
      <>
        <path d="M-5 -30 h10 v22 l14 32 a6 6 0 0 1 -5 9 h-28 a6 6 0 0 1 -5 -9 l14 -32z" fill="#eaf4f6" stroke="#b9c6cc" strokeWidth="2" />
        <path d="M-12 10 h24 l7 16 a4 4 0 0 1 -4 6 h-30 a4 4 0 0 1 -4 -6z" fill="#3aa6a0" />
        <rect x="-8" y="-33" width="16" height="5" rx="2" fill="#b9c6cc" />
      </>
    ),
  },
  scrubs: {
    top: "#2fa39b", topShade: "#238179", sleeves: "short", legs: "#2fa39b", legsShade: "#238179", shoes: "#f3f1ea",
    detail: (skin) => (
      <>
        <path d="M108 100 L120 128 L132 100Z" fill={skin} />
        <path d="M108 100 L120 128 L132 100" fill="none" stroke="#238179" strokeWidth="4" strokeLinejoin="round" />
        <path d="M130 150 h18 v20 h-18z M94 176 h18 v20 h-18z" fill="none" stroke="#238179" strokeWidth="2.500" />
        <path d="M88 204 H152" stroke="#238179" strokeWidth="3" />
      </>
    ),
    prop: (
      <>
        <rect x="-18" y="-10" width="36" height="46" rx="4" fill="#a6683c" transform="rotate(6)" />
        <rect x="-13" y="-3" width="26" height="34" fill="#fbf7ee" transform="rotate(6)" />
        <rect x="-7" y="-14" width="14" height="8" rx="2" fill="#8b93a3" transform="rotate(6)" />
        <path d="M-7 8 h14 M-7 15 h14 M-7 22 h9" stroke="#b9c6cc" strokeWidth="2" transform="rotate(6)" />
      </>
    ),
  },
  apron: {
    top: "#f4f4f0", topShade: "#d9dcdf", sleeves: "short", legs: "#3a414e", legsShade: "#2d333d", shoes: "#1b1b1f",
    detail: () => (
      <>
        {shirtCollar("#ffffff")}
        <path d="M104 102 L98 132 M136 102 L142 132" stroke="#a8432c" strokeWidth="5" strokeLinecap="round" />
        <path d="M96 130 H144 L154 290 H86Z" fill="#c9553a" />
        <path d="M86 200 H154" stroke="#a8432c" strokeWidth="5" />
        <path d="M104 222 h32 v24 h-32z" fill="none" stroke="#a8432c" strokeWidth="2.500" />
      </>
    ),
    prop: (
      <>
        <path d="M0 -4 V-46" stroke="#8a5a33" strokeWidth="6" strokeLinecap="round" />
        <path d="M-12 -84 h24 v34 a6 6 0 0 1 -6 6 h-12 a6 6 0 0 1 -6 -6z" fill="#c9ced6" />
        <path d="M-5 -78 v22 M5 -78 v22" stroke="#8b93a3" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
  },
  hivis: {
    top: "#7d8794", topShade: "#69727e", sleeves: "long", legs: "#3f4753", legsShade: "#323944", shoes: "#5b3a21",
    detail: () => (
      <>
        <path d="M88 104 L108 99 L120 130 L132 99 L152 104 L154 198 H86Z" fill="#ff8a1f" />
        <path d="M108 99 L120 130 L132 99" fill="none" stroke="#e06f0a" strokeWidth="3" />
        <path d="M98 102 L96 198 M142 102 L144 198" stroke="#f4f0a0" strokeWidth="7" />
        <path d="M86 172 H154" stroke="#f4f0a0" strokeWidth="7" />
        <path d="M84 318 H116 M124 318 H156" stroke="#f4f0a0" strokeWidth="7" />
        {toolBelt}
      </>
    ),
    prop: (
      <>
        <path d="M-9 8 v-8 a4 4 0 0 1 4 -4 h10 a4 4 0 0 1 4 4 v8" fill="none" stroke="#2f3a46" strokeWidth="4" />
        <rect x="-22" y="8" width="44" height="38" rx="4" fill="#f6c21c" />
        <rect x="-22" y="8" width="44" height="10" rx="4" fill="#e3ae0b" />
        <rect x="-12" y="24" width="24" height="16" rx="2" fill="#a6683c" />
      </>
    ),
  },
  overalls: {
    top: "#d9503f", topShade: "#b24333", sleeves: "short", legs: "#3f6ea8", legsShade: "#335a8a", shoes: "#5b3a21",
    detail: () => (
      <>
        {shirtCollar("#b24333")}
        <path d="M102 102 L98 140 M138 102 L142 140" stroke="#335a8a" strokeWidth="8" strokeLinecap="round" />
        <path d="M94 136 H146 L152 210 H88Z" fill="#3f6ea8" />
        <circle cx="99" cy="141" r="3" fill="#f1c84b" />
        <circle cx="141" cy="141" r="3" fill="#f1c84b" />
        <path d="M108 154 h24 v18 h-24z" fill="none" stroke="#335a8a" strokeWidth="2.500" />
        {toolBelt}
      </>
    ),
    prop: (
      <>
        <path d="M0 4 V-40" stroke="#aeb5bf" strokeWidth="9" strokeLinecap="round" />
        <path d="M-13 -62 a14 14 0 1 0 26 0 l-6 0 v12 h-14 v-12z" fill="#aeb5bf" />
      </>
    ),
  },
  uniform: {
    top: "#2d4a7a", topShade: "#243c63", sleeves: "long", legs: "#22304d", legsShade: "#1a2540", shoes: "#1b1b1f",
    detail: () => (
      <>
        {shirtCollar("#243c63")}
        <path d="M118 108 h4 l3 28 l-5 7 l-5 -7z" fill="#16233b" />
        <path d="M84 106 l20 -6 l2 7 l-20 7z M156 106 l-20 -6 l-2 7 l20 7z" fill="#f1c84b" />
        <path d="M132 126 l7 -3 l7 3 v8 c0 5 -7 9 -7 9 s-7 -4 -7 -9z" fill="#f1c84b" />
        <path d="M94 130 h16 v12 h-16z" fill="none" stroke="#243c63" strokeWidth="2.500" />
        {belt("#16233b", "#f1c84b")}
      </>
    ),
    prop: (
      <>
        <rect x="-9" y="-6" width="18" height="34" rx="4" fill="#2f3a46" />
        <path d="M5 -6 V-26" stroke="#2f3a46" strokeWidth="4" strokeLinecap="round" />
        <rect x="-5" y="0" width="10" height="8" rx="1.500" fill="#00b894" />
      </>
    ),
  },
  cardigan: {
    top: "#b9805a", topShade: "#9b6846", sleeves: "long", legs: "#6b6f5f", legsShade: "#585c4e", shoes: "#6b4226",
    detail: () => (
      <>
        <path d="M104 100 H136 L128 210 H112Z" fill="#f4f4f0" />
        {shirtCollar("#ffffff")}
        <path d="M104 100 L112 210 M136 100 L128 210" stroke="#9b6846" strokeWidth="4" />
        {[150, 172, 194].map((y) => <circle key={y} cx="109" cy={y} r="2.600" fill="#7c5236" />)}
      </>
    ),
    prop: (
      <>
        <rect x="-16" y="-14" width="34" height="44" rx="3" fill="#2f6fb5" transform="rotate(8)" />
        <rect x="-16" y="-14" width="7" height="44" fill="#245a94" transform="rotate(8)" />
        <rect x="-3" y="-5" width="15" height="9" rx="1.500" fill="#f3ead8" transform="rotate(8)" />
      </>
    ),
  },
  turtleneck: {
    top: "#2b2b30", topShade: "#1d1d21", sleeves: "long", legs: "#77736b", legsShade: "#625f58", shoes: "#f3f1ea",
    detail: () => (
      <>
        <path d="M108 86 H132 V104 C128 109 112 109 108 104Z" fill="#3a3a41" />
        {belt("#1d1d21", "#8b93a3")}
      </>
    ),
    prop: (
      <>
        <rect x="-18" y="-16" width="38" height="48" rx="5" fill="#2f3a46" transform="rotate(8)" />
        <rect x="-14" y="-12" width="30" height="40" rx="2" fill="#fbf7ee" transform="rotate(8)" />
        <path d="M-8 14 C-2 -4 4 12 10 -6" fill="none" stroke="#d9503f" strokeWidth="3" strokeLinecap="round" />
        <circle cx="-4" cy="0" r="4" fill="#f6c21c" />
      </>
    ),
  },
  sportswear: {
    top: "#e9483f", topShade: "#c93a32", sleeves: "short", legs: "#22304d", legsShade: "#1a2540", shoes: "#f3f1ea",
    detail: (skin) => (
      <>
        <path d="M108 99 C110 114 130 114 132 99" fill={skin} stroke="#ffffff" strokeWidth="4" />
        <path d="M92 110 L90 198 M148 110 L150 198" stroke="#ffffff" strokeWidth="5" />
        <path d="M110 140 h20 v14 h-20z" fill="#ffffff" />
        <path d="M88 198 H152 V208 H88Z" fill="#1a2540" />
        <path d="M86 214 L82 370 M154 214 L158 370" stroke="#ffffff" strokeWidth="4" />
      </>
    ),
    prop: (
      <>
        <circle cx="2" cy="26" r="19" fill="#f08a2c" />
        <path d="M-17 26 H21 M2 7 V45 M-12 13 C-4 22 -4 30 -12 39 M16 13 C8 22 8 30 16 39" fill="none" stroke="#7a3d12" strokeWidth="2" />
      </>
    ),
  },
};

const C = { yellow: "#f6c21c", red: "#d9503f", blue: "#3f6ea8", teal: "#2fa39b", dark: "#2f3a46", cream: "#fbf7ee", brown: "#a6683c", grey: "#c9ced6", green: "#5aa85a", skin: "#edbf94" };

// A small flat picture for each kind of skill, on a 48 by 48 grid.
const ITEM_ART: Record<Avatar["items"][number], ReactNode> = {
  laptop: (<><rect x="9" y="10" width="30" height="21" rx="3" fill={C.dark} /><rect x="12" y="13" width="24" height="15" fill={C.blue} /><path d="M4 33 h40 l-3 6 H7z" fill={C.grey} /></>),
  code: (<><rect x="5" y="8" width="38" height="32" rx="5" fill={C.dark} /><circle cx="11" cy="14" r="2" fill={C.red} /><circle cx="17" cy="14" r="2" fill={C.yellow} /><path d="M18 22 l-6 6 6 6 M30 22 l6 6 -6 6 M26 20 l-4 16" fill="none" stroke={C.teal} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></>),
  database: (<>{[30, 21, 12].map((y, i) => (<g key={y}><path d={`M9 ${y} v7 c0 6 30 6 30 0 v-7z`} fill={i === 1 ? C.teal : C.blue} /><ellipse cx="24" cy={y} rx="15" ry="5" fill={i === 1 ? "#55bdb5" : "#5f8cc4"} /></g>))}</>),
  chart: (<><rect x="5" y="7" width="38" height="34" rx="4" fill={C.cream} stroke={C.grey} strokeWidth="2" /><rect x="11" y="24" width="7" height="12" fill={C.red} /><rect x="21" y="16" width="7" height="20" fill={C.yellow} /><rect x="31" y="20" width="7" height="16" fill={C.teal} /></>),
  calculator: (<><rect x="11" y="5" width="26" height="38" rx="4" fill={C.dark} /><rect x="15" y="9" width="18" height="9" rx="1.500" fill={C.teal} />{[23, 30, 37].map((y) => [17, 24, 31].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.300" fill={x === 31 && y === 37 ? C.red : C.cream} />))}</>),
  coin: (<><ellipse cx="24" cy="34" rx="15" ry="6" fill="#d9a441" /><rect x="9" y="26" width="30" height="8" fill="#d9a441" /><ellipse cx="24" cy="26" rx="15" ry="6" fill={C.yellow} /><circle cx="24" cy="15" r="11" fill={C.yellow} stroke="#d9a441" strokeWidth="2.500" /><path d="M24 9 v12 M27 12 h-4.500 a2 2 0 0 0 0 4 h3 a2 2 0 0 1 0 4 H21" fill="none" stroke="#a87a1c" strokeWidth="2" strokeLinecap="round" /></>),
  clipboard: (<><rect x="9" y="8" width="30" height="35" rx="3" fill={C.brown} /><rect x="13" y="13" width="22" height="26" fill={C.cream} /><rect x="18" y="5" width="12" height="8" rx="2" fill="#8b93a3" /><path d="M17 21 l3 3 5 -6" fill="none" stroke={C.red} strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" /><path d="M17 31 h14 M28 22 h4" stroke={C.grey} strokeWidth="2.500" strokeLinecap="round" /></>),
  pen: (<g transform="rotate(45 24 24)"><rect x="19" y="2" width="10" height="6" rx="2" fill={C.red} /><rect x="19" y="8" width="10" height="3" fill="#8b93a3" /><rect x="19" y="11" width="10" height="22" fill={C.yellow} /><path d="M19 33 h10 l-5 11z" fill="#f3d9b0" /><path d="M22 39.500 h4 l-2 4.500z" fill={C.dark} /></g>),
  book: (<><rect x="8" y="7" width="32" height="34" rx="3" fill={C.blue} /><rect x="8" y="7" width="7" height="34" fill="#335a8a" /><rect x="12" y="36" width="28" height="5" fill={C.cream} /><rect x="20" y="14" width="14" height="8" rx="1.500" fill={C.cream} /><path d="M32 7 v14 l-3.500 -3 -3.500 3 V7z" fill={C.red} /></>),
  megaphone: (<><path d="M8 19 h8 l18 -10 v30 l-18 -10 h-8z" fill={C.red} /><rect x="5" y="19" width="6" height="10" rx="2" fill={C.dark} /><ellipse cx="34" cy="24" rx="4" ry="15" fill={C.cream} /><path d="M14 29 l3 11 h6 l-3 -11z" fill={C.dark} /><path d="M41 18 l4 -3 M42 24 h5 M41 30 l4 3" stroke={C.yellow} strokeWidth="2.500" strokeLinecap="round" /></>),
  handshake: (<><rect x="1" y="16" width="12" height="16" rx="2" fill={C.blue} /><rect x="35" y="16" width="12" height="16" rx="2" fill={C.red} /><path d="M13 18 h10 l8 6 a3 3 0 0 1 -4 5 l-5 -3 h-9z" fill={C.skin} /><path d="M35 18 h-9 l-7 6 a3 3 0 0 0 4 4 l5 -3 l8 7 a3 3 0 0 0 4 -4 v-10z" fill="#d49d6a" /></>),
  people: (<><circle cx="11" cy="19" r="6" fill={C.teal} /><path d="M1 40 a10 10 0 0 1 20 0z" fill={C.teal} /><circle cx="37" cy="19" r="6" fill={C.red} /><path d="M27 40 a10 10 0 0 1 20 0z" fill={C.red} /><circle cx="24" cy="15" r="7.500" fill={C.blue} /><path d="M11 42 a13 13 0 0 1 26 0z" fill={C.blue} /></>),
  speech: (<><path d="M4 8 h26 a4 4 0 0 1 4 4 v12 a4 4 0 0 1 -4 4 H16 l-7 6 v-6 H8 a4 4 0 0 1 -4 -4z" fill={C.teal} /><path d="M20 22 h22 a3 3 0 0 1 3 3 v10 a3 3 0 0 1 -3 3 h-2 v5 l-6 -5 H20 a3 3 0 0 1 -3 -3 V25 a3 3 0 0 1 3 -3z" fill={C.yellow} /><path d="M10 15 h18 M10 21 h11" stroke={C.cream} strokeWidth="2.500" strokeLinecap="round" /></>),
  globe: (<><circle cx="24" cy="24" r="18" fill={C.blue} /><path d="M12 14 c6 -2 10 2 8 7 c-2 4 -8 3 -9 8 c-3 -4 -3 -10 1 -15z M27 27 c5 -2 10 1 11 5 c-2 5 -7 8 -12 8 c-2 -4 -3 -10 1 -13z M28 7 c5 1 9 4 11 8 c-4 2 -9 0 -11 -8z" fill={C.green} /><circle cx="24" cy="24" r="18" fill="none" stroke="#335a8a" strokeWidth="2" /></>),
  magnifier: (<><path d="M30 30 L42 42" stroke={C.brown} strokeWidth="7" strokeLinecap="round" /><circle cx="20" cy="20" r="14" fill="#cfe6f5" stroke={C.dark} strokeWidth="4" /><path d="M12 18 a9 9 0 0 1 7 -7" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" /></>),
  lightbulb: (<><path d="M24 4 a14 14 0 0 0 -8 25 c2 2 2 3 2 6 h12 c0 -3 0 -4 2 -6 A14 14 0 0 0 24 4z" fill={C.yellow} /><rect x="18" y="35" width="12" height="4" fill="#8b93a3" /><rect x="19.500" y="39" width="9" height="4" rx="2" fill={C.dark} /><path d="M20 22 l4 5 4 -5 M24 27 v8" fill="none" stroke="#d9a441" strokeWidth="2" strokeLinecap="round" /></>),
  gear: (<>{[0, 45, 90, 135].map((a) => <rect key={a} x="19" y="3" width="10" height="42" rx="2" fill="#8b93a3" transform={`rotate(${a} 24 24)`} />)}<circle cx="24" cy="24" r="14" fill="#8b93a3" /><circle cx="24" cy="24" r="6.500" fill={C.cream} /></>),
  wrench: (<g transform="rotate(45 24 24)"><rect x="20" y="16" width="8" height="28" rx="3" fill="#8b93a3" /><path d="M14 10 a10 10 0 1 0 20 0 a10 10 0 0 0 -5 -8.500 V10 h-10 V1.500 A10 10 0 0 0 14 10z" fill="#aeb5bf" /></g>),
  flask: (<><path d="M19 5 h10 v12 l11 20 a4 4 0 0 1 -3.500 6 h-25 A4 4 0 0 1 8 37 l11 -20z" fill="#eaf4f6" stroke="#b9c6cc" strokeWidth="2" /><path d="M14 30 h20 l5 8 a3 3 0 0 1 -2.500 4 h-25 a3 3 0 0 1 -2.500 -4z" fill={C.teal} /><circle cx="21" cy="35" r="2" fill={C.cream} /><circle cx="28" cy="32" r="1.500" fill={C.cream} /><rect x="17" y="3" width="14" height="4" rx="2" fill="#b9c6cc" /></>),
  heart: (<><path d="M24 42 S5 30 5 17 A9.500 9.500 0 0 1 24 13 A9.500 9.500 0 0 1 43 17 C43 30 24 42 24 42z" fill={C.red} /><path d="M9 24 h9 l3 -6 4 11 3 -5 h11" fill="none" stroke={C.cream} strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" /></>),
  shield: (<><path d="M24 4 l16 5 v13 c0 10 -7 17 -16 21 c-9 -4 -16 -11 -16 -21 V9z" fill={C.blue} /><path d="M24 4 l16 5 v13 c0 10 -7 17 -16 21z" fill="#335a8a" /><path d="M16 23 l6 6 10 -11" fill="none" stroke={C.cream} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></>),
  scales: (<><rect x="22" y="8" width="4" height="30" fill={C.brown} /><rect x="13" y="38" width="22" height="5" rx="2" fill={C.brown} /><rect x="6" y="9" width="36" height="4" rx="2" fill={C.dark} /><path d="M9 13 l-6 13 h12z M39 13 l-6 13 h12z" fill="none" stroke={C.dark} strokeWidth="1.500" /><path d="M2 26 h14 a7 7 0 0 1 -14 0z M32 26 h14 a7 7 0 0 1 -14 0z" fill={C.yellow} /><circle cx="24" cy="8" r="3.500" fill={C.yellow} /></>),
  truck: (<><rect x="2" y="12" width="27" height="22" rx="2" fill={C.red} /><path d="M29 18 h9 l8 8 v8 H29z" fill={C.blue} /><path d="M33 21 h4.500 l4.500 5 H33z" fill="#cfe6f5" /><rect x="2" y="32" width="44" height="3" fill={C.dark} /><circle cx="12" cy="36" r="5.500" fill={C.dark} /><circle cx="36" cy="36" r="5.500" fill={C.dark} /><circle cx="12" cy="36" r="2" fill={C.grey} /><circle cx="36" cy="36" r="2" fill={C.grey} /></>),
  cart: (<><path d="M3 8 h7 l5 22 h24" fill="none" stroke={C.dark} strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" /><path d="M12 14 h32 l-4 14 H15z" fill={C.yellow} /><path d="M20 14 l1 14 M28 14 v14 M36 14 l-1 14" stroke="#d9a441" strokeWidth="2" /><circle cx="18" cy="38" r="4" fill={C.dark} /><circle cx="36" cy="38" r="4" fill={C.dark} /></>),
  camera: (<><path d="M16 12 l3 -5 h10 l3 5z" fill="#8b93a3" /><rect x="4" y="12" width="40" height="28" rx="5" fill={C.dark} /><circle cx="24" cy="26" r="10" fill={C.grey} /><circle cx="24" cy="26" r="6.500" fill={C.blue} /><circle cx="21.500" cy="23.500" r="2" fill="#cfe6f5" /><rect x="34" y="16" width="6" height="4" rx="1" fill={C.yellow} /></>),
  palette: (<><path d="M24 5 C11 5 3 14 3 25 c0 10 9 17 19 17 c4 0 5 -3 3.500 -6 c-1.500 -4 1 -6 4.500 -6 h6 c6 0 9 -4 9 -9 C45 12 36 5 24 5z" fill={C.brown} /><circle cx="13" cy="22" r="3.500" fill={C.red} /><circle cx="19" cy="13" r="3.500" fill={C.yellow} /><circle cx="30" cy="12" r="3.500" fill={C.teal} /><circle cx="37" cy="19" r="3.500" fill={C.blue} /><circle cx="13" cy="32" r="3.500" fill={C.cream} /></>),
  leaf: (<><path d="M8 42 C4 22 16 6 44 6 C44 32 30 44 8 42z" fill={C.green} /><path d="M8 42 C12 22 24 12 44 6 C44 32 30 44 8 42z" fill="#48904a" /><path d="M6 44 C14 30 24 20 36 14" fill="none" stroke={C.cream} strokeWidth="2.500" strokeLinecap="round" /></>),
  phone: (<><rect x="12" y="3" width="24" height="42" rx="5" fill={C.dark} /><rect x="15" y="8" width="18" height="29" rx="1.500" fill={C.teal} /><circle cx="24" cy="41" r="1.800" fill={C.grey} /><path d="M18 14 h12 M18 20 h8" stroke={C.cream} strokeWidth="2.500" strokeLinecap="round" /><circle cx="27" cy="29" r="4" fill={C.yellow} /></>),
};

export function ItemArt({ item, size = 22 }: { item: Avatar["items"][number]; size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      {ITEM_ART[item]}
    </svg>
  );
}

// Where the skill pictures float beside the figure: left and right in turn, top down.
const SPOTS = [
  [42, 70], [318, 96], [36, 164], [324, 218], [42, 258], [318, 340], [36, 352],
];

// The person as a flat illustration: looks from their photo, work clothes and a
// tool of the trade from their top occupation, and a picture for each top skill.
export function Caricature({ avatar, title }: { avatar: Avatar; title: string }) {
  const [skin, shade] = SKIN[avatar.skin];
  const hair = HAIR[avatar.hairColor];
  const shapes = HAIR_SHAPES[avatar.hair];
  const look = LOOKS[avatar.outfit];
  const clip = useId();
  // A hat sits where the hair on top would be; keep only what shows below it.
  const hat = ["hardhat", "chefhat", "cap", "beret", "gradcap"].includes(avatar.accessory);
  const fitted = avatar.cut === "fitted";
  // The fitted cut narrows at the waist and widens again at the hip.
  const torso = fitted ? "M86 104 Q120 94 154 104 C150 130 143 146 143 160 C143 176 152 190 154 210 H86 C88 190 97 176 97 160 C97 146 90 130 86 104Z" : "M84 104 Q120 94 156 104 L152 210 H88Z";
  const detail = (fitted && look.fittedDetail ? look.fittedDetail : look.detail)?.(skin);
  const HEAD = "translate(60 -6) scale(0.5)";
  const arm = (
    <>
      <path d="M84 104 C70 106 66 118 63 162 L82 166 L90 122Z" fill={look.top} />
      <path d="M63 162 L82 166 L78 224 L60 222Z" fill={look.sleeves === "long" ? look.top : skin} />
      {look.sleeves === "long" && <path d="M60 214 L78 216 L78 224 L60 222Z" fill={look.topShade} />}
      <rect x="59" y="221" width="20" height="22" rx="9" fill={skin} />
    </>
  );
  return (
    <figure className="caricature">
      <svg viewBox="0 -8 360 428" role="img" aria-label={title}>
        <ellipse cx="180" cy="398" rx="92" ry="11" fill="var(--track)" />
        <g transform="translate(60 0)">
          {/* legs and shoes */}
          <path d="M88 204 H121 L117 374 H83Z" fill={look.legs} />
          <path d="M119 204 H152 L157 374 H123Z" fill={look.legs} />
          <path d="M119 204 H132 L130 374 H123Z" fill={look.legsShade} />
          <path d="M72 392 v-8 a12 12 0 0 1 12 -12 h33 v20z M123 372 h33 a12 12 0 0 1 12 12 v8 h-45z" fill={look.shoes} />
          <path d="M72 390 h45 v5 h-45z M123 390 h45 v5 h-45z" fill="#2a2522" opacity="0.55" />
          {/* arms behind the body, then the body */}
          <g transform={HEAD} fill={hair}>{shapes.back}</g>
          {arm}
          <g transform="translate(240 0) scale(-1 1)">{arm}</g>
          <path d={torso} fill={look.top} />
          {fitted ? (
            <>
              <clipPath id={clip}>
                <path d={torso} />
                <path d="M60 208 H180 V400 H60Z" />
              </clipPath>
              <path d="M138 100 H160 V210 H140Z" fill={look.topShade} opacity="0.55" clipPath={`url(#${clip})`} />
            </>
          ) : (
            <path d="M138 100 Q150 101 156 104 L152 210 H140Z" fill={look.topShade} opacity="0.55" />
          )}
          {/* the neck, with a shadow under the chin */}
          <path d="M112 70 H128 V100 Q120 108 112 100Z" fill={skin} />
          <path d="M112 76 Q120 86 128 76 V70 H112Z" fill={shade} />
          <g clipPath={fitted ? `url(#${clip})` : undefined}>{detail}</g>
          {avatar.accessory === "stethoscope" && (
            <>
              <path d="M108 100 C104 132 112 146 120 146 C128 146 136 132 132 100" fill="none" stroke="#3b4350" strokeWidth="3.500" strokeLinecap="round" />
              <path d="M120 146 V160" stroke="#3b4350" strokeWidth="3.500" />
              <circle cx="120" cy="165" r="6" fill="#c9ced6" stroke="#3b4350" strokeWidth="2.500" />
            </>
          )}
          {look.prop && <g transform="translate(171 236)">{look.prop}</g>}
          {look.prop && <rect x="161" y="221" width="20" height="22" rx="9" fill={skin} />}
          {/* the head, drawn large and set at half size */}
          <g transform={HEAD}>
            <circle cx="70" cy="114" r="9" fill={skin} />
            <circle cx="170" cy="114" r="9" fill={skin} />
            <ellipse cx="120" cy="108" rx="50" ry="56" fill={skin} />
            {avatar.beard === "stubble" && (
              <path d="M74 124 C78 168 162 168 166 124 C156 150 144 158 120 158 C96 158 84 150 74 124Z" fill={INK} opacity="0.16" />
            )}
            {avatar.beard === "full" && (
              <path d="M71 116 C72 176 168 176 169 116 C162 138 150 142 120 142 C90 142 78 138 71 116Z" fill={hair} />
            )}
            <ellipse cx="101" cy="111" rx="4.600" ry="5.600" fill={INK} />
            <ellipse cx="139" cy="111" rx="4.600" ry="5.600" fill={INK} />
            <path d="M90 97 q10 -6 20 -1 M130 96 q10 -5 20 1" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
            <path d="M118 112 l-4 14 h8" fill="none" stroke={shade} strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M108 138 Q120 146 132 138" fill="none" stroke={INK} strokeWidth="3.500" strokeLinecap="round" />
            {avatar.beard === "mustache" && <path d="M102 133 C108 124 116 126 120 130 C124 126 132 124 138 133 C130 132 124 134 120 133 C116 134 110 132 102 133Z" fill={hair} />}
            {!hat && <g fill={hair}>{shapes.front}</g>}
            <g fill={hair}>{shapes.over}</g>
            {hat && avatar.hair !== "bald" && <path d="M70 104 C70 92 74 86 80 82 L78 100Z M170 104 C170 92 166 86 160 82 L162 100Z" fill={hair} />}
            {avatar.glasses && (
              <g fill="rgb(255 255 255 / 0.25)" stroke={INK} strokeWidth="3.500">
                <rect x="86" y="99" width="30" height="24" rx="10" />
                <rect x="124" y="99" width="30" height="24" rx="10" />
                <path d="M116 109 h8 M86 107 l-14 -3 M154 107 l14 -3" fill="none" />
              </g>
            )}
            {avatar.accessory !== "stethoscope" && accessory(avatar.accessory)}
          </g>
        </g>
        {avatar.items.slice(0, SPOTS.length).map((item, i) => (
          <g key={`${item}-${i}`} transform={`translate(${SPOTS[i][0]} ${SPOTS[i][1]})`}>
            <title>{avatar.skills[i]}</title>
            <circle r="34" fill="var(--track)" />
            <g transform="translate(-23 -23) scale(0.960)">{ITEM_ART[item]}</g>
          </g>
        ))}
      </svg>
    </figure>
  );
}

// What the pictures stand for: the skills by name, and every occupation with
// 5% or more of the career. Sits beside the figure.
export function CaricatureKey({ avatar, traitsLabel }: { avatar: Avatar; traitsLabel: string }) {
  return (
    <div className="caricature-key">
      {avatar.skills.length > 0 && (
        <ul className="skill-chips">
          {avatar.skills.map((skill, i) => (
            <li key={skill}>
              {avatar.items[i] && <ItemArt item={avatar.items[i]} />}
              {skill}
            </li>
          ))}
        </ul>
      )}
      {avatar.traits && avatar.traits.length > 0 && (
        <div className="traits">
          <strong>{traitsLabel}</strong>
          <ul>
            {avatar.traits.map((trait) => (
              <li key={trait.name}>
                <ItemArt item={trait.item} size={26} />
                <span>{trait.name}</span>
                <b>{Math.round(trait.share * 100)}%</b>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
