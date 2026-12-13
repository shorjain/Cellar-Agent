// Client for POST /api/chat (Netlify Server). Reads the server-sent event stream from fetch.

export const TOOL_LABEL = {
  get_forecast: "Checking the sales forecast",
  get_cash_projection: "Checking cash",
  list_invoices: "Looking at invoices",
  get_suggested_order: "Building the order",
  what_if_order: "Running the numbers",
  lookup_product: "Looking up products",
  get_competitor_prices: "Checking competitors",
  get_trends: "Checking trends",
  show_in_app: "Getting it ready",
  get_sales_history: "Looking at your past sales",
};

/**
 * @param {{role:"user"|"assistant", content:string}[]} messages  conversation ending with the user's question
 * @param {(event:"tool"|"text"|"action"|"done"|"error", data:any) => void} on
 * @param {object} [extra]  more body fields, e.g. {stock} from the Stock up screen (its cart, for the order agent)
 */
export async function ask(messages, on, extra = {}) {
  const r = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages, ...extra }),
  });
  if (!r.ok || !(r.headers.get("content-type") || "").includes("event-stream")) throw new Error(`chat ${r.status}`);
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let cut;
    while ((cut = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      let event = "message", data = "";
      for (const line of chunk.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      if (data) on(event, JSON.parse(data));
    }
  }
}
