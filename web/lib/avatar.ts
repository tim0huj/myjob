// The caricature is a drawing put together from these parts. Only the choice of
// parts is kept with a report; the photo it was read from is never stored.

export const SKINS = ["s1", "s2", "s3", "s4", "s5", "s6"] as const; // light to dark
export const HAIRS = ["short", "side", "buzz", "bald", "bob", "long", "ponytail", "bun", "curly"] as const;
export const HAIR_COLORS = ["black", "brown", "blonde", "red", "gray", "white"] as const;
// How the clothes are cut: straight is the menswear shape, fitted the womenswear shape.
export const CUTS = ["straight", "fitted"] as const;
export const BEARDS = ["none", "stubble", "mustache", "full"] as const;
export const OUTFITS = [
  "suit", // management, finance, law, sales
  "shirt", // office and analysis work
  "hoodie", // software and IT
  "labcoat", // science, medicine, pharmacy
  "scrubs", // nursing and care
  "apron", // cooking, crafts, shops, hospitality
  "hivis", // construction, logistics, field engineering
  "overalls", // mechanics, repair, farming, manufacturing
  "uniform", // security, transport, public safety
  "cardigan", // teaching, counselling, social work
  "turtleneck", // design, media, arts
  "sportswear", // sports and fitness
] as const;
export const ACCESSORIES = ["none", "hardhat", "headset", "chefhat", "stethoscope", "cap", "beret", "gradcap"] as const;
export const ITEMS = [
  "laptop", "code", "database", "chart", "calculator", "coin", "clipboard", "pen", "book", "megaphone",
  "handshake", "people", "speech", "globe", "magnifier", "lightbulb", "gear", "wrench", "flask", "heart",
  "shield", "scales", "truck", "cart", "camera", "palette", "leaf", "phone",
] as const;

export type Avatar = {
  skin: (typeof SKINS)[number];
  hair: (typeof HAIRS)[number];
  hairColor: (typeof HAIR_COLORS)[number];
  glasses: boolean;
  beard: (typeof BEARDS)[number];
  cut?: (typeof CUTS)[number]; // missing in drawings made before the choice existed: straight
  outfit: (typeof OUTFITS)[number];
  accessory: (typeof ACCESSORIES)[number];
  // One picture per top skill, in the order of `skills`.
  items: (typeof ITEMS)[number][];
  skills: string[];
  // Every occupation with 5% or more of the career, largest first, each with a picture that stands for it.
  traits?: { name: string; share: number; item: (typeof ITEMS)[number] }[];
};

export const MAX_TRAITS = 6;
export const TRAIT_SHARE = 0.05; // occupations below this share are not shown on the caricature
export const MAX_ITEMS = 7; // the report's top skills
