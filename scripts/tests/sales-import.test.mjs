import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCSV, autoMapColumns, parseDate, parseMoney, inferCategory, inferChannel, importSalesCSV, summarizeDaily, summarizeSkus } from "../../shared/sales-import.js";

test("parseCSV handles quotes, commas and newlines in quotes, CRLF, BOM, semicolons", () => {
  assert.deepEqual(parseCSV('﻿a,b\r\n"x, y","he said ""hi"""\r\n'), [["a", "b"], ["x, y", 'he said "hi"']]);
  assert.deepEqual(parseCSV('a;b\n1;"2\n3"\n'), [["a", "b"], ["1", "2\n3"]]);
});

test("autoMapColumns maps common POS headers", () => {
  const { map, missing } = autoMapColumns(["Business Date", "Item Number", "Description", "Department", "Qty Sold", "Unit Price", "Net Sales", "Order Type"]);
  assert.deepEqual(missing, []);
  assert.deepEqual(map, { date: 0, sku: 1, name: 2, category: 3, qty: 4, unit_price: 5, total: 6, channel: 7 });
  const sq = autoMapColumns(["Date", "Time", "Category", "Item", "SKU", "Qty", "Gross Sales", "Channel"]);
  assert.equal(sq.map.date, 0);
  assert.equal(sq.map.name, 3);
  assert.equal(sq.map.total, 6);
  assert.ok(!("unit_price" in sq.map));
  assert.deepEqual(autoMapColumns(["foo", "bar"]).missing, ["date", "name", "qty", "unit_price|total"]);
});

test("autoMapColumns overrides win", () => {
  const { map } = autoMapColumns(["When", "What", "How Many", "Cost"], { date: "When", name: "What", qty: "How Many", unit_price: "Cost" });
  assert.deepEqual(map, { date: 0, name: 1, qty: 2, unit_price: 3 });
});

test("parseDate handles ISO, US, 2-digit year, EU dots, text", () => {
  assert.equal(parseDate("2026-12-05"), "2026-12-05");
  assert.equal(parseDate("2026-12-05T14:22:00Z"), "2026-12-05");
  assert.equal(parseDate("12/5/2026"), "2026-12-05");
  assert.equal(parseDate("12/05/26 3:30 PM"), "2026-12-05");
  assert.equal(parseDate("05.12.2026"), "2026-12-05");
  assert.equal(parseDate("Dec 5, 2026"), "2026-12-05");
  assert.equal(parseDate("nope"), null);
});

test("parseMoney", () => {
  assert.equal(parseMoney("$1,019.88"), 1019.88);
  assert.equal(parseMoney("(12.00)"), -12);
  assert.ok(Number.isNaN(parseMoney("")));
});

test("inferCategory from department or name", () => {
  assert.equal(inferCategory("Wine - Rosé", ""), "rose");
  assert.equal(inferCategory("Wine", "Château d'Esclans Whispering Angel 2024"), "rose");
  assert.equal(inferCategory("Wine", "Cloudy Bay Sauvignon Blanc 2024"), "wine_white");
  assert.equal(inferCategory("Wine", "Domaine Faiveley Bourgogne Pinot Noir 2022"), "wine_red");
  assert.equal(inferCategory("Champagne", "Veuve Clicquot"), "sparkling");
  assert.equal(inferCategory("Spirits", "Aperol 750ml"), "spirits"); // department wins when decisive
  assert.equal(inferCategory("", "Aperol 750ml"), "aperitif");
  assert.equal(inferCategory("Spirits", "Rosé Gin"), "spirits");
  assert.equal(inferCategory("Beer & Cider", "IPA 4pk"), "beer");
  assert.equal(inferCategory("sparkling", ""), "sparkling");
});

test("inferChannel", () => {
  assert.equal(inferChannel("Register 1"), "walkin");
  assert.equal(inferChannel("In-Store"), "walkin");
  assert.equal(inferChannel("Online Store"), "online");
  assert.equal(inferChannel("DoorDash"), "online");
  assert.equal(inferChannel("Private Event - NYU Faculty"), "private");
});

test("importSalesCSV on a Square-style export (no unit price column, $ totals, US dates)", () => {
  const csv = readFileSync(new URL("../../data/samples/square_style_export.csv", import.meta.url), "utf8");
  const { rows, rejected, error } = importSalesCSV(csv);
  assert.equal(error, undefined);
  assert.equal(rows.length, 7);
  assert.equal(rejected.length, 1);
  const barolo = rows.find((r) => r.sku === "RED-004");
  assert.deepEqual(barolo, { date: "2026-12-06", sku: "RED-004", name: "Barolo, Marcarini La Serra 2019", category: "wine_red", qty: 12, unit_price: 84.99, channel: "private" });
  const wa = rows.find((r) => r.name.includes("Whispering"));
  assert.equal(wa.category, "rose");
  assert.match(wa.sku, /^AUTO-/);
});

test("summarizeDaily and summarizeSkus", () => {
  const rows = [
    { date: "2026-12-01", sku: "A", name: "A", category: "rose", qty: 2, unit_price: 10, channel: "walkin" },
    { date: "2026-12-01", sku: "B", name: "B", category: "spirits", qty: 1, unit_price: 30, channel: "online" },
    { date: "2026-12-02", sku: "A", name: "A", category: "rose", qty: 1, unit_price: 10, channel: "private" },
  ];
  const d = summarizeDaily(rows);
  assert.deepEqual(d[0], { date: "2026-12-01", revenue: 50, walkin: 20, online: 30, private: 0, bottles: 3, cat: { rose: 20, spirits: 30 } });
  assert.equal(d[1].private, 10);
  const s = summarizeSkus(rows, "2026-12-02");
  assert.equal(s[0].sku, "A");
  assert.equal(s[0].total_bottles, 3);
  assert.equal(s[0].per_day_last_8w, Math.round((3 / 56) * 1000) / 1000);
  assert.equal(s[0].per_day_by_month[11], 1.5); // 3 bottles over 2 observed December days
});
