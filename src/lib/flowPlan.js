// The guided flow's math, on top of the planner model (shared/brain/planner.js):
//  1. Buy:    turn the owner's answers to a few preference questions into a starting plan (cases per wine)
//  2. Sell:   what that plan sells in the next 4 weeks (evaluatePlan), next to what String saw nearby
//  3. Afford: can every bill be paid on time under the 30-day rule, and if not, how much cash old stock must raise
import { evaluatePlan, scorePlan, clonePlan } from "../../shared/brain/planner.js";

export const QUESTIONS = [
  {
    id: "goal", q: "What's this order for?",
    options: [
      { v: "holiday", label: "The holiday rush", hint: "Lean into fast sellers and bubbles" },
      { v: "stocked", label: "Keep the shelf stocked", hint: "Just cover what sells" },
      { v: "new", label: "Try something new", hint: "Add what's trending nearby" },
    ],
  },
  {
    id: "risk", q: "How much risk are you up for?",
    options: [
      { v: "safe", label: "Play it safe", hint: "Skip slow movers, buy a little less" },
      { v: "balanced", label: "Balanced", hint: "What the numbers say" },
      { v: "bold", label: "Go bold", hint: "Buy deeper on winners" },
    ],
  },
  { id: "grow", q: "Which shelves do you want to grow?", multi: true, options: [] }, // filled from the wines in the plan
  {
    id: "spend", q: "How much are you comfortable spending?",
    options: [], // filled from the model's order cost
  },
];

const CAT_LABEL = { wine_red: "Red", wine_white: "White", rose: "Rosé", sparkling: "Sparkling", spirits: "Spirits", aperitif: "Aperitif", beer: "Beer", other: "Other" };
export const catLabel = (c) => CAT_LABEL[c] || "Other";

export function questionsFor(ctx) {
  const cats = [...new Set(ctx.items.map((i) => i.category))];
  const rec = evaluatePlan(ctx, ctx.recommended).order_cost;
  const k = (n) => `$${(Math.round(n / 500) * 500 / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return QUESTIONS.map((q) => {
    if (q.id === "grow") return { ...q, options: cats.map((c) => ({ v: c, label: catLabel(c) })) };
    if (q.id === "spend") return { ...q, options: [
      { v: 0.6, label: `Keep it tight (~${k(rec * 0.6)})`, hint: "Hold cash back" },
      { v: 1, label: `What the model suggests (~${k(rec)})`, hint: "Our recommendation" },
      { v: 1.6, label: `Go bigger (~${k(rec * 1.6)})`, hint: "Stock up for the season" },
      { v: 4.5, label: `All in (~${k(rec * 4.5)})`, hint: "Load the cellar for New Year" },
    ] };
    return q;
  });
}

export const DEFAULT_ANSWERS = { goal: "stocked", risk: "balanced", grow: [], spend: 1 };

/** Answers -> {[sku]: {cases, include}}. Starts from the model's plan, bends it toward what the owner said. */
export function planFromAnswers(ctx, a) {
  const plan = {};
  for (const it of ctx.items) {
    const base = ctx.recommended[it.sku]?.cases ?? it.model_cases ?? 0;
    let m = 1;
    if (a.goal === "holiday") m *= it.speed === "Fast" ? 1.25 : it.category === "sparkling" ? 1.3 : 1;
    if (a.goal === "new" && it.trending) m *= 1.4;
    if (a.risk === "safe") m *= it.speed === "Slow" ? 0 : 0.8;
    if (a.risk === "bold") m *= it.speed === "Slow" ? 1 : 1.3;
    if (a.grow?.includes(it.category)) m *= 1.3;
    let cases = Math.round(base * m);
    if (!base && a.goal === "new" && it.trending) cases = 1;
    plan[it.sku] = { cases, include: cases > 0 };
  }
  // fit the spend level: scale every wine together (cases stay whole)
  const target = evaluatePlan(ctx, ctx.recommended).order_cost * (a.spend || 1);
  const cost = (p) => ctx.items.reduce((s, it) => s + (p[it.sku].include ? p[it.sku].cases * it.case_size * it.unit_cost : 0), 0);
  const now = cost(plan);
  if (now > 0 && Math.abs(now - target) / target > 0.08) {
    const f = target / now;
    for (const it of ctx.items) {
      const c = Math.max(0, Math.round(plan[it.sku].cases * f));
      plan[it.sku] = { cases: c, include: c > 0 };
    }
  }
  return plan;
}

/** Trim the slowest wines first until the lowest balance stays above the cushion. */
export function affordablePlan(ctx, plan) {
  const p = clonePlan(plan);
  const order = [...ctx.items].sort((a, b) => a.per_week - b.per_week);
  for (let guard = 0; guard < 400; guard++) {
    const r = evaluatePlan(ctx, p);
    if (r.low_point.balance >= ctx.store.cushion_usd) return p;
    const it = order.find((i) => p[i.sku]?.include && p[i.sku].cases > 0);
    if (!it) return p;
    p[it.sku].cases -= 1;
    if (!p[it.sku].cases) p[it.sku].include = false;
  }
  return p;
}

/** The SLA picture: bills that fall due in the next 30 days, cash in, the low point, and what's missing. */
export function slaPicture(ctx, result) {
  const end = result.weeks.length ? result.weeks[Math.min(3, result.weeks.length - 1)].end : ctx.today;
  const open = ctx.invoices.filter((i) => i.status !== "paid" && i.due_on <= end);
  const current = open.reduce((s, i) => s + i.amount, 0);
  const added = result.new_invoices.filter((i) => i.due_on <= end).reduce((s, i) => s + i.amount, 0);
  const addedLater = result.new_invoices.filter((i) => i.due_on > end).reduce((s, i) => s + i.amount, 0);
  const cashIn = result.weeks.slice(0, 4).reduce((s, w) => s + w.in, 0);
  const cushion = ctx.store.cushion_usd;
  const toRaise = Math.max(0, Math.round(cushion - result.low_point.balance));
  return { current, currentCount: open.length, added, addedLater, cashIn, start: ctx.starting_cash, cushion, toRaise, ok: !result.short && toRaise === 0 };
}

export { evaluatePlan, scorePlan, clonePlan };
