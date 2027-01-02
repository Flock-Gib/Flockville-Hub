// Native Discord embeds keep the artwork optional. Ranks, teams and turn
// instructions are always text, even when a client doesn't load images.
export const ASSETS = "https://flockvillecfm.app/assets/";
export const BOARD = "https://flockvillecfm.app/?page=selection";
export const GOLD = 0xf5c971;
export const PURPLE = 0x9954ee;
export const row = (...components) => ({type:1, components});
export const linkButton = (label, url) => ({type:2, style:5, label, url});
export const hubButton = () => linkButton("Open Hub", BOARD);
export const number = n => String(n).padStart(2, "0");
export const count = (n, noun, plural = noun + "s") => n + " " + (n === 1 ? noun : plural);

export function card({label = "MADDEN 27", color = PURPLE, footer, banner, ...body}) {
  return {
    color,
    author: {name:"FLOCKVILLE  •  " + label, icon_url:ASSETS + "league/crest.webp"},
    ...body,
    ...(banner ? {image:{url:ASSETS + "league/wings.webp"}} : {}),
    ...(footer ? {footer:{text:footer}} : {}),
  };
}

// Keep manual names literal. Leave room for 32 ranks, names, and the longest
// team names in one 4096-character description, including UTF-16 surrogates.
export function manualName(name) {
  const clean = name.normalize("NFKC").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "")
    .replace(/[@<>*_`~|\\[\]():#\/]/g, c => String.fromCharCode(c.charCodeAt(0) + 0xfee0))
    .trim();
  if (clean.length <= 80) return clean || "Unlinked member";
  return clean.slice(0,79).replace(/[\ud800-\udbff]$/, "") + "…";
}

// A single column stays in pick order on phones. Short groups give a long
// roster a visual break without turning each pick into a separate field.
export function ranked(lines) {
  return lines.map((line,i) => (i && i % 8 === 0 ? "\n" : "") +
    "`" + number(i + 1) + "`  " + line).join("\n");
}
