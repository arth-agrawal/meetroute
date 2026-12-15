import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  normalizePlace,
  pruneCandidates,
  getRoutedCandidateLimit,
  distanceKm,
  searchStartingPoints,
} from "../convex/providers/google/places";
import type { NormalizedPlace } from "../convex/providers/google/types";
import { MAX_MATRIX_ELEMENTS } from "../convex/lib/config";
import { computeRouteMatrix, pickPrimaryRoute } from "../convex/providers/google/routes";
import type { NormalizedRoute } from "../convex/providers/google/types";
import { estimateFare, FARE_FORMULAS } from "../convex/providers/mobility/estimates";
import { buildUberDeepLink, buildUberMobilityOptions } from "../convex/providers/mobility/uber";
import { buildOlaMobilityOptions } from "../convex/providers/mobility/ola";
import { buildRapidoMobilityOptions } from "../convex/providers/mobility/rapido";
import { scorePlan } from "../convex/lib/scoring/planScore";
import { getConfig } from "../convex/lib/config";
import { getMockPlaces } from "../convex/providers/mock/venues";
import { suggestTravelRoute } from "../convex/lib/scoring/travelModes";
import { getTripOverride, summarizeTrips } from "../convex/lib/scoring/selectedTrips";
import { computeRoadMatrix } from "../convex/providers/osrm/matrix";
import { estimateOuting, estimateTripFare, sumFares, tripExclusion } from "../convex/lib/scoring/tripBudget";
import { normalizePersonName, validateMeetupArea, validateTripLimits } from "../convex/lib/planningLimits";
import { resolveSearchForCategory } from "../convex/lib/categories";
import { shortestPathSearch } from "../src/lib/dijkstra";

describe("Planning limits and price estimates", () => {
  it("allows local plans outside Bengaluru, and rejects intercity or invalid locations", () => {
    const bengaluru = { lat: 12.9716, lng: 77.5946 };
    const mumbai = { lat: 19.076, lng: 72.8777 };
    const bandra = { lat: 19.0607, lng: 72.8362 };
    expect(() => validateMeetupArea([mumbai, bandra, undefined])).not.toThrow();
    expect(() => validateMeetupArea([bengaluru, mumbai])).toThrow(/same metro area/);
    expect(() => validateMeetupArea([mumbai, { lat: 28.6139, lng: 77.209 }])).toThrow(/same metro area/);
    expect(() => validateMeetupArea([mumbai, bandra], true)).toThrow(/sample uses Bengaluru/);
    expect(() => validateMeetupArea([bengaluru, { lat: NaN, lng: 77.59 }])).toThrow(/valid starting point/);
    expect(() => validateMeetupArea([mumbai, { lat: 19.45, lng: 72.8777 }, { lat: 18.695, lng: 72.8777 }]))
      .toThrow(/same metro area/);
  });

  it("trims names while preserving an optional name fallback and travel modes", () => {
    expect(normalizePersonName("  Aditi  ")).toBe("Aditi");
    expect(normalizePersonName("", "Friend 1")).toBe("Friend 1");
    expect(() => normalizePersonName(" ")).toThrow(/name/);
    expect(() => normalizePersonName("a".repeat(41))).toThrow(/name/);
    expect(() => validateTripLimits({ allowedModes: ["WALK", "DRIVE"], maxBudgetInr: 250 })).not.toThrow();
    expect(() => validateTripLimits({ allowedModes: [] })).toThrow();
  });

  it("searches using the entered place and biases only toward an available group origin", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ places: [] }));
    try {
      const mumbai = { lat: 19.076, lng: 72.8777 };
      await searchStartingPoints("test-key", "Bandra Fort Mumbai");
      await searchStartingPoints("test-key", "Carter Road", mumbai);
      const request = (index: number) => JSON.parse(String(fetch.mock.calls[index][1]?.body));
      expect(request(0)).toMatchObject({ textQuery: "Bandra Fort Mumbai" });
      expect(request(0)).not.toHaveProperty("locationBias");
      expect(request(1)).toMatchObject({ locationBias: { circle: {
        center: { latitude: mumbai.lat, longitude: mumbai.lng },
      } } });
      expect(resolveSearchForCategory("badminton")).toEqual({ textQuery: "badminton court" });
      expect(resolveSearchForCategory("custom", "karaoke")).toEqual({ textQuery: "karaoke" });
    } finally {
      fetch.mockRestore();
    }
  });

  it("rejects over-budget, slow, or excluded modes and handles unknown fares", () => {
    const limits = { allowedModes: ["DRIVE", "WALK"], maxMinutes: 30, maxBudgetInr: 200 };
    expect(tripExclusion("DRIVE", 700, { min: 140, max: 201 }, limits)).toBe("Over budget");
    expect(tripExclusion("WALK", 899, { min: 0, max: 0 }, limits)).toBeUndefined();
    expect(tripExclusion("WALK", 900, { min: 0, max: 0 }, limits)).toBe("Walk must be under 15 min");
    expect(tripExclusion("BICYCLE", 500, { min: 0, max: 0 }, limits)).toBe("Mode off");
    expect(tripExclusion("BICYCLE", 500, { min: 0, max: 0 })).toBe("Mode off");
    expect(tripExclusion("DRIVE", 1800, { min: 140, max: 200 }, limits)).toBeUndefined();
    expect(estimateTripFare({ travelMode: "TRANSIT", durationSeconds: 1200, provider: "google" })).toBeUndefined();
    const bikeTaxi = estimateTripFare({ travelMode: "TWO_WHEELER", distanceMeters: 4500, durationSeconds: 900 });
    expect(bikeTaxi?.min).toBeGreaterThan(0);
    expect(tripExclusion("TWO_WHEELER", 900, bikeTaxi, { maxBudgetInr: 80 })).toBe("Over budget");
    expect(sumFares([{ min: 10, max: 20 }, undefined])).toBeUndefined();
    expect(estimateOuting({ min: 10, max: 20 }, { min: 100, max: 200 }, "cafe", 2)).toEqual({ min: 210, max: 420 });
    expect(estimateOuting({ min: 10, max: 20 }, { min: 100, max: 200 }, "movie_theater", 2)).toBeUndefined();
  });
});

