// app/lib/venue-market-distance.ts
// Pure, client-safe & Node ESM unit-test friendly helper for computing
// distance-from-market and family commute friction for performance venues.

export type SubMarketRegion =
  | "Fredericksburg"
  | "Stafford"
  | "Spotsylvania"
  | "King George"
  | "Culpeper / West"
  | "South / Caroline"
  | "NoVA / North";

export interface ZipGeoPoint {
  zip: string;
  label: string;
  region: SubMarketRegion;
  lat: number;
  lng: number;
}

export interface HouseholdZipCount {
  zip: string;
  count: number;
}

export interface RegionCommuteStat {
  region: SubMarketRegion;
  householdCount: number;
  sharePct: number;
  avgRoadMiles: number;
  avgDriveMinutes: number;
}

export type MarketFitTier =
  | "Core Market"
  | "Good Access"
  | "Split Market"
  | "High Friction";

export interface VenueMarketProximity {
  hasCoordinates: boolean;
  matchedLabel: string | null;
  distanceFromCentroidMiles: number;
  avgRoadMiles: number;
  avgDriveMinutes: number;
  medianDriveMinutes: number;
  pctWithin20Min: number;
  pctWithin30Min: number;
  pctOver35Min: number;
  fitScore: number;
  fitTier: MarketFitTier;
  matchedHouseholds: number;
  regionBreakdown: RegionCommuteStat[];
  frictionWarning: string | null;
}

export interface MarketCentroidSummary {
  lat: number;
  lng: number;
  totalHouseholds: number;
  matchedHouseholds: number;
  regionShares: { region: SubMarketRegion; count: number; sharePct: number }[];
}

