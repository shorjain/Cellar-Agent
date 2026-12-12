// Hand-drawn 8x8 pixel food. Each sprite is a grid of palette letters.
const P = {
  C: "#D9913C", Y: "#FFD24A", R: "#E0482F", W: "#F1EAD2", w: "#C9BC98", S: "#8E7F5E",
  B: "#B9732F", b: "#7A4A1F", s: "#F1EAD2", K: "#FF8FB1", G: "#7CE0A0", g: "#4FAF74",
  U: "#6E9CF0", O: "#F08A3C", D: "#4A2F1A", T: "#9DD6E8", L: "#E9E3CF", M: "#5C3B24",
};

export const SPRITES = {
  pizza:   ["CCCCCCCC", ".YYYYYY.", ".YRYYRY.", "..YYYY..", "..YRYY..", "...YY...", "...YY...", "........"],
  dumpling:["........", "..w.w.w.", ".wWWWWWw", "WWWWWWWW", "WWWWWWWW", ".SSSSSS.", "........", "........"],
  bagel:   ["..BBBB..", ".BsBBsB.", "BBB..BBB", "BB....BB", "BB....Bs", "BsB..BBB", ".BBBBsB.", "..BBBB.."],
  donut:   ["..KKKK..", ".KYKKUK.", "KKK..KKK", "KK....KK", "BB....BB", "BBB..BBB", ".BBBBBB.", "..BBBB.."],
  taco:    ["........", "..g.g...", ".GRGGRGG", "GGGGGGGG", "YYYYYYYY", "YYYYYYYY", ".YYYYYY.", "..YYYY.."],
  coffee:  ["..s.s...", "...s.s..", "LLLLLL..", "LDDDDLLL", "LDDDDL.L", "LDDDDLLL", "LLLLLL..", ".LLLL..."],
  cookie:  ["..BBBB..", ".BBDBBB.", "BBBBBDBB", "BDBBBBBB", "BBBBDBBB", "BBDBBBDB", ".BBBBBB.", "..BBBB.."],
  rice:    ["........", "..WWWW..", ".WWWGWW.", "WWWWWWWW", "UUUUUUUU", ".UUUUUU.", "..UUUU..", "...UU..."],
  sandwich:["........", "..CCCC..", ".CCCCCC.", "GGGGGGGG", "RRRRRRRR", "YYYYYYYY", "CCCCCCCC", "........"],
  boba:    ["....M...", "...M....", ".TTMTTT.", ".TTTTTT.", ".TLTTLT.", ".TTTTTT.", ".DTDDTD.", "..DDDD.."],
  curry:   ["...s....", "....s...", ".OOOOOO.", "OOWOOOWO", "UUUUUUUU", ".UUUUUU.", "..UUUU..", "........"],
  cake:    ["...Y....", "...R....", "..LLLL..", ".KKKKKK.", ".LLLLLL.", ".BBBBBB.", ".LLLLLL.", "........"],
  other:   ["...YY...", "..YYYY..", "YYYYYYYY", ".YYYYYY.", "..YYYY..", ".YY..YY.", "YY....YY", "........"],
};

export function Pixel({ kind = "other", size = 24, title }) {
  const grid = SPRITES[kind] || SPRITES.other;
  const rects = [];
  grid.forEach((row, y) => [...row].forEach((ch, x) => { if (P[ch]) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={P[ch]} />); }));
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" shapeRendering="crispEdges" role="img" aria-label={title || kind} style={{ display: "block" }}>
      {rects}
    </svg>
  );
}

// Same sprite as a data URI, for map markers built outside React.
export function pixelSVG(kind = "other") {
  const grid = SPRITES[kind] || SPRITES.other;
  let r = "";
  grid.forEach((row, y) => [...row].forEach((ch, x) => { if (P[ch]) r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${P[ch]}"/>`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">${r}</svg>`;
}