describe("Dijkstra example", () => {
  it("settles the lower cumulative cost path and handles an unreachable venue", () => {
    expect(shortestPathSearch([[0, 1, 10], [0, 2, 2], [2, 1, 3]], 3, 0, 1))
      .toEqual({ visited: [0, 2, 1], path: [0, 2, 1], cost: 5 });
    expect(shortestPathSearch([[0, 1, 2]], 3, 0, 2).path).toEqual([]);
  });
});

describe("Road matrix fallback", () => {
  it("preserves per-mode durations and skips missing routes", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      code: "Ok", durations: [[660.2, null]], distances: [[2200, null]],
    }));
    try {
      const trips = await computeRoadMatrix("https://routing.example", {
        origins: [{ key: "origin", lat: 13, lng: 77 }],
        destinations: [{ key: "a", lat: 13.1, lng: 77.1 }, { key: "b", lat: 13.2, lng: 77.2 }],
        travelMode: "BICYCLE",
      });
      expect(fetch.mock.calls[0]?.[0]).toContain("/routed-bike/table/v1/driving/");
      expect(trips).toMatchObject([{ destinationKey: "a", provider: "osrm", travelMode: "BICYCLE", durationSeconds: 660 }]);
    } finally {
      fetch.mockRestore();
    }
  });
});

describe("Selected travel modes", () => {
  it("uses saved choices to update group travel and ignores stale mode values", () => {
    const trip = {
      primaryTravelMode: "BICYCLE",
      selectedTravelMode: "DRIVE",
      travelComparison: { modes: [{ mode: "DRIVE", durationSec: 660, source: "mock" }] },
    };
    const chosen = getTripOverride(trip);
    expect(chosen?.mode).toBe("DRIVE");
    expect(summarizeTrips([36, 11, 22, chosen!.durationSec / 60])).toEqual({ longest: 36, total: 80, gap: 25 });
    expect(getTripOverride({ ...trip, selectedTravelMode: "TRANSIT" })).toBeUndefined();
  });
});

