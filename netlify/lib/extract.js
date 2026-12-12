// Claude reads an Instagram flyer (image + caption) and returns a structured event.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { SCHOOLS } from "../../shared/campus.js";

const FOOD_KINDS = ["pizza", "dumpling", "bagel", "donut", "taco", "coffee", "cookie", "rice", "sandwich", "boba", "curry", "cake", "other"];

const Flyer = z.object({
  is_free_food_event: z.boolean().describe("True only if the post announces an upcoming in-person event where food is given away for free"),
  title: z.string().describe("Short event name, max 40 chars"),
  food_items: z.array(z.string()).describe("Specific foods mentioned, e.g. 'Joe's pizza'"),
  food_kind: z.enum(FOOD_KINDS),
  dietary_tags: z.array(z.enum(["halal", "kosher", "vegan", "veg", "gf"])),
  date: z.string().nullable().describe("Event date as YYYY-MM-DD, or null if not stated"),
  start_time: z.string().nullable().describe("24h HH:MM, America/New_York"),
  end_time: z.string().nullable().describe("24h HH:MM, America/New_York"),
  location_text: z.string().describe("Building and room exactly as written, e.g. 'Kimmel 914'"),
  access_kind: z.enum(["open", "school", "rsvp", "members"]).describe("open = anyone; school = needs a school ID; rsvp = must register; members = club members only"),
  schools: z.array(z.enum(Object.keys(SCHOOLS))).describe("Schools whose ID is required or accepted, if access_kind is school"),
  access_note: z.string().describe("Entry requirements in a few words, e.g. 'NYU ID at the door, RSVP on Engage'"),
  rsvp_url: z.string().nullable(),
  caption_agrees: z.boolean().describe("True if the image and caption agree on date, time and place (or the caption doesn't contradict the image)"),
  asks_payment: z.boolean().describe("True if the post asks for money, card details, or payment to get the 'free' food"),
});

let client;
const anthropic = () => (client ||= new Anthropic());

async function imageBlock(url) {
  // Instagram CDN URLs are signed and short-lived, so download and inline the bytes.
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const type = (r.headers.get("content-type") || "image/jpeg").split(";")[0];
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(type)) return null;
    const data = Buffer.from(await r.arrayBuffer()).toString("base64");
    return { type: "image", source: { type: "base64", media_type: type, data } };
  } catch {
    return null;
  }
}

const SYSTEM =
  "You read Instagram posts from New York City college clubs and extract free-food events. " +
  "Be literal: only report what the flyer or caption says. Resolve relative dates ('this Friday') against the post date. " +
  "If it's not an upcoming event with free food, set is_free_food_event to false and fill the rest with your best guess.";

const describe = ({ caption, postedAt, handle }) => {
  const posted = postedAt ? new Date(postedAt) : new Date();
  return `Account: @${handle}\nPosted: ${posted.toISOString()} (${posted.toLocaleDateString("en-US", { weekday: "long", timeZone: "America/New_York" })})\nCaption:\n${caption || "(none)"}`;
};

// EXTRACTOR=claude-login uses your Claude Code login (local only). Default: the Claude API.
export const usingLogin = () => process.env.EXTRACTOR === "claude-login";

export async function extractFlyer(post) {
  if (usingLogin()) {
    const { extractWithLogin } = await import("./extract-login.js");
    return extractWithLogin({ Flyer, system: SYSTEM, prompt: describe(post), imageUrl: post.imageUrl });
  }
  const { imageUrl } = post;
  const img = imageUrl ? await imageBlock(imageUrl) : null;
  const msg = await anthropic().beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(Flyer) },
    system: SYSTEM,
    messages: [{
      role: "user",
      content: [
        ...(img ? [img] : []),
        { type: "text", text: describe(post) + (img ? "" : "\n(No image available, use the caption only.)") },
      ],
    }],
  });
  if (msg.stop_reason === "refusal") return null;
  return msg.parsed_output;
}

// "2026-12-12" + "18:30" in New York -> ISO string
export function nyToISO(date, time) {
  if (!date) return null;
  const [h, m] = (time || "12:00").split(":").map(Number);
  const guess = new Date(`${date}T${String(h).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}:00Z`);
  const off = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" })
    .formatToParts(guess).find((p) => p.type === "timeZoneName")?.value || "GMT-5";
  const hours = Number(off.replace("GMT", "") || 0);
  return new Date(guess.getTime() - hours * 3_600_000).toISOString();
}
