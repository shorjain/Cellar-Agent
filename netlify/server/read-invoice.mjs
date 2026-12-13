// Onboarding step 3: read supplier invoices from a PDF or photo with Claude, so the owner can check them and
// add them to their bills. Credentials come from Netlify AI Gateway (as for the chat).
import Anthropic from "@anthropic-ai/sdk";
import { dueOn } from "../../shared/schema.js";
import { hasModel } from "./chat.mjs";

const MODEL = "claude-sonnet-5-5";
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = /^(application\/pdf|image\/(jpeg|png|webp|gif))$/;

const RECORD = {
  name: "record_invoices",
  description: "Record every supplier invoice in the document (one entry per invoice). Use an empty list if it is not an invoice.",
  input_schema: {
    type: "object",
    properties: {
      invoices: {
        type: "array",
        items: {
          type: "object",
          properties: {
            supplier: { type: "string", description: "Distributor / supplier name as printed." },
            invoice_number: { type: "string", description: "Invoice or bill number." },
            amount: { type: "number", description: "Total amount due in USD." },
            delivered_on: { type: "string", description: "Delivery date, or the invoice date if there is no delivery date, as YYYY-MM-DD." },
          },
          required: ["supplier", "amount"],
          additionalProperties: false,
        },
      },
    },
    required: ["invoices"],
    additionalProperties: false,
  },
};

/** @returns {Promise<Array<import("../../shared/schema.js").Invoice & {source_file?:string}>>} */
export async function readInvoiceDoc({ media_type, data, name }) {
  if (!TYPES.test(media_type || "") || typeof data !== "string" || !data) throw new Error("Send a PDF or a photo");
  if (data.length > 8_000_000) throw new Error("That file is too big (max about 6 MB)");
  if (!hasModel()) throw new Error("Reading documents needs the AI model, which isn't connected here");
  const doc = media_type === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type, data } }
    : { type: "image", source: { type: "base64", media_type, data } };
  const msg = await new Anthropic().messages.create({
    model: MODEL,
    max_tokens: 4000,
    tools: [RECORD],
    messages: [{
      role: "user",
      content: [doc, { type: "text", text: "This is a supplier invoice for a wine shop (it may hold several). Call record_invoices with every invoice in it: the supplier name as printed, the invoice number, the total amount due in USD, and the delivery date (or invoice date) as YYYY-MM-DD. Only include values you can read." }],
    }],
  });
  if (msg.stop_reason === "refusal") throw new Error("The document couldn't be read");
  const use = msg.content.find((b) => b.type === "tool_use" && b.name === RECORD.name);
  const list = Array.isArray(use?.input?.invoices) ? use.input.invoices : [];
  const stamp = Date.now().toString(36).toUpperCase();
  return list
    .filter((i) => i && String(i.supplier || "").trim() && Number(i.amount) > 0)
    .map((i, k) => {
      const delivered_on = DAY.test(i.delivered_on || "") ? i.delivered_on : null;
      return {
        id: String(i.invoice_number || "").trim().slice(0, 40) || `DOC-${stamp}-${k + 1}`,
        supplier: String(i.supplier).trim().slice(0, 80),
        amount: Math.round(Number(i.amount) * 100) / 100,
        delivered_on,
        due_on: delivered_on ? dueOn(delivered_on) : null,
        status: "scheduled",
        source_file: String(name || "").slice(0, 80),
      };
    });
}