export const VA_ZIP_CENTROIDS: Record<string, ZipGeoPoint> = {
  // Fredericksburg
  "22401": { zip: "22401", label: "Downtown Fredericksburg", region: "Fredericksburg", lat: 38.3032, lng: -77.4605 },
  "22407": { zip: "22407", label: "Fredericksburg (Rt 3 / Chancellor)", region: "Fredericksburg", lat: 38.2685, lng: -77.5522 },
  "22408": { zip: "22408", label: "Fredericksburg (Massaponax)", region: "Fredericksburg", lat: 38.2345, lng: -77.4418 },

  // Stafford
  "22405": { zip: "22405", label: "Stafford (Falmouth / Ferry Farm)", region: "Stafford", lat: 38.332, lng: -77.392 },
  "22406": { zip: "22406", label: "South Stafford / Hartwood", region: "Stafford", lat: 38.382, lng: -77.523 },
  "22554": { zip: "22554", label: "Stafford / Garrisonville", region: "Stafford", lat: 38.445, lng: -77.41 },
  "22556": { zip: "22556", label: "North Stafford (West)", region: "Stafford", lat: 38.481, lng: -77.495 },

  // Spotsylvania
  "22551": { zip: "22551", label: "Spotsylvania Courthouse", region: "Spotsylvania", lat: 38.181, lng: -77.571 },
  "22553": { zip: "22553", label: "Spotsylvania West", region: "Spotsylvania", lat: 38.221, lng: -77.674 },
  "22534": { zip: "22534", label: "Partlow", region: "Spotsylvania", lat: 38.075, lng: -77.648 },

  // King George
  "22485": { zip: "22485", label: "King George", region: "King George", lat: 38.269, lng: -77.181 },
  "22448": { zip: "22448", label: "Dahlgren", region: "King George", lat: 38.331, lng: -77.046 },
  "22443": { zip: "22443", label: "Colonial Beach", region: "King George", lat: 38.254, lng: -76.968 },

  // Culpeper / West (Orange / Fauquier / Locust Grove)
  "22701": { zip: "22701", label: "Culpeper", region: "Culpeper / West", lat: 38.473, lng: -77.996 },
  "22712": { zip: "22712", label: "Bealeton", region: "Culpeper / West", lat: 38.583, lng: -77.772 },
  "22508": { zip: "22508", label: "Locust Grove", region: "Culpeper / West", lat: 38.348, lng: -77.752 },
  "22960": { zip: "22960", label: "Orange", region: "Culpeper / West", lat: 38.245, lng: -78.111 },
  "22567": { zip: "22567", label: "Unionville", region: "Culpeper / West", lat: 38.268, lng: -77.951 },
  "22737": { zip: "22737", label: "Rixeyville", region: "Culpeper / West", lat: 38.575, lng: -77.971 },
  "22724": { zip: "22724", label: "Jeffersonton", region: "Culpeper / West", lat: 38.651, lng: -77.934 },
  "20186": { zip: "20186", label: "Warrenton", region: "Culpeper / West", lat: 38.713, lng: -77.795 },

  // South / Caroline / Louisa / Hanover
  "22546": { zip: "22546", label: "Ruther Glen", region: "South / Caroline", lat: 37.943, lng: -77.479 },
  "22580": { zip: "22580", label: "Woodford", region: "South / Caroline", lat: 38.065, lng: -77.495 },
  "22427": { zip: "22427", label: "Bowling Green", region: "South / Caroline", lat: 38.049, lng: -77.347 },
  "22514": { zip: "22514", label: "Milford", region: "South / Caroline", lat: 38.015, lng: -77.382 },
  "22535": { zip: "22535", label: "Port Royal", region: "South / Caroline", lat: 38.17, lng: -77.191 },
  "23024": { zip: "23024", label: "Bumpass", region: "South / Caroline", lat: 37.968, lng: -77.734 },
  "23059": { zip: "23059", label: "Glen Allen", region: "South / Caroline", lat: 37.665, lng: -77.506 },
  "23005": { zip: "23005", label: "Ashland", region: "South / Caroline", lat: 37.759, lng: -77.48 },

  // NoVA / North
  "22134": { zip: "22134", label: "Quantico", region: "NoVA / North", lat: 38.522, lng: -77.291 },
  "22025": { zip: "22025", label: "Dumfries", region: "NoVA / North", lat: 38.567, lng: -77.328 },
  "22026": { zip: "22026", label: "Dumfries / Montclair", region: "NoVA / North", lat: 38.579, lng: -77.317 },
  "22191": { zip: "22191", label: "Woodbridge", region: "NoVA / North", lat: 38.658, lng: -77.25 },
  "22192": { zip: "22192", label: "Woodbridge / Lake Ridge", region: "NoVA / North", lat: 38.685, lng: -77.313 },
  "22193": { zip: "22193", label: "Dale City", region: "NoVA / North", lat: 38.647, lng: -77.349 },
  "22152": { zip: "22152", label: "Springfield", region: "NoVA / North", lat: 38.769, lng: -77.241 },
  "22153": { zip: "22153", label: "Springfield South", region: "NoVA / North", lat: 38.744, lng: -77.232 },
  "22015": { zip: "22015", label: "Burke", region: "NoVA / North", lat: 38.786, lng: -77.272 },
  "22060": { zip: "22060", label: "Fort Belvoir", region: "NoVA / North", lat: 38.707, lng: -77.145 },
  "22079": { zip: "22079", label: "Lorton", region: "NoVA / North", lat: 38.704, lng: -77.228 },
};

interface KnownVenueCoords {
  match: RegExp;
  label: string;
  lat: number;
  lng: number;
}

