// GET /.netlify/functions/cash -> { sample, generated_at, starting_balance, days:[{date,inflow,outflow,balance,invoices_due,fixed}], low_point, invoices: Invoice[], cards: AgentCard[] }
// STUB (eng1/scaffold): returns /data/cash.json. Real projection lands in eng1/brain.
import data from "../../data/cash.json" with { type: "json" };
import { json } from "../../shared/http.js";
export default async () => json(data);
