import { test } from "node:test";
import assert from "node:assert/strict";
import { imageFromMarkdown, shopImage } from "../../shared/shop-identity.js";

test("homepage imagery prefers the storefront over interior and product photos", () => {
  const image = imageFromMarkdown(`![Logo](https://cdn.example/logo.png)
![Wine racks inside the shop](/interior.jpg)
![Pinot Noir bottle](/bottle.jpg)
![Our storefront](/front.jpg "Our shop")`, "https://wine.example/");
  assert.deepEqual(image, { url: "https://wine.example/front.jpg", alt: "Our storefront", source: "https://wine.example/" });
});

test("unrelated images and unsafe image schemes are not used as shop photos", () => {
  assert.equal(imageFromMarkdown("![Our storefront](javascript:bad)\n![Our shop interior](data:image/png;base64,abc)\n![Wine bottle](/bottle.jpg)", "https://wine.example"), null);
});

test("verified photo is scoped to Some Good Wine, including existing profiles without imagery", () => {
  assert.match(shopImage({ url: "https://www.somegoodwine.com" }).url, /some-good-wine-shop/);
  assert.match(shopImage(undefined, "Some Good Wine").url, /some-good-wine-shop/);
  assert.equal(shopImage({ url: "https://other-shop.example" }, "Some Good Wine"), null);
  assert.equal(shopImage({}, "Another shop"), null);
  const image = { url: "https://other-shop.example/front.jpg", alt: "Storefront", source: "https://other-shop.example" };
  assert.deepEqual(shopImage({ image }), image);
});
