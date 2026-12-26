// Ocean and sunset only: no green, red or purple (Ryan, 2026-12-25). Batches saved before then keep their old
// color in the database; it is drawn as its nearest color in the new palette.
const NOW: Record<string, string> = {
  "#009e91": "#34526E", // teal -> deep water
  "#00786f": "#5AA7E8", // dark teal -> light ocean
  "#8063bc": "#D9683C", // indigo -> sunset coral
  "#b42332": "#A8481F", // red -> sunset rust
  "#526575": "#7A8DA0", // slate -> mist
};

export const paletteColor = (saved: string) => NOW[saved.toLowerCase()] ?? saved;
