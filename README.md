# Flight Search — SerpApi + Google Flights

Searches AUS/IAH/DFW → JFK/EWR/DCA/IAD across June 19–20 for
**4 adults + 1 child (age 4)**, Economy, USD.

Uses **1 API credit per date** (multi-airport in a single call) = 2 credits total.
Free SerpApi tier gives 250 credits/month.

## Setup

```bash
npm install
export SERPAPI_KEY=your_key_here   # get from serpapi.com/manage-api-key
```

## Run

```bash
npm run search
```

Output is printed to the console (sorted by price) and saved as
`flight-results-<timestamp>.json`.

## Customise

Edit `CONFIG` at the top of `src/search.ts`:

| Field | Default | Description |
|---|---|---|
| `origins` | AUS, IAH, DFW | Comma-separated IATA codes |
| `destinations` | JFK, EWR, DCA, IAD | Comma-separated IATA codes |
| `dates` | 2026-06-19, 2026-06-20 | One API call per date |
| `passengers.adults` | 4 | |
| `passengers.children` | 1 | Ages 2–11 |
| `cabin` | 1 (Economy) | 1–4 |
| `currency` | USD | |
| `delayMs` | 300 | Delay between date calls (ms) |

## Output JSON shape

```ts
interface FlightResult {
  date: string;
  origin: string;
  destination: string;
  airline: string;
  flightNumbers: string;
  departure: string;       // "HH:mm"
  arrival: string;         // "HH:mm"
  stops: number;
  stopAirports: string[];
  totalDuration: number;   // minutes
  price: number;           // total for all passengers
  currency: string;
  cabin: string;
  baggageInfo: string[];   // from Google Flights extensions
  isBestFlight: boolean;   // flagged "best" by Google
  overnight: boolean;
  oftenDelayed: boolean;
}
```
