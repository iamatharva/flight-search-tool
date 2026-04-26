import dotenv from "dotenv";
dotenv.config();

import * as fs from "fs";

// ─── Config ────────────────────────────────────────────────────────────────

const CONFIG = {
  apiKey: process.env.SERPAPI_KEY ?? "",

  origins: ["AUS", "IAH", "HOU", "DFW", "DAL"],
  destinations: ["JFK", "LGA", "EWR", "DCA", "IAD", "BWI"],
  dates: ["2026-06-18", "2026-06-19", "2026-06-20", "2026-06-21"],

  passengers: {
    adults: 4,
    children: 1, // age 4 → Google Flights "children" (ages 2–11)
  },

  cabin: 1 as 1 | 2 | 3 | 4, // 1=Economy 2=PremiumEconomy 3=Business 4=First
  currency: "USD",
  delayMs: 300, // polite delay between requests
};

// ─── Types ──────────────────────────────────────────────────────────────────

interface Airport {
  name: string;
  id: string;
  time: string; // "YYYY-MM-DD HH:mm"
}

interface FlightSegment {
  departure_airport: Airport;
  arrival_airport: Airport;
  duration: number; // minutes
  airline: string;
  airline_logo?: string;
  flight_number: string;
  travel_class: string;
  extensions?: string[];
  often_delayed_by_over_30_min?: boolean;
  overnight?: boolean;
}

interface Layover {
  duration: number;
  name: string;
  id: string;
  overnight?: boolean;
}

interface RawFlightOffer {
  flights: FlightSegment[];
  layovers?: Layover[];
  total_duration: number;
  price: number;
  type: string;
  airline_logo?: string;
  carbon_emissions?: { this_flight: number; typical_for_this_route: number };
}

interface SerpApiResponse {
  error?: string;
  best_flights?: RawFlightOffer[];
  other_flights?: RawFlightOffer[];
  search_metadata?: { status: string };
}

