/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as domain_demo from "../domain/demo.js";
import type * as domain_locationSearch from "../domain/locationSearch.js";
import type * as domain_participants from "../domain/participants.js";
import type * as domain_plans from "../domain/plans.js";
import type * as domain_recommendations from "../domain/recommendations.js";
import type * as domain_routeTrace from "../domain/routeTrace.js";
import type * as domain_votes from "../domain/votes.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_bengaluruDemo from "../lib/bengaluruDemo.js";
import type * as lib_bengaluruVenues from "../lib/bengaluruVenues.js";
import type * as lib_categories from "../lib/categories.js";
import type * as lib_config from "../lib/config.js";
import type * as lib_geohash from "../lib/geohash.js";
import type * as lib_planningLimits from "../lib/planningLimits.js";
import type * as lib_polyline from "../lib/polyline.js";
import type * as lib_privacy from "../lib/privacy.js";
import type * as lib_routeComposition from "../lib/routeComposition.js";
import type * as lib_routeEstimator from "../lib/routeEstimator.js";
import type * as lib_routeEstimatorLegacy from "../lib/routeEstimatorLegacy.js";
import type * as lib_scoring_groupTravelRank from "../lib/scoring/groupTravelRank.js";
import type * as lib_scoring_planScore from "../lib/scoring/planScore.js";
import type * as lib_scoring_selectedTrips from "../lib/scoring/selectedTrips.js";
import type * as lib_scoring_travelModes from "../lib/scoring/travelModes.js";
import type * as lib_scoring_tripBudget from "../lib/scoring/tripBudget.js";
import type * as lib_validators from "../lib/validators.js";
import type * as orchestration_internal from "../orchestration/internal.js";
import type * as orchestration_runRecommendation from "../orchestration/runRecommendation.js";
import type * as providers_google_directions from "../providers/google/directions.js";
import type * as providers_google_money from "../providers/google/money.js";
import type * as providers_google_places from "../providers/google/places.js";
import type * as providers_google_routes from "../providers/google/routes.js";
import type * as providers_google_types from "../providers/google/types.js";
import type * as providers_mobility_estimates from "../providers/mobility/estimates.js";
import type * as providers_mobility_index from "../providers/mobility/index.js";
import type * as providers_mobility_ola from "../providers/mobility/ola.js";
import type * as providers_mobility_rapido from "../providers/mobility/rapido.js";
import type * as providers_mobility_types from "../providers/mobility/types.js";
import type * as providers_mobility_uber from "../providers/mobility/uber.js";
import type * as providers_mock_routes from "../providers/mock/routes.js";
import type * as providers_mock_venues from "../providers/mock/venues.js";
import type * as providers_openrouteservice_matrix from "../providers/openrouteservice/matrix.js";
import type * as providers_osrm_matrix from "../providers/osrm/matrix.js";
import type * as seed from "../seed.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "domain/demo": typeof domain_demo;
  "domain/locationSearch": typeof domain_locationSearch;
  "domain/participants": typeof domain_participants;
  "domain/plans": typeof domain_plans;
  "domain/recommendations": typeof domain_recommendations;
  "domain/routeTrace": typeof domain_routeTrace;
  "domain/votes": typeof domain_votes;
  "lib/auth": typeof lib_auth;
  "lib/bengaluruDemo": typeof lib_bengaluruDemo;
  "lib/bengaluruVenues": typeof lib_bengaluruVenues;
  "lib/categories": typeof lib_categories;
  "lib/config": typeof lib_config;
  "lib/geohash": typeof lib_geohash;
  "lib/planningLimits": typeof lib_planningLimits;
  "lib/polyline": typeof lib_polyline;
  "lib/privacy": typeof lib_privacy;
  "lib/routeComposition": typeof lib_routeComposition;
  "lib/routeEstimator": typeof lib_routeEstimator;
  "lib/routeEstimatorLegacy": typeof lib_routeEstimatorLegacy;
  "lib/scoring/groupTravelRank": typeof lib_scoring_groupTravelRank;
  "lib/scoring/planScore": typeof lib_scoring_planScore;
  "lib/scoring/selectedTrips": typeof lib_scoring_selectedTrips;
  "lib/scoring/travelModes": typeof lib_scoring_travelModes;
  "lib/scoring/tripBudget": typeof lib_scoring_tripBudget;
  "lib/validators": typeof lib_validators;
  "orchestration/internal": typeof orchestration_internal;
  "orchestration/runRecommendation": typeof orchestration_runRecommendation;
  "providers/google/directions": typeof providers_google_directions;
  "providers/google/money": typeof providers_google_money;
  "providers/google/places": typeof providers_google_places;
  "providers/google/routes": typeof providers_google_routes;
  "providers/google/types": typeof providers_google_types;
  "providers/mobility/estimates": typeof providers_mobility_estimates;
  "providers/mobility/index": typeof providers_mobility_index;
  "providers/mobility/ola": typeof providers_mobility_ola;
  "providers/mobility/rapido": typeof providers_mobility_rapido;
  "providers/mobility/types": typeof providers_mobility_types;
  "providers/mobility/uber": typeof providers_mobility_uber;
  "providers/mock/routes": typeof providers_mock_routes;
  "providers/mock/venues": typeof providers_mock_venues;
  "providers/openrouteservice/matrix": typeof providers_openrouteservice_matrix;
  "providers/osrm/matrix": typeof providers_osrm_matrix;
  seed: typeof seed;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
