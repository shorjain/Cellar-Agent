// "Ask your agent": Claude + the store's tools (shared/agent-tools.js), streamed to the phone.
// On Netlify, AI Gateway injects ANTHROPIC_API_KEY + ANTHROPIC_BASE_URL, so no key is configured here.
// Without credentials (or if the model call fails) it answers common questions straight from the tools.
import Anthropic from "@anthropic-ai/sdk";
import { TOOLS, runTool, SYSTEM_PROMPT } from "../../shared/agent-tools.js";
import { ownerReady } from "../../shared/brain/index.js";
import { cannedAnswer } from "./chat-fallback.mjs";
import { SHOW_TOOL, SALES_TOOL, showInApp, salesHistory } from "./chat-ui.mjs";

const MODEL = "claude-sonnet-5-5";
const MAX_TURNS = 8; // tool round-trips per question
// Shown on a phone, read by a busy shop owner: keep it short. Kept separate from ENG1's SYSTEM_PROMPT.
const PHONE = `Your reply is read on a phone in the shop. Keep it under about 80 words: the answer first in one sentence, then at most 3 short bullets with the key numbers. Skip background the owner already knows (they know the 30-day rule). Offer one follow-up only if it is clearly useful.
When the owner asks what to order (for any period), call show_in_app with view "order" so the real order card appears (coverage_days 28 for "next month"); then write ONE plain sentence under 30 words (no bullets, no item names): the main reason for the order. The app shows the card first and lists the data sources under your text, so don't describe the card, don't say where it is, and don't list sources. When they ask about bills to pay this week, show view "bills". Add a link with show_in_app when a screen would help. Never repeat the card's line items in text.
When the owner asks to change the order ("drop the Lagavulin", "add 2 cases of Veuve"), look up the SKU with lookup_product, then call show_in_app view "order" again with the same coverage_days and the full list of changes so far; reply with one short line on what changed.
For questions about past sales ("what sold best last December"), use get_sales_history and answer with the top 3 to 5 products and the period's revenue.
When the owner sends a photo of a supplier invoice, read it and call show_in_app view "invoice" with what you can read; say in one line what you found and ask them to check it. If the photo is not an invoice, say so.
When the owner asks what to put on sale, what isn't selling, or how to move stock, call show_in_app view "promo"; then one short sentence on the main reason.`;

// The API rejects duplicate tool names, so keep the first definition of each (shared TOOLS can change under us).
const uniqueTools = (list) => list.filter((t, i) => list.findIndex((x) => x.name === t.name) === i);
const CHAT_TOOLS = uniqueTools([...TOOLS, SALES_TOOL, SHOW_TOOL]);

export const hasModel = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

/** Keep only well-formed text turns from the client: user first, alternating, bounded. */
export function cleanHistory(raw) {
  const turns = (Array.isArray(raw) ? raw : [])
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  while (turns.length && turns[0].role !== "user") turns.shift();
  const out = [];
  for (const t of turns) {
    if (out.length && out.at(-1).role === t.role) out[out.length - 1] = t; // collapse repeats, keep latest
    else out.push(t);
  }
  if (out.at(-1)?.role !== "user") return [];
  // A photo (e.g. a supplier invoice) may ride on the newest question only.
  const img = Array.isArray(raw) ? raw.at(-1)?.image : null;
  if (img && /^image\/(jpeg|png|webp|gif)$/.test(img.media_type) && typeof img.data === "string" && img.data.length < 6_000_000) {
    const last = out.at(-1);
    out[out.length - 1] = {
      role: "user",
      content: [{ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } }, { type: "text", text: last.content }],
    };
  }
  return out;
}

/**
 * Run one question. send(event, data) streams: "tool" {name}, "text" {text}, "done" {mode}, "error" {message}.
 * @param {import("@anthropic-ai/sdk").default.MessageParam[]} history
 */
export async function answer(history, send) {
  const last = history.at(-1).content;
  const question = typeof last === "string" ? last : last.find((b) => b.type === "text")?.text || "";
  const hasPhoto = typeof last !== "string";
  const ready = await ownerReady();
  if (!ready.ready) {
    send("text", { text: `Upload your files first. I need your ${ready.missing.map((k) => (k === "sales" ? "sales export" : "supplier invoices")).join(" and ")} before I can answer. Tap Upload at the bottom.` });
    return send("done", { mode: "empty" });
  }
  if (!hasModel()) {
    if (hasPhoto) {
      send("text", { text: "Reading invoice photos needs the AI model, which isn't connected here. You can add invoices from a file on the Upload tab." });
      send("link", { path: "/onboarding", label: "Add invoices" });
      return send("done", { mode: "offline" });
    }
    await streamCanned(question, send);
    return send("done", { mode: "offline" });
  }
  const client = new Anthropic();
  const messages = [...history];
  let wrote = false;
  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const stream = client.messages.stream({
        model: MODEL,
        max_tokens: 64000,
        cache_control: { type: "ephemeral" }, // system + tools are identical on every request
        system: [{ type: "text", text: SYSTEM_PROMPT }, { type: "text", text: PHONE }],
        tools: CHAT_TOOLS,
        messages,
      });
      for await (const ev of stream) {
        if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") send("tool", { name: ev.content_block.name });
        if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
          wrote = true;
          send("text", { text: ev.delta.text });
        }
      }
      const msg = await stream.finalMessage();
      if (msg.stop_reason === "refusal") {
        send("text", { text: (wrote ? "\n\n" : "") + "I can't help with that one. Ask me about sales, cash, orders or suppliers." });
        break;
      }
      messages.push({ role: "assistant", content: msg.content }); // keep every block (thinking + tool_use) unchanged
      if (msg.stop_reason !== "tool_use") break; // end_turn, or max_tokens: never run a cut-off tool call
      const calls = msg.content.filter((b) => b.type === "tool_use");
      const results = await Promise.all(calls.map(async (b) => {
        if (b.name === SHOW_TOOL.name) {
          try {
            const ui = await showInApp(b.input);
            for (const [event, data] of ui.events) send(event, data);
            return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify(ui.result) };
          } catch (e) {
            return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify({ error: e.message }), is_error: true };
          }
        }
        if (b.name === SALES_TOOL.name) {
          try {
            return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify(await salesHistory(b.input)) };
          } catch (e) {
            return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify({ error: e.message }), is_error: true };
          }
        }
        const r = await runTool(b.name, b.input);
        return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify(r.result), is_error: r.is_error };
      }));
      messages.push({ role: "user", content: results }); // all results in one user message
      if (wrote) send("text", { text: "\n\n" });
    }
    send("done", { mode: "claude" });
  } catch (e) {
    console.error("[chat] model call failed:", e?.status || "", e?.message);
    if (!wrote) {
      await streamCanned(question, send);
      return send("done", { mode: "offline" });
    }
    send("error", { message: "The agent lost its connection mid-answer. Try again." });
  }
}

async function streamCanned(question, send) {
  const { tool, text, ui = [] } = await cannedAnswer(question);
  if (tool) send("tool", { name: tool });
  send("text", { text });
  for (const [event, data] of ui) send(event, data);
}
