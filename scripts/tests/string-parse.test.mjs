import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWineSearcher, offersFromSearch, sameProduct, wineSearcherUrl, median } from "../string/parse.mjs";
import { pricesIn } from "../../shared/string-client.js";

const WS = `Veuve Clicquot Ponsardin Yellow Label Brut
Avg Price (ex-tax)
$ 77 / 750ml
Featured offer
Belmont Wine Exchange LLC
 Verified
126 Prices
Free Trial
$27.99
ex. sales tax
Bottle (750ml)
VEUVE CLICQUOT YELLOW LABEL BRUT CHAMPAGNE
Acker Merrall & Condit Online Auctions
Verified
NY: New York City
More shipping info
Go to shop
$180.00
$30.00 / 750ml
Buyer's premium 25%
Auction
Case of 6 Btls
Acker Merrall & Condit Online Auctions
Verified
NY: New York City
Go to shop
$359.94
$59.99 / 750ml
ex. sales tax
Case of 6 Btls
Veuve Clicquot Brut Yellow Label
Flatiron Wines & Spirits
Verified
NY: New York City
Go to shop
$64.99
ex. sales tax
Bottle (750ml)
Veuve Clicquot Yellow Label
Total Wine & More
Unverified
NJ: Paramus
Go to shop
Footer`;

test("parseWineSearcher: average, bottle + case offers, skips auctions, location", () => {
  const r = parseWineSearcher(WS);
  assert.equal(r.avg_price, 77);
  assert.deepEqual(r.offers.map((o) => [o.seller, o.price_per_btl, o.location]), [
    ["Acker Merrall & Condit Online Auctions", 27.99, "NY"],
    ["Flatiron Wines & Spirits", 59.99, "NY"],
    ["Total Wine & More", 64.99, "NJ"],
  ]);
});

test("sameProduct rejects other sizes, accepts close titles", () => {
  assert.ok(sameProduct("Aperol 750ml", "Aperol Aperitivo Liqueur 750ml"));
  assert.ok(!sameProduct("Aperol 750ml", "Aperol 1L | Brooklyn NY"));
  assert.ok(!sameProduct("Veuve Clicquot Yellow Label Brut NV", '"Yellow Label" Brut Champagne NV (375ml) Veuve Clicquot'));
  assert.ok(sameProduct("Veuve Clicquot Yellow Label Brut NV", "Veuve Clicquot Yellow Label Brut - Flatbush Discount Liquors"));
  assert.ok(!sameProduct("Lagavulin 16 Year 750ml", "Aperol Aperitivo"));
});

test("offersFromSearch parses snippet prices and NY location", () => {
  const o = offersFromSearch("Veuve Clicquot Yellow Label Brut NV", [
    { title: "Veuve Clicquot Yellow Label Brut - Flatbush Discount Liquors", displayUrl: "https://flatbushdiscountliquors.com › shop", snippet: "Buy Veuve Clicquot Yellow Label Brut 750ml for $63.37 from Flatbush Discount Liquors Inc in Brooklyn, NY." },
    { title: "Veuve Clicquot 375ml", snippet: "$41.99" },
    { title: "Veuve Clicquot Yellow Label Brut", snippet: "no price here" },
  ]);
  assert.deepEqual(o, [{ seller: "flatbushdiscountliquors.com", price_per_btl: 63.37, location: "NY", source_url: "https://flatbushdiscountliquors.com", via: "string_search" }]);
});

test("helpers", () => {
  assert.deepEqual(pricesIn("was $1,019.88 now $ 27.99"), [1019.88, 27.99]);
  assert.equal(wineSearcherUrl("Marcarini Barolo La Serra 2019"), "https://www.wine-searcher.com/find/marcarini+barolo+la+serra/2019/usa-ny");
  assert.equal(wineSearcherUrl("Château d'Esclans Whispering Angel 2024"), "https://www.wine-searcher.com/find/chateau+d+esclans+whispering+angel/2024/usa-ny");
  assert.equal(median([3, 1, 2, 10]), 2.5);
});

import { countCategories, scoreCategories, brandMentions } from "../string/parse.mjs";
test("countCategories counts folded keywords", () => {
  const c = countCategories("Grower Champagne and a Crémant; one Aperol Spritz, a chilled red (Gamay). Rosé!");
  assert.equal(c.sparkling, 3); // grower, champagne, cremant
  assert.equal(c.aperitif, 2);
  assert.equal(c.wine_red, 2); // chilled red, gamay
  assert.equal(c.rose, 1);
});
test("scoreCategories: over-represented category scores positive, under negative", () => {
  const docs = [{ url: "u1", counts: { sparkling: 30, wine_red: 10, rose: 0, wine_white: 10, spirits: 10, aperitif: 0, beer: 0 } }];
  const s = scoreCategories(docs, { sparkling: 10, wine_red: 40, wine_white: 20, rose: 10, spirits: 20, aperitif: 5, beer: 5 });
  const by = Object.fromEntries(s.map((x) => [x.category, x.score]));
  assert.ok(by.sparkling > 0.5);
  assert.ok(by.rose < 0 && by.wine_red < 0);
  assert.match(s[0].reason, /^Sparkling: 30 mentions across 1 of 1 .*\(50% of drink talk vs 10% expected/);
});
test("brandMentions finds catalog brands", () => {
  const docs = [{ url: "a", text: "We love Pierre Péters. pierre peters again! Aperol spritz." }];
  const s = brandMentions(docs, [{ sku: "SPK-002", name: "Pierre Péters Cuvée de Réserve Blanc de Blancs NV", category: "sparkling" }, { sku: "APR-001", name: "Aperol 750ml", category: "aperitif" }]);
  assert.deepEqual(s.map((x) => [x.sku, x.score]), [["SPK-002", 0.4]]);
});