interface FlightResult {
  date: string;
  origin: string;
  destination: string;
  airline: string;
  flightNumbers: string;
  departure: string;
  arrival: string;
  stops: number;
  stopAirports: string[];
  totalDuration: number; // minutes
  price: number;
  currency: string;
  cabin: string;
  baggageInfo: string[];
  isBestFlight: boolean;
  overnight: boolean;
  oftenDelayed: boolean;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const CABIN_LABELS: Record<number, string> = {
  1: "Economy",
  2: "Premium Economy",
  3: "Business",
  4: "First",
};

const AIRPORT_CITY: Record<string, string> = {
  AUS: "Austin",
  IAH: "Houston (Intercontinental)",
  HOU: "Houston (Hobby)",
  DFW: "Dallas/Fort Worth",
  DAL: "Dallas (Love Field)",
  JFK: "New York (JFK)",
  LGA: "New York (LaGuardia)",
  EWR: "Newark",
  DCA: "Washington (Reagan)",
  IAD: "Washington (Dulles)",
  BWI: "Baltimore/Washington",
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fmtDuration(mins: number): string {
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function fmtTime(datetime: string): string {
  return datetime?.split(" ")[1]?.slice(0, 5) ?? datetime;
}

function extractBaggage(segments: FlightSegment[]): string[] {
  const allExtensions = segments.flatMap((s) => s.extensions ?? []);
  return allExtensions.filter((e) =>
    /bag|baggage|checked|carry.?on/i.test(e)
  );
}

// ─── API Call ───────────────────────────────────────────────────────────────

async function fetchFlights(
  date: string
): Promise<{ results: FlightResult[]; creditsUsed: number }> {
  const params = new URLSearchParams({
    engine: "google_flights",
    api_key: CONFIG.apiKey,
    departure_id: CONFIG.origins.join(","),
    arrival_id: CONFIG.destinations.join(","),
    outbound_date: date,
    type: "2", // one-way
    adults: String(CONFIG.passengers.adults),
    travel_class: String(CONFIG.cabin),
    currency: CONFIG.currency,
    hl: "en",
    gl: "us",
    deep_search: "true",
    no_cache: "true",
  });

  if (CONFIG.passengers.children > 0) {
    params.set("children", String(CONFIG.passengers.children));
  }

  const url = `https://serpapi.com/search?${params.toString()}`;
  console.log(`  ↗  GET ${url.replace(CONFIG.apiKey, "***")}`);

  const response = await fetch(url);
  const data: SerpApiResponse = await response.json();

  if (data.error) {
    throw new Error(`SerpApi error: ${data.error}`);
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const parse = (offers: RawFlightOffer[], isBest: boolean): FlightResult[] =>
    offers.map((offer) => {
      const segs = offer.flights;
      const first = segs[0];
      const last = segs[segs.length - 1];
      const stopAirports = offer.layovers?.map((l) => l.id) ?? [];

      return {
        date,
        origin: first.departure_airport.id,
        destination: last.arrival_airport.id,
        airline: [...new Set(segs.map((s) => s.airline))].join(" / "),
        flightNumbers: segs.map((s) => s.flight_number).join(", "),
        departure: fmtTime(first.departure_airport.time),
        arrival: fmtTime(last.arrival_airport.time),
        stops: segs.length - 1,
        stopAirports,
        totalDuration: offer.total_duration,
        price: offer.price,
        currency: CONFIG.currency,
        cabin: first.travel_class ?? CABIN_LABELS[CONFIG.cabin],
        baggageInfo: extractBaggage(segs),
        isBestFlight: isBest,
        overnight: segs.some((s) => s.overnight === true),
        oftenDelayed: segs.some((s) => s.often_delayed_by_over_30_min === true),
      };
    });

  const results = [
    ...parse(data.best_flights ?? [], true),
    ...parse(data.other_flights ?? [], false),
  ];

  return { results, creditsUsed: 2 }; // deep_search costs 2 credits per call
}

// ─── Display ────────────────────────────────────────────────────────────────

function printResults(results: FlightResult[]): void {
  if (results.length === 0) {
    console.log("\n  No results found.");
    return;
  }

  const sorted = [...results].sort((a, b) => a.price - b.price);
  const minPrice = sorted[0].price;

  console.log(
    `\n${"─".repeat(100)}`
  );
  console.log(
    `  ${"DATE".padEnd(12)} ${"ROUTE".padEnd(12)} ${"AIRLINE".padEnd(28)} ${"DEP".padEnd(6)} ${"ARR".padEnd(6)} ${"DUR".padEnd(8)} ${"STOPS".padEnd(10)} ${"PRICE".padEnd(10)} BAGGAGE`
  );
  console.log(`${"─".repeat(100)}`);

  sorted.forEach((r) => {
    const tag = r.price === minPrice ? " ★" : "  ";
    const stops =
      r.stops === 0
        ? "Nonstop"
        : `${r.stops} stop (${r.stopAirports.join(",")})`;
    const baggage =
      r.baggageInfo.length > 0 ? r.baggageInfo[0].slice(0, 30) : "Check fees";
    const flags = [r.overnight ? "🌙" : "", r.oftenDelayed ? "⚠️" : ""]
      .filter(Boolean)
      .join(" ");

    console.log(
      `${tag} ${r.date.padEnd(12)} ${(r.origin + "→" + r.destination).padEnd(12)} ${r.airline.slice(0, 26).padEnd(28)} ${r.departure.padEnd(6)} ${r.arrival.padEnd(6)} ${fmtDuration(r.totalDuration).padEnd(8)} ${stops.padEnd(10)} ${"$" + r.price.toFixed(0).padEnd(9)} ${baggage} ${flags}`
    );
  });

  console.log(`${"─".repeat(100)}`);
  console.log(
    `  ★ Cheapest: $${minPrice.toFixed(0)} · ${sorted[0].airline} · ${sorted[0].origin}→${sorted[0].destination} on ${sorted[0].date}`
  );
}

function saveJson(results: FlightResult[]): void {
  const filename = `flight-results-${Date.now()}.json`;
  fs.writeFileSync(filename, JSON.stringify(results, null, 2));
  console.log(`\n  💾 Saved ${results.length} results to ${filename}`);
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  if (!CONFIG.apiKey) {
    console.error(
      "\n  ✖ SERPAPI_KEY not set. Run: export SERPAPI_KEY=your_key_here\n"
    );
    process.exit(1);
  }

  console.log("\n╔══════════════════════════════════════════════════╗");
  console.log("║        Google Flights Search via SerpApi         ║");
  console.log("╚══════════════════════════════════════════════════╝");
  console.log(`
  Origins      : ${CONFIG.origins.map((c) => `${c} (${AIRPORT_CITY[c] ?? c})`).join(", ")}
  Destinations : ${CONFIG.destinations.map((c) => `${c} (${AIRPORT_CITY[c] ?? c})`).join(", ")}
  Dates        : ${CONFIG.dates.join(", ")}
  Passengers   : ${CONFIG.passengers.adults} adults, ${CONFIG.passengers.children} child (age 4)
  Cabin        : ${CABIN_LABELS[CONFIG.cabin]}
  Deep search  : enabled (full Google Flights parity)
  API credits  : ~${CONFIG.dates.length * 2} (2 per date with deep_search)
  `);

  const allResults: FlightResult[] = [];
  let totalCredits = 0;

  for (const date of CONFIG.dates) {
    console.log(`\n[${date}] Searching...`);
    try {
      const { results, creditsUsed } = await fetchFlights(date);
      console.log(`  ✔ ${results.length} results`);
      allResults.push(...results);
      totalCredits += creditsUsed;
      if (CONFIG.dates.indexOf(date) < CONFIG.dates.length - 1) {
        await sleep(CONFIG.delayMs);
      }
    } catch (err) {
      console.error(`  ✖ Failed for ${date}: ${(err as Error).message}`);
    }
  }

  console.log(`\n  Total API credits used: ${totalCredits}`);
  printResults(allResults);

  if (allResults.length > 0) {
    saveJson(allResults);
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
