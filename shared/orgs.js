// Instagram accounts the scanner watches.
// `official: true` = the account appears in the school's official club directory
// (we copied it from Engage / CampusGroups / the club list), which earns the
// "Known campus organization" signal. Add real handles here before the demo.
// Extra handles can also come from the SCAN_HANDLES env var (comma separated).
export const ORGS = [
  // { handle: "example_club", name: "Example Club", school: "nyu", official: true },
];

// Campus calendars the scanner cross-checks events against ("Also on the campus calendar").
// Any public page listing events works; String fetches it as markdown.
export const PORTALS = [
  // { school: "nyu", url: "https://..." },
];
