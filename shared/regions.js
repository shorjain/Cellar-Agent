// Wine regions, grapes and spirit styles, matched in product names and post titles.
// Order matters a little: the first match per name wins for grouping (more specific names first).
export const REGIONS = [
  ["Barolo & Barbaresco", /\bbarolo|barbaresco|langhe|nebbiolo/i],
  ["Etna & Sicily", /\betna\b|sicil|nerello|frappato|cerasuolo di vittoria/i],
  ["Tuscany", /chianti|brunello|montalcino|bolgheri|montepulciano|sangiovese|toscan|tuscan/i],
  ["Jura", /\bjura\b|arbois|savagnin|poulsard|trousseau|vin jaune/i],
  ["Beaujolais", /beaujolais|morgon|fleurie|moulin[- ]?[àa][- ]?vent|brouilly|juli[ée]nas|chiroubles|r[ée]gni[ée]|ch[ée]nas|\bgamay\b/i],
  ["Loire", /\bloire|sancerre|chinon|vouvray|muscadet|cheverny|saumur|anjou|pouilly[- ]fum|bourgueil|savenni[èe]res|chenin/i],
  ["Chablis", /chablis/i],
  ["Burgundy", /bourgogne|burgundy|meursault|puligny|chassagne|gevrey|vosne|nuits|volnay|pommard|beaune|corton|chambolle|morey|santenay|marsannay|m[âa]con|pouilly[- ]fuiss/i],
  ["Champagne", /champagne|blanc de blancs|grower champ|\bbrut\b(?!.*prosecco)/i],
  ["Northern Rhône", /c[ôo]te[- ]r[ôo]tie|hermitage|crozes|cornas|saint[- ]joseph|condrieu/i],
  ["Southern Rhône", /ch[âa]teauneuf|gigondas|vacqueyras|c[ôo]tes du rh[ôo]ne|grenache/i],
  ["Bordeaux", /bordeaux|pauillac|margaux|saint[- ][ée]milion|pomerol|saint[- ]julien|pessac|graves|st\.? [ée]milion|st\.? julien/i],
  ["Rioja & Ribera", /rioja|ribera del duero|tempranillo/i],
  ["Galicia", /ribeira sacra|r[íi]as baixas|albari[ñn]o|godello|mencia|menc[íi]a/i],
  ["German Riesling", /mosel|rheingau|nahe|pfalz|riesling|sp[äa]tlese|kabinett/i],
  ["Austria", /wachau|kamptal|gr[üu]ner|blaufr[äa]nkisch/i],
  ["Napa & Sonoma", /napa|sonoma|russian river/i],
  ["Oregon", /willamette|oregon/i],
  ["Orange & skin-contact", /\borange wine|skin[- ]contact|amber wine/i],
  ["Pét-nat & natural", /p[ée]t[- ]?nat|p[ée]tillant naturel|natural wine|\bnatty\b/i],
  ["Port & Madeira", /\bport\b|madeira|\bsherry|fino|amontillado|oloroso/i],
  ["Mezcal & tequila", /mezcal|tequila|agave/i],
  ["Japanese whisky & sake", /japanese whisk|\bsake\b|junmai|yamazaki|hibiki|nikka/i],
  ["Scotch", /\bscotch|islay|speyside|single malt|lagavulin|laphroaig|ardbeg/i],
  ["Bourbon & rye", /bourbon|\brye\b|kentucky/i],
];

export const regionsIn = (text) => REGIONS.filter(([, re]) => re.test(text)).map(([name]) => name);
export const regionOf = (text) => REGIONS.find(([, re]) => re.test(text))?.[0] || null;