describe("Google Places normalization", () => {
  it("normalizes a Places API place object", () => {
    const fetchedAt = 1_700_000_000_000;
    const result = normalizePlace(
      {
        id: "places/ChIJtest",
        displayName: { text: "Third Wave Coffee" },
        formattedAddress: "Indiranagar, Bengaluru",
        location: { latitude: 12.9784, longitude: 77.6408 },
        rating: 4.5,
        userRatingCount: 2100,
        priceLevel: "PRICE_LEVEL_MODERATE",
        currentOpeningHours: { openNow: true },
        types: ["cafe"],
        primaryType: "cafe",
        googleMapsUri: "https://maps.google.com/",
      },
      fetchedAt,
    );
    expect(result).toMatchObject({
      provider: "google",
      providerPlaceId: "ChIJtest",
      name: "Third Wave Coffee",
      lat: 12.9784,
      lng: 77.6408,
      rating: 4.5,
      openNow: true,
      sourceFetchedAt: fetchedAt,
    });
  });

  it("returns null when required fields missing", () => {
    expect(normalizePlace({}, Date.now())).toBeNull();
  });
});

describe("Google Routes matrix normalization", () => {
  it("reads fractional Google durations and ignores unavailable transit cells", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json([
      { status: {}, condition: "ROUTE_EXISTS", duration: "603.5s" },
      { destinationIndex: 1, status: {}, condition: "ROUTE_NOT_FOUND" },
      { destinationIndex: 2, status: { code: 3 }, duration: "0s" },
    ]));
    try {
      const result = await computeRouteMatrix("placeholder", {
        origins: [{ lat: 13, lng: 77, key: "p1" }],
        destinations: ["v1", "v2", "v3"].map((key) => ({ lat: 13, lng: 78, key })),
        travelMode: "TRANSIT",
      });
      expect(result.routes.map((route) => [route.destinationKey, route.durationSeconds])).toEqual([["v1", 604]]);
      expect(result.failedCount).toBe(2);
    } finally {
      fetch.mockRestore();
    }
  });

  it("pickPrimaryRoute prefers transit when requested", () => {
    const routes: NormalizedRoute[] = [
      {
        provider: "google",
        originKey: "p1",
        destinationKey: "v1",
        travelMode: "DRIVE",
        durationSeconds: 1200,
        distanceMeters: 8000,
        sourceFetchedAt: Date.now(),
      },
      {
        provider: "google",
        originKey: "p1",
        destinationKey: "v1",
        travelMode: "TRANSIT",
        durationSeconds: 1500,
        distanceMeters: 9000,
        sourceFetchedAt: Date.now(),
      },
    ];
    const picked = pickPrimaryRoute(routes, "p1", "v1", true);
    expect(picked?.travelMode).toBe("TRANSIT");
  });
});

describe("Fare estimate fallback", () => {
  it("returns a range not a single fake fare", () => {
    const fare = estimateFare({
      distanceMeters: 8000,
      durationSeconds: 1800,
      mode: "bike_taxi",
    });
    expect(fare.fareType).toBe("estimated");
    expect(fare.fareMaxInr).toBeGreaterThan(fare.fareMinInr);
    expect(fare.note).toContain("Confirm");
  });

  it("uses centralized formula constants", () => {
    expect(FARE_FORMULAS.cab.baseInr).toBeGreaterThan(0);
  });
});

describe("Uber deep link", () => {
  it("builds official deeplink when client id exists", () => {
    const url = buildUberDeepLink("test-client-id", {
      origin: { lat: 12.97, lng: 77.59 },
      destination: { lat: 12.93, lng: 77.62 },
      destinationLabel: "Koramangala",
      durationSeconds: 1200,
      distanceMeters: 7000,
      travelMode: "DRIVE",
    });
    expect(url).toContain("m.uber.com");
    expect(url).toContain("test-client-id");
  });

  it("returns undefined without client id", () => {
    expect(
      buildUberDeepLink("", {
        origin: { lat: 1, lng: 2 },
        destination: { lat: 3, lng: 4 },
        durationSeconds: 100,
        distanceMeters: 1000,
        travelMode: "DRIVE",
      }),
    ).toBeUndefined();
  });
});

