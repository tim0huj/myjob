import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ACCESSORIES, BEARDS, CUTS, HAIR_COLORS, HAIRS, ITEMS, MAX_ITEMS, MAX_TRAITS, OUTFITS, SKINS, type Avatar } from "./avatar";
import { Refused } from "./claude";

export const AvatarShape = z.object({
  skin: z.enum(SKINS),
  hair: z.enum(HAIRS),
  hairColor: z.enum(HAIR_COLORS),
  glasses: z.boolean(),
  beard: z.enum(BEARDS),
  cut: z.enum(CUTS).optional(),
  outfit: z.enum(OUTFITS),
  accessory: z.enum(ACCESSORIES),
  items: z.array(z.enum(ITEMS)).max(MAX_ITEMS),
  skills: z.array(z.string().max(200)).max(MAX_ITEMS),
  traits: z
    .array(z.object({ name: z.string().max(200), share: z.number().min(0).max(1), item: z.enum(ITEMS) }))
    .max(MAX_TRAITS)
    .optional(),
});

const Answer = z.object({
  // False when the photo shows no person's face clearly enough to draw from.
  face: z.boolean(),
  skin: z.enum(SKINS),
  hair: z.enum(HAIRS),
  hairColor: z.enum(HAIR_COLORS),
  glasses: z.boolean(),
  beard: z.enum(BEARDS),
  cut: z.enum(CUTS),
  outfit: z.enum(OUTFITS),
  accessory: z.enum(ACCESSORIES),
  items: z.array(z.enum(ITEMS)),
  emblems: z.array(z.enum(ITEMS)),
});

export class NoFace extends Error {}

const SYSTEM = `You choose the parts of a friendly cartoon avatar for a career report. The avatar is drawn by code from a fixed set of parts; you only pick the parts.

Clothes and pictures come from the person's work:
- outfit: what someone in the top occupation typically wears at work. suit = management, finance, law, sales; shirt = office and analysis work; hoodie = software and IT; labcoat = science, medicine, pharmacy; scrubs = nursing and care; apron = cooking, crafts, shops, hospitality; hivis = construction, logistics, field engineering; overalls = mechanics, repair, farming, manufacturing; uniform = security, transport, public safety; cardigan = teaching, counselling, social work; turtleneck = design, media, arts; sportswear = sports and fitness.
- accessory: one that clearly belongs to the occupation (hardhat, headset, chefhat, stethoscope, cap, beret, gradcap), otherwise none.
- items: exactly one picture for each skill listed, in the same order, the closest in meaning. Avoid repeating a picture.
- emblems: exactly one picture for each occupation listed, in the same order: the object that best stands for that occupation.

Looks come from the photo, when there is one. Read only what is plainly visible, as a cartoonist would: skin tone (s1 lightest to s6 darkest), the closest hair shape and hair colour, whether glasses are worn, facial hair. Also choose the cut of the clothes so the drawing looks like the person in the photo: fitted is the womenswear shape (waisted, blouse instead of a tie), straight is the menswear shape. Go by how the person presents in the photo, and choose beard none with fitted unless facial hair is plainly there. Do not try to work out who the person is, and do not judge age, ethnicity, health or attractiveness. Set face to false if the photo does not clearly show one person's face (for example a landscape, a document, a group, or a face that is hidden); then the looks do not matter.

Without a photo, set face to true and choose neutral looks: skin s3, hair short, black, no glasses, no beard, cut straight.`;

type Input = {
  photo?: { data: string; media_type: "image/jpeg" | "image/png" | "image/webp" };
  occupation: string;
  group?: string;
  skills: string[];
  occupations?: { name: string; share: number }[]; // those with a share worth showing, largest first
};

// Asks Claude which parts make up the avatar. The photo is passed on for this
// one question and is not kept anywhere by this site.
export async function chooseAvatar(input: Input): Promise<Avatar> {
  const skills = input.skills.slice(0, MAX_ITEMS);
  const occupations = (input.occupations ?? []).slice(0, MAX_TRAITS);
  const client = new Anthropic();
  const brief = [
    `Top occupation: ${input.occupation}${input.group ? ` (${input.group})` : ""}`,
    `Top skills, in order: ${skills.length > 0 ? skills.map((skill, i) => `${i + 1}. ${skill}`).join("; ") : "none"}`,
    `Occupations, in order: ${occupations.length > 0 ? occupations.map((o, i) => `${i + 1}. ${o.name}`).join("; ") : "none"}`,
    input.photo ? "The photo is attached." : "There is no photo.",
  ].join("\n");
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    thinking: { type: "adaptive" },
    output_config: { effort: "low", format: betaZodOutputFormat(Answer) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          ...(input.photo ? [{ type: "image" as const, source: { type: "base64" as const, ...input.photo } }] : []),
          { type: "text" as const, text: brief },
        ],
      },
    ],
  });
  if (response.stop_reason === "refusal") throw new Refused("Claude declined to draw from this photo.");
  const answer = response.parsed_output;
  if (answer == null) throw new Error(`No usable answer (stop_reason=${response.stop_reason}).`);
  if (!answer.face) throw new NoFace("No face in the photo.");
  const { skin, hair, hairColor, glasses, beard, cut, outfit, accessory, items, emblems } = answer;
  return {
    skin, hair, hairColor, glasses, beard, cut, outfit, accessory,
    items: skills.map((_, i) => items[i] ?? "lightbulb"),
    skills,
    traits: occupations.map((occupation, i) => ({ ...occupation, item: emblems[i] ?? "clipboard" })),
  };
}
