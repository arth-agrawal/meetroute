/** Frontend mirror of convex/lib/categories.ts activity categories. */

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