describe("Ola adapter without credentials", () => {
  it("shows estimated fare and no booking url", () => {
    const opts = buildOlaMobilityOptions(
      {
        useMockProviderData: false,
        allowHeuristicRouteFallback: false,
        enableExperimentalMixedMode: false,
        routingProvider: "google",
        googleMapsServerKey: "",
        openRouteServiceApiKey: "",
        osrmRoutingBaseUrl: "",
        uberClientId: "",
        uberServerToken: "",
        uberEnableLiveEstimates: false,
        olaApiBaseUrl: "",
        olaAppToken: "",
        olaPartnerToken: "",
        olaDeeplinkTemplate: "",
        olaEnableLiveEstimates: false,
        rapidoApiBaseUrl: "",
        rapidoPartnerToken: "",
        rapidoDeeplinkTemplate: "",
        rapidoEnableLiveEstimates: false,
      },
      {
        origin: { lat: 12.97, lng: 77.59 },
        destination: { lat: 12.93, lng: 77.62 },
        durationSeconds: 1200,
        distanceMeters: 7000,
        travelMode: "DRIVE",
      },
    );
    expect(opts[0].fareType).toBe("estimated");
    expect(opts[0].bookingUrl).toBeUndefined();
    expect(opts[0].note).toContain("partner");
  });
});

describe("Rapido adapter without credentials", () => {
  it("shows estimated fare and no booking url", () => {
    const opts = buildRapidoMobilityOptions(
      {
        useMockProviderData: false,
        allowHeuristicRouteFallback: false,
        enableExperimentalMixedMode: false,
        routingProvider: "google",
        googleMapsServerKey: "",
        openRouteServiceApiKey: "",
        osrmRoutingBaseUrl: "",
        uberClientId: "",
        uberServerToken: "",
        uberEnableLiveEstimates: false,
        olaApiBaseUrl: "",
        olaAppToken: "",
        olaPartnerToken: "",
        olaDeeplinkTemplate: "",
        olaEnableLiveEstimates: false,
        rapidoApiBaseUrl: "",
        rapidoPartnerToken: "",
        rapidoDeeplinkTemplate: "",
        rapidoEnableLiveEstimates: false,
      },
      {
        origin: { lat: 12.97, lng: 77.59 },
        destination: { lat: 12.93, lng: 77.62 },
        durationSeconds: 1200,
        distanceMeters: 7000,
        travelMode: "DRIVE",
      },
    );
    expect(opts[0].fareType).toBe("estimated");
    expect(opts[0].bookingUrl).toBeUndefined();
  });
});

describe("Scoring engine", () => {
  const routes = [
    {
      durationMinutes: 30,
      distanceMeters: 8000,
      fareMinInr: 120,
      fareMaxInr: 160,
      walkingMinutes: 5,
      transfers: 1,
      usesTransit: true,
      dataSource: "live" as const,
    },
    {
      durationMinutes: 45,
      distanceMeters: 12000,
      fareMinInr: 150,
      fareMaxInr: 200,
      walkingMinutes: 8,
      transfers: 0,
      usesTransit: false,
      dataSource: "live" as const,
    },
  ];

  const venue = {
    name: "Test Cafe",
    rating: 4.5,
    userRatingCount: 500,
    priceLevel: "PRICE_LEVEL_MODERATE",
    openNow: true,
  };

  it("ranks balanced preset lower score for faster combined time", () => {
    const fast = scorePlan(
      [
        { ...routes[0], durationMinutes: 20 },
        { ...routes[1], durationMinutes: 25 },
      ],
      venue,
      "balanced",
    );
    const slow = scorePlan(routes, venue, "balanced");
    expect(fast.planScore).toBeLessThan(slow.planScore);
  });

  it("fairest penalizes imbalance", () => {
    const fair = scorePlan(
      [
        { ...routes[0], durationMinutes: 35 },
        { ...routes[1], durationMinutes: 38 },
      ],
      venue,
      "fairest",
    );
    const unfair = scorePlan(routes, venue, "fairest");
    expect(fair.planScore).toBeLessThan(unfair.planScore);
  });

  it("cheapest prefers lower fares", () => {
    const cheap = scorePlan(
      routes.map((r) => ({ ...r, fareMinInr: 50, fareMaxInr: 70 })),
      venue,
      "cheapest",
    );
    const pricey = scorePlan(routes, venue, "cheapest");
    expect(cheap.planScore).toBeLessThan(pricey.planScore);
  });

  it("handles missing rating without crashing", () => {
    const result = scorePlan(routes, { name: "Unknown" }, "balanced");
    expect(result.breakdown.missingDataPenalty).toBeGreaterThan(0);
    expect(Number.isFinite(result.planScore)).toBe(true);
  });
});

