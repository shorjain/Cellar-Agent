// Schools, the IDs that get you in, and campus buildings we can place pins on.
// Coordinates are building entrances (approximate). Used by the scanner to turn
// "Kimmel 914" on a flyer into a point on the map, and by the UI for access checks.

export const SCHOOLS = {
  nyu:      { id: "nyu",      name: "NYU",           idCard: "NYU ID",         color: "#B79CFF" },
  columbia: { id: "columbia", name: "Columbia",      idCard: "Columbia ID",    color: "#8EC5FF" },
  barnard:  { id: "barnard",  name: "Barnard",       idCard: "Barnard ID",     color: "#8EC5FF" },
  cuny:     { id: "cuny",     name: "CUNY",          idCard: "CUNY ID",        color: "#FFB86B" },
  newschool:{ id: "newschool",name: "The New School",idCard: "New School ID",  color: "#FF8FA3" },
  cooper:   { id: "cooper",   name: "Cooper Union",  idCard: "Cooper ID",      color: "#C9E07A" },
  fordham:  { id: "fordham",  name: "Fordham",       idCard: "Fordham ID",     color: "#D98C8C" },
  pratt:    { id: "pratt",    name: "Pratt",         idCard: "Pratt ID",       color: "#7FE0D0" },
};

// Barnard students can swipe into most Columbia buildings, and vice versa.
export const ID_ALSO_WORKS_FOR = { barnard: ["columbia"], columbia: ["barnard"] };

export const BUILDINGS = [
  // NYU, Washington Square
  { id: "kimmel",   school: "nyu", name: "Kimmel Center",      aka: ["kimmel", "kc", "60 washington sq s"], lat: 40.72998, lng: -73.99786 },
  { id: "bobst",    school: "nyu", name: "Bobst Library",      aka: ["bobst"], lat: 40.72948, lng: -73.99717 },
  { id: "silver",   school: "nyu", name: "Silver Center",      aka: ["silver", "100 washington sq e"], lat: 40.73024, lng: -73.99581 },
  { id: "kmc",      school: "nyu", name: "Stern, Tisch Hall",  aka: ["stern", "tisch hall", "kmc", "44 w 4th"], lat: 40.72900, lng: -73.99630 },
  { id: "courant",  school: "nyu", name: "Courant Institute",  aka: ["courant", "wwh", "warren weaver"], lat: 40.72866, lng: -73.99573 },
  { id: "palladium",school: "nyu", name: "Palladium Hall",     aka: ["palladium"], lat: 40.73320, lng: -73.98870 },
  { id: "tandon",   school: "nyu", name: "Tandon, 6 MetroTech",aka: ["tandon", "metrotech", "6 metrotech"], lat: 40.69425, lng: -73.98660 },
  // Columbia / Barnard, Morningside
  { id: "lerner",   school: "columbia", name: "Lerner Hall",   aka: ["lerner"], lat: 40.80683, lng: -73.96385 },
  { id: "butler",   school: "columbia", name: "Butler Library",aka: ["butler"], lat: 40.80640, lng: -73.96310 },
  { id: "mudd",     school: "columbia", name: "Mudd Building", aka: ["mudd", "seas"], lat: 40.80939, lng: -73.95998 },
  { id: "uris",     school: "columbia", name: "Uris Hall",     aka: ["uris", "cbs"], lat: 40.80920, lng: -73.96088 },
  { id: "diana",    school: "barnard",  name: "Diana Center",  aka: ["diana", "barnard"], lat: 40.80940, lng: -73.96357 },
  // CUNY
  { id: "hunter",   school: "cuny", name: "Hunter College",    aka: ["hunter", "hunter west", "hunter east"], lat: 40.76857, lng: -73.96459 },
  { id: "baruch",   school: "cuny", name: "Baruch, Vertical Campus", aka: ["baruch", "nvc", "55 lexington"], lat: 40.74040, lng: -73.98325 },
  { id: "ccny",     school: "cuny", name: "City College, NAC", aka: ["ccny", "city college", "nac"], lat: 40.81995, lng: -73.94930 },
  // Others
  { id: "unicenter",school: "newschool", name: "University Center", aka: ["university center", "63 fifth", "the new school"], lat: 40.73550, lng: -73.99430 },
  { id: "foundation",school: "cooper", name: "Cooper Foundation Bldg", aka: ["foundation building", "cooper union", "7 e 7th"], lat: 40.72925, lng: -73.99082 },
  { id: "lowenstein",school: "fordham", name: "Fordham Lincoln Center", aka: ["lowenstein", "fordham lc"], lat: 40.77160, lng: -73.98500 },
  { id: "prattcampus",school: "pratt", name: "Pratt, Brooklyn campus", aka: ["pratt"], lat: 40.69110, lng: -73.96320 },
];

export const buildingById = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));

// Best-effort match of free text ("Kimmel 914", "Lerner Party Space") to a building.
export function matchBuilding(text = "") {
  const t = text.toLowerCase();
  let best = null;
  for (const b of BUILDINGS) {
    for (const k of [b.name.toLowerCase(), ...b.aka]) {
      if (t.includes(k) && (!best || k.length > best.k.length)) best = { b, k };
    }
  }
  return best?.b || null;
}

// Can a person holding `ids` get into this event?
// access: { kind: "open" | "school" | "rsvp" | "members", schools?: [], rsvp?: bool, note?: string }
export function canEnter(access, ids = []) {
  if (!access || access.kind === "open") return { ok: true, why: "Open to everyone" };
  if (access.kind === "members") return { ok: false, why: access.note || "Members only" };
  const held = new Set(ids.flatMap((i) => [i, ...(ID_ALSO_WORKS_FOR[i] || [])]));
  if (access.kind === "school") {
    const need = access.schools || [];
    const hit = need.find((s) => held.has(s));
    if (hit) return { ok: true, why: `Your ${SCHOOLS[hit]?.idCard || hit} gets you in` };
    return { ok: false, why: `Needs ${need.map((s) => SCHOOLS[s]?.idCard || s).join(" or ")}` };
  }
  if (access.kind === "rsvp") return { ok: true, why: "RSVP required", rsvp: true };
  return { ok: true, why: "" };
}
