// Wine & liquor shops in Manhattan below 120th St, downloaded once from OpenStreetMap (scripts/build-manhattan-shops.mjs
// writes data/manhattan_wine_shops.json). The landing page's "shops near you" uses this file for a Manhattan location,
// so the zoom-out doesn't wait on Overpass. Outside the covered area, nearbyFromFile returns null and callers ask
// Overpass as before. Used by netlify/server/locate.mjs and, as the browser fallback, src/lib/shopMap.js.
import file from "../data/manhattan_wine_shops.json" with { type: "json" };

// Manhattan's shore, south of ~125th St, traced a little inland of the water: [lat, lon], clockwise from the Battery.
export const MANHATTAN = [
  [40.7003, -74.0175], [40.7085, -74.0195], [40.7200, -74.0145], [40.7350, -74.0110], [40.7480, -74.0090],
  [40.7580, -74.0040], [40.7700, -73.9955], [40.7800, -73.9890], [40.7900, -73.9815], [40.8000, -73.9745],
  [40.8100, -73.9665], [40.8200, -73.9595], [40.8150, -73.9330], [40.8030, -73.9290], [40.7950, -73.9285],
  [40.7850, -73.9395], [40.7760, -73.9420], [40.7680, -73.9490], [40.7580, -73.9585], [40.7480, -73.9680],
  [40.7400, -73.9725], [40.7310, -73.9720], [40.7230, -73.9720], [40.7150, -73.9765], [40.7100, -73.9835],
  [40.7065, -73.9975], [40.7010, -74.0090],
];
// 120th St, river to river (the grid is tilted, so the line slants): Broadway & W 120th, Pleasant Ave & E 120th
const ST120 = [[40.8106, -73.9618], [40.7985, -73.9335]];
const MI_LAT = 1 / 69; // degrees of latitude per mile

export function inManhattan(lat, lon) {
  let inside = false;
  for (let i = 0, j = MANHATTAN.length - 1; i < MANHATTAN.length; j = i++) {
    const [yi, xi] = MANHATTAN[i], [yj, xj] = MANHATTAN[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** South (downtown) of 120th St: the same side of the 120th St line as Times Square. */
export function below120th(lat, lon) {
  const [[y1, x1], [y2, x2]] = ST120;
  const side = (y, x) => Math.sign((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1));
  return side(lat, lon) === side(40.758, -73.9855);
}

export function miles(a, b) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Does the file cover the whole circle around this point? (in Manhattan, and the circle stays below 120th St) */
export const covers = (lat, lon, radiusMi) => inManhattan(lat, lon) && below120th(lat + radiusMi * MI_LAT, lon);

export const MANHATTAN_SHOPS = file.shops;
export const MANHATTAN_SHOPS_AS_OF = file.built_at;

/** Shops within radiusMi of {lat, lon} from the file, nearest first, or null when the file doesn't cover that circle. */
export function nearbyFromFile(at, radiusMi) {
  if (!covers(at.lat, at.lon, radiusMi)) return null;
  return MANHATTAN_SHOPS.map((s) => ({ ...s, dist_mi: Math.round(miles(at, s) * 100) / 100 }))
    .filter((s) => s.dist_mi <= radiusMi)
    .sort((a, b) => a.dist_mi - b.dist_mi);
}

/** A shop in the file whose website is on this host (e.g. "somegoodwine.com"). */
export function byWebsite(host) {
  const h = host.replace(/^www\./, "").toLowerCase();
  return MANHATTAN_SHOPS.find((s) => {
    try { return s.website && new URL(/^https?:/.test(s.website) ? s.website : `https://${s.website}`).hostname.replace(/^www\./, "").toLowerCase() === h; } catch { return false; }
  }) || null;
}
