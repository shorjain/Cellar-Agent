// Owner decisions on agent cards, plus invoices created by approvals.
// Kept in this browser (localStorage) so the demo survives a reload; "Reset demo" clears it.
// Shape: { cards: {[id]: {status, payload?, amount?, edited?, invoiceIds?}}, invoices: Invoice[], invoiceStatus: {[id]: status} }
import { useCallback, useEffect, useState } from "react";
import { invoicesFromOrder } from "./orders.js";

const KEY = "cellar.feed.v1";
const EMPTY = { cards: {}, invoices: [], invoiceStatus: {} };

/** Read-only snapshot for other screens (cash, pay) */
export const loadFeedState = () => load();

function load() {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return EMPTY;
  }
}

export function useFeed(baseCards) {
  const [state, setState] = useState(load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* private mode: state just won't persist */
    }
  }, [state]);

  const cards = (baseCards || []).map((c) => ({ ...c, ...(state.cards[c.id] || {}) }));
  const patchCard = (s, id, patch) => ({ ...s, cards: { ...s.cards, [id]: { ...s.cards[id], ...patch } } });

  /** Approve a card. Returns the invoices it created (orders only). */
  const approve = useCallback((card) => {
    const created = card.type === "order" ? invoicesFromOrder(card.id, card.payload.lines) : [];
    setState((s) => {
      if (card.type === "order") {
        const keep = s.invoices.filter((i) => i.source_card !== card.id);
        return patchCard({ ...s, invoices: [...keep, ...created] }, card.id, { status: "approved", invoiceIds: created.map((i) => i.id) });
      }
      const invs = card.type === "payment" ? card.payload?.invoices || (card.payload?.invoice ? [card.payload.invoice] : []) : [];
      if (invs.length) {
        const invoiceStatus = { ...s.invoiceStatus };
        for (const inv of invs) invoiceStatus[inv.id] = "approved";
        return patchCard({ ...s, invoiceStatus }, card.id, { status: "approved" });
      }
      return patchCard(s, card.id, { status: "approved" });
    });
    return created;
  }, []);

  const skip = useCallback((card) => setState((s) => patchCard(s, card.id, { status: "skipped" })), []);

  /** Save edits; the card stays pending so the owner still approves it. */
  const edit = useCallback(
    (card, { payload, amount, title = card.title }) =>
      setState((s) => patchCard(s, card.id, { payload, amount, title, edited: true, status: "pending" })),
    [],
  );

  const undo = useCallback(
    (card) =>
      setState((s) => {
        const invoiceStatus = { ...s.invoiceStatus };
        if (card.type === "payment") for (const inv of card.payload?.invoices || (card.payload?.invoice ? [card.payload.invoice] : [])) delete invoiceStatus[inv.id];
        return patchCard(
          { ...s, invoices: s.invoices.filter((i) => i.source_card !== card.id), invoiceStatus },
          card.id,
          { status: "pending", invoiceIds: undefined },
        );
      }),
    [],
  );

  const reset = useCallback(() => setState(EMPTY), []);

  return { cards, invoices: state.invoices, invoiceStatus: state.invoiceStatus, approve, skip, edit, undo, reset };
}
