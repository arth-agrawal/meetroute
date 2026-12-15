/**
 * @deprecated Heuristic routes only when ALLOW_HEURISTIC_ROUTE_FALLBACK=true.
 */
export { buildHeuristicRoutes } from "../providers/mock/routes";
export {
  estimateDirectBikeTaxi,
  estimateMetroRoute,
  pickRoutesForParticipant,
} from "./routeEstimatorLegacy";