describe("Mock mode", () => {
  it("returns mock places tagged with google provider shape", () => {
    const places = getMockPlaces("movie_theater");
    expect(places.length).toBeGreaterThan(0);
    expect(places[0].provider).toBe("google");
    expect(places[0].providerPlaceId.startsWith("mock-")).toBe(true);
  });
});

describe("Production config defaults", () => {
  const env = process.env;

  beforeEach(() => {
    process.env = { ...env };
    delete process.env.USE_MOCK_PROVIDER_DATA;
    delete process.env.ALLOW_HEURISTIC_ROUTE_FALLBACK;
  });

  afterEach(() => {
    process.env = env;
  });

  it("rejects mock and heuristic fallback by default", () => {
    const config = getConfig();
    expect(config.useMockProviderData).toBe(false);
    expect(config.allowHeuristicRouteFallback).toBe(false);
  });
});

describe("Uber mobility options", () => {
  it("labels fare as estimated by default", () => {
    const opts = buildUberMobilityOptions(
      {
        useMockProviderData: false,
        allowHeuristicRouteFallback: false,
        enableExperimentalMixedMode: false,
        routingProvider: "google",
        googleMapsServerKey: "",
        openRouteServiceApiKey: "",
        osrmRoutingBaseUrl: "",
        uberClientId: "cid",
        uberServerToken: "",
        uberEnableLiveEstimates: false,
        olaApiBaseUrl: "",
        olaAppToken: "",
        olaPartnerToken: "",
        olaDeeplinkTemplate: "",
        olaEnableLiveEstimates: false,
        rapidoApiBaseUrl: "",
        rapidoPartnerToken: "",
        rapidoDeeplinkTemplate: "",
        rapidoEnableLiveEstimates: false,
      },
      {
        origin: { lat: 12.97, lng: 77.59 },
        destination: { lat: 12.93, lng: 77.62 },
        durationSeconds: 1200,
        distanceMeters: 7000,
        travelMode: "DRIVE",
      },
    );
    expect(opts[0].fareType).toBe("estimated");
    expect(opts[0].note).toContain("Confirm");
  });
});

