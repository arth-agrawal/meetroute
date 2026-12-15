/** Maps UI activity categories to Google Places (New) includedTypes / text queries. */

export type ActivityCategory =
  | "restaurant"
  | "cafe"
  | "bakery"
  | "dessert"
  | "bar"
  | "movie_theater"
  | "bowling"
  | "amusement"
  | "tourist_attraction"
  | "shopping_mall"
  | "park"
  | "gym"
  | "sports_complex"
  | "badminton"
  | "football_turf"
  | "swimming_pool"
  | "stadium"
  | "coworking"
  | "library"
  | "custom";

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  restaurant: "Restaurant",
  cafe: "Café",
  bakery: "Bakery",
  dessert: "Dessert shop",
  bar: "Bar",
  movie_theater: "Movie theater",
  bowling: "Bowling",
  amusement: "Amusement center",
  tourist_attraction: "Tourist attraction",
  shopping_mall: "Shopping mall",
  park: "Park",
  gym: "Gym",
  sports_complex: "Sports complex",
  badminton: "Badminton court",
  football_turf: "Football turf",
  swimming_pool: "Swimming pool",
  stadium: "Stadium",
  coworking: "Coworking space",
  library: "Library",
  custom: "Custom search",
};

/** Google Places includedTypes for nearby search. Empty → use text search. */
export const CATEGORY_INCLUDED_TYPES: Partial<
  Record<ActivityCategory, string[]>
> = {
  restaurant: ["restaurant"],
  cafe: ["cafe", "coffee_shop"],
  bakery: ["bakery"],
  dessert: ["dessert_shop", "ice_cream_shop"],
  bar: ["bar"],
  movie_theater: ["movie_theater"],
  bowling: ["bowling_alley"],
  amusement: ["amusement_center"],
  tourist_attraction: ["tourist_attraction"],
  shopping_mall: ["shopping_mall"],
  park: ["park"],
  gym: ["gym"],
  sports_complex: ["sports_complex"],
  swimming_pool: ["swimming_pool"],
  stadium: ["stadium"],
  library: ["library"],
};

/** Text-search queries for categories without reliable includedTypes. */
export const CATEGORY_TEXT_QUERIES: Partial<Record<ActivityCategory, string>> =
  {
    badminton: "badminton court",
    football_turf: "football turf",
    coworking: "coworking space",
  };

export function resolveSearchForCategory(
  category: ActivityCategory,
  customQuery?: string,
): { includedTypes?: string[]; textQuery?: string } {
  if (category === "custom") {
    const q = customQuery?.trim();
    if (!q) throw new Error("Custom search requires an activity query");
    return { textQuery: q };
  }
  const textTemplate = CATEGORY_TEXT_QUERIES[category];
  if (textTemplate) {
    return { textQuery: textTemplate };
  }
  const types = CATEGORY_INCLUDED_TYPES[category];
  if (types) return { includedTypes: types };
  return { textQuery: ACTIVITY_CATEGORY_LABELS[category] };
}

/** Map legacy plan modes to default categories. */
export function defaultCategoryForMode(mode: string): ActivityCategory {
  switch (mode) {
    case "movie":
      return "movie_theater";
    case "dine":
      return "restaurant";
    case "meet":
      return "cafe";
    default:
      return "restaurant";
  }
}
