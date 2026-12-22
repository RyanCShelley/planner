// The day's picture on Today: open-access art, cropped and tinted blue on the card (Ryan: the men who inspire him, the
// sea and old ships). Ryan, 2026-12-22: say what each piece is. Facts come from the museums' own pages (`url`).

export type TodayArt = {
  /** File name in /brand/today (the blue crop) and /brand/today/full (the whole work). */
  name: string;
  portrait?: boolean;
  focus: string;
  title: string;
  artist: string;
  date: string;
  medium?: string;
  museum: string;
  url: string;
  /** What it shows and what to look for. */
  story: string[];
};

const NGA = "National Gallery of Art, Washington";

export const ART: TodayArt[] = [
  {
    name: "ships", focus: "50% 55%", title: "Ships in a Gale", artist: "Willem van de Velde the Younger", date: "1660", medium: "Oil on panel",
    museum: NGA, url: "https://www.nga.gov/artworks/112264-ships-gale",
    story: [
      "Two storm-tossed ships fight to stay off jagged rocks that have already wrecked a third.",
      "Look for the men: some climb the masts while others work against the waves. It is one of Van de Velde's early masterpieces.",
    ],
  },
  {
    name: "paul", portrait: true, focus: "50% 25%", title: "The Apostle Paul", artist: "Rembrandt van Rijn", date: "about 1657", medium: "Oil on canvas",
    museum: NGA, url: "https://www.nga.gov/artworks/1198-apostle-paul",
    story: [
      "Paul sits at a desk in his prison cell, quill in one hand and his forehead resting on the other, thinking over what he is about to write.",
      "The sword behind the desk carries several meanings: the sword of the Spirit in Ephesians 6:17, his life as a soldier, and the martyrdom ahead of him. The museum thinks an assistant may have painted it.",
    ],
  },
  {
    name: "captain", portrait: true, focus: "50% 20%", title: "Connecticut Sea Captain", artist: "Isaac Sheffield", date: "1833",
    museum: NGA, url: "https://www.nga.gov/artworks/50303-connecticut-sea-captain",
    story: [
      "The captain's name is lost. Sheffield signed and dated the back in April 1833.",
      "He also painted the captain's wife, and the museum has both portraits.",
    ],
  },
  {
    name: "galilee", focus: "50% 45%", title: "Christ at the Sea of Galilee", artist: "Circle of Tintoretto, probably Lambert Sustris", date: "about the 1570s", medium: "Oil on canvas",
    museum: NGA, url: "https://www.nga.gov/artworks/41637-christ-sea-galilee",
    story: [
      "This is John 21, after the Resurrection. Seven disciples have caught nothing, and Christ calls from the shore to cast the net on the right side of the boat.",
      "Look for Peter stepping out onto the water. The sky suggests sunrise, and two critics called the sea itself the subject of the painting. Today's card shows it mirrored.",
    ],
  },
  {
    name: "lee", portrait: true, focus: "50% 20%", title: "General Robert E. Lee", artist: "Mathew B. Brady", date: "1865", medium: "Albumen silver print",
    museum: "The Metropolitan Museum of Art, New York", url: "https://www.metmuseum.org/art/collection/search/286582",
    story: [
      "Brady took this on April 16, 1865, a week after the surrender at Appomattox, on the back porch of the Lees' house in Richmond.",
      "Lee wears the uniform he wore at the surrender and holds his hat.",
    ],
  },
  {
    name: "david", portrait: true, focus: "50% 15%", title: "David with the Head of Goliath", artist: "Andrea del Castagno", date: "about 1450 to 1455", medium: "Tempera on leather on wood",
    museum: NGA, url: "https://www.nga.gov/artworks/1145-david-head-goliath",
    story: [
      "This is a parade shield, which is why it narrows toward the bottom. Five bolts under the paint once held its straps.",
      "It shows two moments at once: David still swings the sling, and Goliath's head already lies at his feet. Florence, Castagno's city, saw itself in David because it often faced larger enemies.",
    ],
  },
  {
    name: "philosopher", portrait: true, focus: "50% 25%", title: "The Philosopher", artist: "Rembrandt's workshop, possibly Willem Drost", date: "about 1653",
    museum: NGA, url: "https://www.nga.gov/collection/art-object-page.1205.html",
    story: [
      "This is a study of a type and not a portrait: a bearded man with piercing eyes, in a beret and a patterned robe.",
      "It was long taken for a Rembrandt. The museum now doubts that, partly because of the brushwork and the awkward hands, which sit on an added strip of oak.",
    ],
  },
];

export type ArtSlot = "today" | "morning" | "devotional" | "wrap" | "review";

const SLOT_OFFSET: Record<ArtSlot, number> = {
  today: 0,
  morning: 1,
  devotional: 2,
  wrap: 3,
  review: 4,
};

export function artOf(day: string): TodayArt {
  return artFor(day, "today");
}

/** Distinct rotating classical artwork per screen slot so Morning, Today, Wrap, and Review each feel fresh. */
export function artFor(day: string, slot: ArtSlot): TodayArt {
  const [y, m, d] = day.split("-").map(Number);
  const idx = (Math.round(Date.UTC(y, m - 1, d) / 86_400_000) + SLOT_OFFSET[slot]) % ART.length;
  return ART[(idx + ART.length) % ART.length];
}