describe("Route matrix candidate shortlist", () => {
  const origins = [
    { lat: 12.9716, lng: 77.5946 },
    { lat: 12.9352, lng: 77.6245 },
  ];

  function mockPlaces(count: number): NormalizedPlace[] {
    return Array.from({ length: count }, (_, i) => ({
      provider: "google" as const,
      providerPlaceId: `place-${i}`,
      name: `Venue ${i}`,
      types: ["restaurant"],
      lat: 12.97 + i * 0.002,
      lng: 77.59 + i * 0.002,
      sourceFetchedAt: Date.now(),
    }));
  }

  it("limits routed candidates to 16 for 2 participants", () => {
    expect(getRoutedCandidateLimit(2)).toBe(16);
    const shortlist = pruneCandidates(origins, mockPlaces(60), getRoutedCandidateLimit(2));
    expect(shortlist).toHaveLength(16);
    expect(origins.length * shortlist.length).toBe(32);
  });

  it("keeps matrix elements within API cap for 2 × 60 → 16 shortlist", () => {
    const participantCount = 2;
    const limit = getRoutedCandidateLimit(participantCount);
    const shortlist = pruneCandidates(origins, mockPlaces(60), limit);
    const matrixElements = participantCount * shortlist.length;
    expect(matrixElements).toBe(32);
    expect(matrixElements).toBeLessThanOrEqual(MAX_MATRIX_ELEMENTS);
  });

  it("prunes farthest venues first by centroid distance", () => {
    const center = { lat: 12.9716, lng: 77.5946 };
    const near: NormalizedPlace = {
      provider: "google",
      providerPlaceId: "near",
      name: "Near",
      types: ["restaurant"],
      lat: center.lat + 0.01,
      lng: center.lng + 0.01,
      sourceFetchedAt: Date.now(),
    };
    const far: NormalizedPlace = {
      provider: "google",
      providerPlaceId: "far",
      name: "Far",
      types: ["restaurant"],
      lat: center.lat + 0.5,
      lng: center.lng + 0.5,
      sourceFetchedAt: Date.now(),
    };
    const shortlist = pruneCandidates([center], [far, near], 1);
    expect(shortlist[0].providerPlaceId).toBe("near");
    expect(distanceKm(center.lat, center.lng, near.lat, near.lng)).toBeLessThan(
      distanceKm(center.lat, center.lng, far.lat, far.lng),
    );
  });

  it("does not exceed safe limit for many participants", () => {
    const participants = 20;
    const limit = getRoutedCandidateLimit(participants);
    expect(limit).toBe(5);
    expect(participants * limit).toBeLessThanOrEqual(100);
  });
});

describe("Travel mode suggestions", () => {
  function route(
    travelMode: NormalizedRoute["travelMode"],
    minutes: number,
    provider: NormalizedRoute["provider"] = "google",
  ): NormalizedRoute {
    return {
      originKey: "person",
      destinationKey: "venue",
      travelMode,
      durationSeconds: minutes * 60,
      distanceMeters: 1000,
      sourceFetchedAt: 0,
      provider,
    };
  }

  it("keeps a preferred mode within five minutes and suggests a quicker mode beyond that", () => {
    const metro = route("TRANSIT", 12);
    const localCar = route("DRIVE", 17);
    expect(suggestTravelRoute([metro, localCar], "DRIVE")).toBe(localCar);
    expect(suggestTravelRoute([metro, route("DRIVE", 18)], "DRIVE")).toBe(metro);
    expect(suggestTravelRoute([route("WALK", 14), route("DRIVE", 12)], "WALK")?.travelMode).toBe("WALK");
    expect(suggestTravelRoute([route("WALK", 15), route("DRIVE", 12)], "WALK")?.travelMode).toBe("DRIVE");
  });

  it("excludes long walks and legacy cycling even if no other route is available", () => {
    const walk = route("WALK", 30);
    const cycle = route("BICYCLE", 47);
    const metro = route("TRANSIT", 50);
    expect(suggestTravelRoute([walk, cycle, metro], "WALK")).toBe(metro);
    expect(suggestTravelRoute([walk, cycle], "WALK")).toBeNull();
    expect(suggestTravelRoute([], "DRIVE")).toBeNull();
  });

  it("uses a provider route when a mock alternative looks faster", () => {
    const metro = route("TRANSIT", 24);
    expect(suggestTravelRoute([metro, route("DRIVE", 4, "mock")], "DRIVE")).toBe(metro);
  });

  it("suggests a route when the preferred mode has no estimate", () => {
    const car = route("DRIVE", 20);
    expect(suggestTravelRoute([car], "TRANSIT")).toBe(car);
  });

  it("suggests a short walk when another mode only saves a few minutes", () => {
    const bike = route("TWO_WHEELER", 5);
    expect(suggestTravelRoute([bike, route("WALK", 8)])?.travelMode).toBe("WALK");
    expect(suggestTravelRoute([bike, route("WALK", 9)])).toBe(bike);
    expect(suggestTravelRoute([bike, route("WALK", 8)], "TWO_WHEELER")).toBe(bike);
  });

  it("pickExactModeRoute does not substitute another mode", async () => {
    const { pickExactModeRoute } = await import(
      "../convex/providers/google/routes"
    );
    const routes = [
      {
        provider: "google" as const,
        originKey: "p1",
        destinationKey: "v1",
        travelMode: "DRIVE" as const,
        durationSeconds: 900,
        distanceMeters: 5000,
        sourceFetchedAt: Date.now(),
      },
    ];
    expect(pickExactModeRoute(routes, "p1", "v1", "TRANSIT")).toBeNull();
    expect(pickExactModeRoute(routes, "p1", "v1", "DRIVE")?.travelMode).toBe(
      "DRIVE",
    );
  });
});

