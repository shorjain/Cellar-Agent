// POST /.netlify/functions/suggest-order -> { sample, generated_at, lines: OrderLine[], total, by_supplier, capped_by_cash, card: AgentCard }
// STUB (eng1/scaffold): returns /data/suggest_order.json. Real logic lands in eng1/brain.
import data from "../../data/suggest_order.json" with { type: "json" };
import { json } from "../../shared/http.js";
export default async () => json(data);