const KNOWN_VENUE_COORDS: KnownVenueCoords[] = [
  { match: /spotsylvania high school/i, label: "Spotsylvania HS (Courthouse Rd)", lat: 38.1743, lng: -77.5997 },
  { match: /spotsylvania middle school/i, label: "Spotsylvania MS (Courthouse Rd)", lat: 38.2023, lng: -77.5844 },
  { match: /chancellor high school/i, label: "Chancellor HS (Harrison Rd)", lat: 38.2827, lng: -77.5295 },
  { match: /north stafford high school/i, label: "North Stafford HS (Garrisonville)", lat: 38.4728, lng: -77.4488 },
  { match: /king george high school/i, label: "King George HS (Foxes Way)", lat: 38.2684, lng: -77.1981 },
  { match: /fredericksburg academy/i, label: "Fredericksburg Academy (Massaponax)", lat: 38.2414, lng: -77.4486 },
  { match: /grace church of fredericksburg/i, label: "Grace Church (Heatherstone Dr)", lat: 38.2772, lng: -77.5094 },
  { match: /river of life/i, label: "River of Life (Harrison Rd)", lat: 38.2737, lng: -77.5042 },
  { match: /new life community church.*stafford|1449 courthouse/i, label: "New Life Church (Stafford)", lat: 38.4234, lng: -77.4192 },
  { match: /new life community church/i, label: "New Life Church (Lindbergh Dr)", lat: 38.2478, lng: -77.5416 },
  { match: /river club church/i, label: "River Club Church (Tidewater Trl)", lat: 38.2508, lng: -77.4272 },
  { match: /hope presbyterian/i, label: "Hope Presbyterian (Leavells Rd)", lat: 38.2439, lng: -77.515 },
  { match: /kingdom baptist/i, label: "Kingdom Baptist HQ (Plank Rd)", lat: 38.2932, lng: -77.557 },
  { match: /chancellor baptist/i, label: "Chancellor Baptist (Gordon Rd)", lat: 38.2923, lng: -77.5453 },
  { match: /highway assembly/i, label: "Highway Assembly (Rt 1)", lat: 38.2814, lng: -77.475 },
  { match: /hartwood elementary/i, label: "Hartwood Elementary (Stafford)", lat: 38.4046, lng: -77.554 },
  { match: /rockhill elementary/i, label: "Rockhill Elementary (North Stafford)", lat: 38.481, lng: -77.495 },
  { match: /south stafford christian/i, label: "South Stafford Christian", lat: 38.352, lng: -77.456 },
  { match: /culpeper/i, label: "Culpeper County HS", lat: 38.473, lng: -77.996 },
];

export const PROSPECTIVE_VENUE_PRESETS: { label: string; zip: string }[] = [
  { label: "Fredericksburg (Rt 3)", zip: "22407" },
  { label: "Stafford (Garrisonville)", zip: "22554" },
  { label: "Spotsylvania HS", zip: "22551" },
  { label: "King George HS", zip: "22485" },
  { label: "Culpeper HS", zip: "22701" },
];

export function normalizeZip5(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = String(raw).match(/\b(\d{5})\b/);
  return m ? m[1] : null;
}