describe("Polyline encode/decode roundtrip", () => {
  it("roundtrips a short path", async () => {
    const { encodePolyline, decodePolyline } = await import(
      "../convex/lib/polyline"
    );
    const path = [
      { lat: 12.97, lng: 77.59 },
      { lat: 12.98, lng: 77.6 },
    ];
    const decoded = decodePolyline(encodePolyline(path));
    expect(decoded).toHaveLength(2);
    expect(decoded[0].lat).toBeCloseTo(12.97, 4);
    expect(decoded[1].lng).toBeCloseTo(77.6, 4);
  });
});

describe("Group travel ranking", () => {
  it("does not recommend extra travel for somebody when nobody benefits", async () => {
    const { rankMeetingVenues } = await import(
      "../convex/lib/scoring/groupTravelRank"
    );
    const venues = [
      {
        venue: { id: "A" },
        routes: [
          { participantId: "p1", durationMinutes: 40 },
          { participantId: "p2", durationMinutes: 20 },
        ],
      },
      {
        venue: { id: "B" },
        routes: [
          { participantId: "p1", durationMinutes: 30 },
          { participantId: "p2", durationMinutes: 28 },
        ],
      },
      {
        venue: { id: "C" },
        routes: [
          { participantId: "p1", durationMinutes: 30 },
          { participantId: "p2", durationMinutes: 25 },
        ],
      },
    ];
    const { ranked, excludedUnavailable } = rankMeetingVenues(
      venues,
      3,
    );
    expect(excludedUnavailable).toBe(0);
    expect(ranked.map((r) => r.venue.id)).toEqual(["C", "B", "A"]);
    expect(ranked[0].maxIndividualTravelMinutes).toBe(30);
    expect(ranked[0].combinedTravelMinutes).toBe(55);
  });

  it("prefers a smaller commute gap when the longest trip and group time stay reasonable", async () => {
    const { rankMeetingVenues } = await import("../convex/lib/scoring/groupTravelRank");
    const { ranked } = rankMeetingVenues([
      { venue: "uneven", minutes: [37, 21, 22, 3] },
      { venue: "balanced", minutes: [34, 23, 20, 18] },
      { venue: "equal but slow", minutes: [70, 70, 70, 70] },
      { venue: "nearby alternative", minutes: [38, 25, 17, 31] },
    ].map(({ venue, minutes }) => ({
      venue,
      routes: minutes.map((durationMinutes, index) => ({ participantId: String(index), durationMinutes })),
    })));
    expect(ranked).toHaveLength(4);
    expect(ranked[0].venue).toBe("balanced");
    expect(ranked[0].travelGapMinutes).toBe(16);
    expect(ranked.at(-1)?.venue).toBe("equal but slow");
  });

  it("distinguishes equally fast venues by the extra time imposed on each person", async () => {
    const { rankMeetingVenues } = await import("../convex/lib/scoring/groupTravelRank");
    const { ranked } = rankMeetingVenues([
      { venue: "larger sacrifice", minutes: [35, 25, 20] },
      { venue: "smaller sacrifice", minutes: [35, 20, 25] },
      { venue: "quick for two, slow for one", minutes: [24, 10, 50] },
    ].map(({ venue, minutes }) => ({
      venue,
      routes: minutes.map((durationMinutes, index) => ({
        participantId: String(index),
        durationMinutes,
      })),
    })));
    expect(ranked.slice(0, 2).map((item) => item.combinedTravelMinutes)).toEqual([80, 80]);
    expect(ranked.slice(0, 2).map((item) => item.maxExtraTravelMinutes)).toEqual([11, 15]);
    expect(ranked[0].venue).toBe("smaller sacrifice");
  });

  it("shows alternatives that shorten individual trips when the shortlist has limited slots", async () => {
    const { rankMeetingVenues } = await import("../convex/lib/scoring/groupTravelRank");
    const { ranked } = rankMeetingVenues([
      { venue: "recommendation", minutes: [20, 20] },
      { venue: "similar", minutes: [21, 21] },
      { venue: "shorter for first person", minutes: [10, 30] },
      { venue: "shorter for second person", minutes: [32, 11] },
    ].map(({ venue, minutes }) => ({
      venue,
      routes: minutes.map((durationMinutes, index) => ({
        participantId: String(index),
        durationMinutes,
      })),
    })), 3);
    expect(ranked.map((item) => item.venue)).toEqual([
      "recommendation",
      "shorter for first person",
      "shorter for second person",
    ]);
  });

  it("excludes venues with any missing/unavailable route", async () => {
    const { rankMeetingVenues } = await import(
      "../convex/lib/scoring/groupTravelRank"
    );
    const { ranked, excludedUnavailable } = rankMeetingVenues(
      [
        {
          venue: { id: "ok" },
          routes: [
            { participantId: "p1", durationMinutes: 20 },
            { participantId: "p2", durationMinutes: 22 },
          ],
        },
        {
          venue: { id: "broken" },
          routes: [
            { participantId: "p1", durationMinutes: 15 },
            { participantId: "p2", durationMinutes: 999, unavailable: true },
          ],
        },
      ],
      3,
    );
    expect(excludedUnavailable).toBe(1);
    expect(ranked).toHaveLength(1);
    expect(ranked[0].venue.id).toBe("ok");
    expect(ranked[0].maxExtraTravelMinutes).toBe(0);
  });
});

