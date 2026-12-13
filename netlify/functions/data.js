// The owner's own data (Your data screen). Files are parsed in the browser (shared/invoice-import.js,
// shared/sales-import.js); this stores the parsed result so every screen and the chat use it.
//   GET    /.netlify/functions/data                 -> { invoices: {...}|null, sales: {...}|null }  (null = sample)
//   POST   /.netlify/functions/data?kind=invoices   { list: Invoice[], file_name, warnings?, rejected? }
//   POST   /.netlify/functions/data?kind=sales      { daily, skus, file_name, first_day, last_day, rows }
//   DELETE /.netlify/functions/data[?kind=...]      -> back to the sample
import { json } from "../../shared/http.js";
import { ownerDataStatus, saveOwnerData, clearOwnerData } from "../../shared/owner-data.js";

export default async (req) => {
  const kind = new URL(req.url).searchParams.get("kind") || undefined;
  try {
    if (req.method === "POST") {
      const body = await req.json().catch(() => null);
      if (!body) return json({ error: "send the parsed file as JSON" }, 400);
      const r = await saveOwnerData(kind, body);
      return json({ ok: true, ...r, status: await ownerDataStatus() });
    }
    if (req.method === "DELETE") {
      await clearOwnerData(kind);
      return json({ ok: true, status: await ownerDataStatus() });
    }
    if (req.method === "OPTIONS") return json({});
    return json(await ownerDataStatus());
  } catch (e) {
    return json({ error: e.message }, 400);
  }
};
