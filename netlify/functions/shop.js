// GET /.netlify/functions/shop -> the order shop's picture of every wine (shared/brain/shop.js shopContext).
// The browser scores carts against it live (meter, nextCase, bestOrder). { empty, missing } until both files are in.
import { brain, emptyState } from "../../shared/brain/index.js";
import { json } from "../../shared/http.js";

export default async (req) => {
  const empty = await emptyState();
  if (empty) return json(empty);
  const today = new URL(req.url).searchParams.get("today") || undefined;
  const b = await brain({ today });
  return json(b.shop);
};