describe("openrouteservice matrix helpers", () => {
  it("maps travel modes to ORS profiles", async () => {
    const { ORS_PROFILES, ORS_MATRIX_MODES } = await import(
      "../convex/providers/openrouteservice/matrix"
    );
    expect(ORS_PROFILES.DRIVE).toBe("driving-car");
    expect(ORS_PROFILES.WALK).toBe("foot-walking");
    expect(ORS_PROFILES.BICYCLE).toBe("cycling-regular");
    expect(ORS_MATRIX_MODES).toEqual(["DRIVE", "WALK"]);
  });

  it("exposes verified demo restaurants and sample friends", async () => {
    const {
      getDemoRestaurants,
      SAMPLE_DINNER_FRIENDS,
      BENGALURU_LANDMARKS,
    } = await import("../convex/lib/bengaluruDemo");
    expect(getDemoRestaurants().length).toBeGreaterThanOrEqual(5);
    expect(SAMPLE_DINNER_FRIENDS).toHaveLength(4);
    expect(BENGALURU_LANDMARKS.length).toBeGreaterThanOrEqual(6);
  });
});

describe("Preset re-score without refetch", () => {
  it("changes score when preset changes on same route data", () => {
    const routes = [
      {
        durationMinutes: 30,
        distanceMeters: 8000,
        fareMinInr: 200,
        fareMaxInr: 250,
        walkingMinutes: 2,
        transfers: 0,
        usesTransit: false,
        dataSource: "live" as const,
      },
      {
        durationMinutes: 32,
        distanceMeters: 8200,
        fareMinInr: 210,
        fareMaxInr: 260,
        walkingMinutes: 2,
        transfers: 0,
        usesTransit: false,
        dataSource: "live" as const,
      },
    ];
    const venue = { name: "V", rating: 4, userRatingCount: 100 };
    const balanced = scorePlan(routes, venue, "balanced");
    const cheapest = scorePlan(routes, venue, "cheapest");
    expect(balanced.planScore).not.toBe(cheapest.planScore);
  });
});