/** Great-circle distance in statute miles. */
export function haversineMiles(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 3958.7613;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Converts straight-line miles to estimated Virginia suburban/corridor road miles
 * and drive time in minutes (accounting for 1.28x road winding + ~36 mph effective
 * suburban/arterial speed + 4 min start/parking overhead).
 */
export function estimateDriveFromStraightMiles(straightMiles: number): {
  roadMiles: number;
  driveMinutes: number;
} {
  const roadMiles = Math.max(0.5, straightMiles * 1.28);
  const effectiveMph = roadMiles > 18 ? 40 : roadMiles > 8 ? 35 : 28;
  const driveMinutes = Math.max(4, Math.round((roadMiles / effectiveMph) * 60 + 4));
  return {
    roadMiles: Math.round(roadMiles * 10) / 10,
    driveMinutes,
  };
}

export function resolveVenueCoordinates(venue: {
  name: string;
  address?: string | null;
}): { lat: number; lng: number; label: string } | null {
  const combined = `${venue.name || ""} ${venue.address || ""}`;
  for (const known of KNOWN_VENUE_COORDS) {
    if (known.match.test(combined)) {
      return { lat: known.lat, lng: known.lng, label: known.label };
    }
  }

  const zip5 = normalizeZip5(venue.address) || normalizeZip5(venue.name);
  if (zip5 && VA_ZIP_CENTROIDS[zip5]) {
    const pt = VA_ZIP_CENTROIDS[zip5];
    return { lat: pt.lat, lng: pt.lng, label: `${pt.label} (${pt.zip})` };
  }

  const lower = combined.toLowerCase();
  if (lower.includes("king george")) {
    const pt = VA_ZIP_CENTROIDS["22485"];
    return { lat: pt.lat, lng: pt.lng, label: pt.label };
  }
  if (lower.includes("spotsylvania")) {
    const pt = VA_ZIP_CENTROIDS["22551"];
    return { lat: pt.lat, lng: pt.lng, label: pt.label };
  }
  if (lower.includes("stafford") || lower.includes("garrisonville")) {
    const pt = VA_ZIP_CENTROIDS["22554"];
    return { lat: pt.lat, lng: pt.lng, label: pt.label };
  }
  if (lower.includes("fredericksburg") || lower.includes("chancellor") || lower.includes("sylvania heights")) {
    const pt = VA_ZIP_CENTROIDS["22407"];
    return { lat: pt.lat, lng: pt.lng, label: pt.label };
  }

  return null;
}

export function computeMarketCentroid(
  zipCounts: HouseholdZipCount[]
): MarketCentroidSummary {
  let totalHouseholds = 0;
  let matchedHouseholds = 0;
  let sumLat = 0;
  let sumLng = 0;
  const regionMap = new Map<SubMarketRegion, number>();

  for (const entry of zipCounts) {
    const count = Math.max(0, Number(entry.count) || 0);
    if (count === 0) continue;
    totalHouseholds += count;
    const zip5 = normalizeZip5(entry.zip);
    if (!zip5) continue;
    const pt = VA_ZIP_CENTROIDS[zip5];
    if (!pt) continue;

    matchedHouseholds += count;
    sumLat += pt.lat * count;
    sumLng += pt.lng * count;
    regionMap.set(pt.region, (regionMap.get(pt.region) || 0) + count);
  }

  const lat = matchedHouseholds > 0 ? sumLat / matchedHouseholds : 38.3032;
  const lng = matchedHouseholds > 0 ? sumLng / matchedHouseholds : -77.4605;

  const regionShares = Array.from(regionMap.entries())
    .map(([region, count]) => ({
      region,
      count,
      sharePct: matchedHouseholds > 0 ? Math.round((count / matchedHouseholds) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    lat,
    lng,
    totalHouseholds,
    matchedHouseholds,
    regionShares,
  };
}

export function evaluatePointMarketProximity(
  point: { lat: number; lng: number; label: string } | null,
  zipCounts: HouseholdZipCount[],
  centroid?: MarketCentroidSummary
): VenueMarketProximity {
  const effectiveCentroid = centroid ?? computeMarketCentroid(zipCounts);

  if (!point || effectiveCentroid.matchedHouseholds === 0) {
    return {
      hasCoordinates: false,
      matchedLabel: null,
      distanceFromCentroidMiles: 0,
      avgRoadMiles: 0,
      avgDriveMinutes: 0,
      medianDriveMinutes: 0,
      pctWithin20Min: 0,
      pctWithin30Min: 0,
      pctOver35Min: 0,
      fitScore: 0,
      fitTier: "Good Access",
      matchedHouseholds: effectiveCentroid.matchedHouseholds,
      regionBreakdown: [],
      frictionWarning: null,
    };
  }

  const straightToCentroid = haversineMiles(
    point.lat,
    point.lng,
    effectiveCentroid.lat,
    effectiveCentroid.lng
  );
  const { roadMiles: distanceFromCentroidMiles } =
    estimateDriveFromStraightMiles(straightToCentroid);

  let totalMatched = 0;
  let weightedRoadMiles = 0;
  let weightedDriveMinutes = 0;
  let within20 = 0;
  let within30 = 0;
  let over35 = 0;

  const driveDistribution: { minutes: number; count: number }[] = [];
  const regionAcc = new Map<
    SubMarketRegion,
    { count: number; sumMiles: number; sumMinutes: number }
  >();

  for (const entry of zipCounts) {
    const count = Math.max(0, Number(entry.count) || 0);
    if (count === 0) continue;
    const zip5 = normalizeZip5(entry.zip);
    if (!zip5) continue;
    const pt = VA_ZIP_CENTROIDS[zip5];
    if (!pt) continue;

    const straight = haversineMiles(point.lat, point.lng, pt.lat, pt.lng);
    const { roadMiles, driveMinutes } = estimateDriveFromStraightMiles(straight);

    totalMatched += count;
    weightedRoadMiles += roadMiles * count;
    weightedDriveMinutes += driveMinutes * count;
    if (driveMinutes <= 20) within20 += count;
    if (driveMinutes <= 30) within30 += count;
    if (driveMinutes >= 35) over35 += count;

    driveDistribution.push({ minutes: driveMinutes, count });

    const cur = regionAcc.get(pt.region) || { count: 0, sumMiles: 0, sumMinutes: 0 };
    cur.count += count;
    cur.sumMiles += roadMiles * count;
    cur.sumMinutes += driveMinutes * count;
    regionAcc.set(pt.region, cur);
  }

  driveDistribution.sort((a, b) => a.minutes - b.minutes);
  let medianDriveMinutes = 0;
  const half = totalMatched / 2;
  let running = 0;
  for (const bucket of driveDistribution) {
    running += bucket.count;
    if (running >= half) {
      medianDriveMinutes = bucket.minutes;
      break;
    }
  }

  const avgRoadMiles = Math.round((weightedRoadMiles / totalMatched) * 10) / 10;
  const avgDriveMinutes = Math.round(weightedDriveMinutes / totalMatched);
  const pctWithin20Min = Math.round((within20 / totalMatched) * 100);
  const pctWithin30Min = Math.round((within30 / totalMatched) * 100);
  const pctOver35Min = Math.round((over35 / totalMatched) * 100);

  const regionBreakdown: RegionCommuteStat[] = Array.from(regionAcc.entries())
    .map(([region, acc]) => ({
      region,
      householdCount: acc.count,
      sharePct: Math.round((acc.count / totalMatched) * 100),
      avgRoadMiles: Math.round((acc.sumMiles / acc.count) * 10) / 10,
      avgDriveMinutes: Math.round(acc.sumMinutes / acc.count),
    }))
    .sort((a, b) => b.householdCount - a.householdCount);

  // Detect major sub-market friction (any region >= 15% of families averaging >= 32 min)
  const worstMajorRegion = regionBreakdown
    .filter((r) => r.sharePct >= 15 && r.avgDriveMinutes >= 32)
    .sort((a, b) => b.avgDriveMinutes - a.avgDriveMinutes)[0];

  let frictionWarning: string | null = null;
  if (avgDriveMinutes >= 38) {
    frictionWarning = `Out-of-market location: average family drive is ~${avgDriveMinutes} min (${pctOver35Min}% drive 35+ min).`;
  } else if (worstMajorRegion) {
    frictionWarning = `${worstMajorRegion.region} families (${worstMajorRegion.sharePct}% of base) face a ~${worstMajorRegion.avgDriveMinutes} min drive.`;
  }

  // Fit score 0–100 based on avg drive time & % of families facing 35+ min
  const rawScore = Math.round(
    100 - Math.max(0, avgDriveMinutes - 12) * 2.1 - pctOver35Min * 0.35
  );
  const fitScore = Math.max(5, Math.min(99, rawScore));

  let fitTier: MarketFitTier;
  if (avgDriveMinutes <= 23 && pctOver35Min <= 15) {
    fitTier = "Core Market";
  } else if (avgDriveMinutes <= 28 && pctOver35Min <= 30) {
    fitTier = "Good Access";
  } else if (avgDriveMinutes <= 36) {
    fitTier = "Split Market";
  } else {
    fitTier = "High Friction";
  }

  return {
    hasCoordinates: true,
    matchedLabel: point.label,
    distanceFromCentroidMiles,
    avgRoadMiles,
    avgDriveMinutes,
    medianDriveMinutes,
    pctWithin20Min,
    pctWithin30Min,
    pctOver35Min,
    fitScore,
    fitTier,
    matchedHouseholds: totalMatched,
    regionBreakdown,
    frictionWarning,
  };
}

export function evaluateVenueMarketProximity(
  venue: { name: string; address?: string | null },
  zipCounts: HouseholdZipCount[],
  centroid?: MarketCentroidSummary
): VenueMarketProximity {
  const coords = resolveVenueCoordinates(venue);
  return evaluatePointMarketProximity(coords, zipCounts, centroid);
}

export function evaluateProspectiveZip(
  zipInput: string,
  zipCounts: HouseholdZipCount[],
  centroid?: MarketCentroidSummary
): VenueMarketProximity {
  const zip5 = normalizeZip5(zipInput);
  if (zip5 && VA_ZIP_CENTROIDS[zip5]) {
    const pt = VA_ZIP_CENTROIDS[zip5];
    return evaluatePointMarketProximity(
      { lat: pt.lat, lng: pt.lng, label: `${pt.label} (${pt.zip})` },
      zipCounts,
      centroid
    );
  }
  // Allow matching by city/venue name too (e.g. "Culpeper", "Spotsylvania HS")
  const byName = resolveVenueCoordinates({ name: zipInput, address: zipInput });
  return evaluatePointMarketProximity(byName, zipCounts, centroid);
}
