# MeetRoute

Group meetup planner with live venues from Google Places, commute comparison, and editable travel options.

**[Open the live demo](https://meetroute-groww-review.arth000.chatgpt.site/)**

## Stack

- **Frontend:** Next.js 15 (static export), hosted on ChatGPT Sites
- **Backend:** [Convex](https://convex.dev) — plans, participants, live recommendations, votes
- **Providers:** Google Places (New), Google Routes, Uber/Ola/Rapido adapters

## Local development

```bash
npm ci
npx convex login          # first time
npm run dev               # runs Next.js and Convex together
```

Open [http://localhost:3000](http://localhost:3000).

### Groww reviewer flow

1. **Try the 4-person demo** — four Bengaluru starts, sample estimates and optional tips on the results page.
2. **Enter locations myself** — 2+ people, modes, activity, date; finish solo.
3. **Invite friends** — invite link for editing; separate read-only results link.

The organizer flow ranks up to six venues using the longest commute, average commute, commute gap, and the most extra time any one person spends compared with their fastest trip among venues everyone can reach. **Compare all venues** shows each person's times and the group transport estimate across the shortlist.

**Compare modes** shows hired cab, public transport, short walks, and paid bike taxi. Standalone walking trips must be under 15 minutes. Cab and bike taxi ranges are estimates. Confirm bike taxi availability and the price in the ride app. A mode without routing data shows no estimate and doesn't qualify a venue.

Choose any combination of travel modes in **Travel options**. A route must fit the enabled modes and any one-way budget and trip-time limits. The budget uses the upper end of the fare estimate. Live plans support two to eight people in one metro area, with no two starting points more than 60 km apart. Search with the city name or place a pin. The built-in sample uses Bengaluru.

Select a mode to update the saved trip and group transport range, or use **Preview** to show several routes on the map. Google Routes and the configured OSRM service provide street traces where available. **How routes are found** animates Dijkstra on an example network. Venue details show ratings, reviews, and provider-listed price guides where available. An outing estimate combines transport and one meal per person when both ranges are known. Cinema results link to showtimes and ticket listings.

### Environment

Copy [`.env.example`](.env.example) to `.env.local`.

- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` — browser map / autocomplete
- `GOOGLE_MAPS_SERVER_KEY` — Convex Places + Routes (server-only)
- Optional `OPENROUTESERVICE_API_KEY` in Convex for openrouteservice routing.
- Optional `OSRM_ROUTING_BASE_URL` in Convex for cab and walking when Google Routes is unavailable. The server needs `/routed-car` and `/routed-foot`. OSRM estimates lack live traffic, bike taxi, and transit. Real starting points and venues still use Google Places.

```bash
npx convex env set USE_MOCK_PROVIDER_DATA true   # labeled mock only
```

## Testing

```bash
npm test
npm run lint
npm run build
npx convex dev --once
```

## Deploy

```bash
npx convex deploy          # deploy to your own production Convex project
npm run build              # export the frontend to out/
```

Set `NEXT_PUBLIC_CONVEX_URL` for the target backend before building. Serve the `out/` directory with a static host.

## Credits

This version builds on the [original MeetRoute repository](https://github.com/sanjikun106/app).

## License

MIT
