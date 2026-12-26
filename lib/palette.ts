// Blues, greys and a little gold: no green, red or purple (Ryan, 2026-12-25), and no coral or rust (2026-12-26).
// Batches saved before then keep their old color in the database; it is drawn as its nearest color in the palette now.
const NOW: Record<string, string> = {
  "#009e91": "#34526E", // teal -> deep water
  "#00786f": "#5AA7E8", // dark teal -> light ocean
  "#8063bc": "#5B93C7", // indigo -> soft blue
  "#b42332": "#755700", // red -> dark gold
  "#d9683c": "#5B93C7", // coral -> soft blue
  "#a8481f": "#755700", // rust -> dark gold
  "#526575": "#7A8DA0", // slate -> mist
};

export const paletteColor = (saved: string) => NOW[saved.toLowerCase()] ?? saved;
