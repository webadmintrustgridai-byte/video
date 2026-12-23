import type { ManufacturingFacility } from "./facility-types";
import { INDIA_STATES } from "./india-map-data";

export const INDIA_VIEW = { width: 562, height: 628 };

/** Must stay in step with the projection used to build `india-map-data.ts`. */
export function projectIndia(latitude: number, longitude: number): { x: number; y: number } {
  return { x: (longitude - 67.5) * 0.93 * 20, y: (37.6 - latitude) * 20 };
}

/** City centres, so a site appears on the map before anyone enters exact coordinates. */
export const CITY_COORDINATES: Record<string, [latitude: number, longitude: number]> = {
  Agra: [27.18, 78.01],
  Ahmedabad: [23.02, 72.57],
  Amritsar: [31.63, 74.87],
  Aurangabad: [19.88, 75.34],
  Bengaluru: [12.97, 77.59],
  Bhopal: [23.26, 77.41],
  Bhubaneswar: [20.3, 85.82],
  Chandigarh: [30.73, 76.78],
  Chennai: [13.08, 80.27],
  Coimbatore: [11.02, 76.96],
  Dehradun: [30.32, 78.03],
  Delhi: [28.61, 77.21],
  Dindigul: [10.37, 77.98],
  Erode: [11.34, 77.72],
  Goa: [15.49, 73.83],
  Gurugram: [28.46, 77.03],
  Guwahati: [26.14, 91.74],
  Hosur: [12.74, 77.83],
  Hyderabad: [17.39, 78.49],
  Indore: [22.72, 75.86],
  Jaipur: [26.91, 75.79],
  Jamshedpur: [22.8, 86.2],
  Kanpur: [26.45, 80.33],
  Kochi: [9.93, 76.27],
  Kolkata: [22.57, 88.36],
  Kozhikode: [11.26, 75.78],
  Lucknow: [26.85, 80.95],
  Ludhiana: [30.9, 75.86],
  Madurai: [9.93, 78.12],
  Mangaluru: [12.91, 74.86],
  Mumbai: [19.08, 72.88],
  Mysuru: [12.3, 76.64],
  Nagpur: [21.15, 79.09],
  Nashik: [20.0, 73.79],
  Noida: [28.54, 77.39],
  Patna: [25.59, 85.14],
  Puducherry: [11.94, 79.81],
  Pune: [18.52, 73.86],
  Raipur: [21.25, 81.63],
  Rajkot: [22.3, 70.8],
  Ranchi: [23.34, 85.31],
  Salem: [11.66, 78.15],
  Srinagar: [34.08, 74.8],
  Surat: [21.17, 72.83],
  Thanjavur: [10.79, 79.14],
  Thiruvananthapuram: [8.52, 76.94],
  Thoothukudi: [8.76, 78.13],
  Tiruchirappalli: [10.79, 78.7],
  Tirunelveli: [8.71, 77.76],
  Tiruppur: [11.11, 77.34],
  Vadodara: [22.31, 73.18],
  Varanasi: [25.32, 82.97],
  Vellore: [12.92, 79.13],
  Vijayawada: [16.51, 80.65],
  Visakhapatnam: [17.69, 83.22],
};

const ALIASES: Record<string, string> = {
  bangalore: "Bengaluru",
  bombay: "Mumbai",
  calcutta: "Kolkata",
  cochin: "Kochi",
  gurgaon: "Gurugram",
  madras: "Chennai",
  mysore: "Mysuru",
  "new delhi": "Delhi",
  pondicherry: "Puducherry",
  trichy: "Tiruchirappalli",
  tuticorin: "Thoothukudi",
  vizag: "Visakhapatnam",
};

export function cityCoordinates(city: string): [number, number] | null {
  const key = city.trim().toLowerCase();
  const name =
    ALIASES[key] ?? Object.keys(CITY_COORDINATES).find((c) => c.toLowerCase() === key) ?? "";
  return CITY_COORDINATES[name] ?? null;
}

export interface MapPosition {
  latitude: number;
  longitude: number;
  /** True when only the city is known, so the pin marks the city and not the gate. */
  approximate: boolean;
}

export function facilityPosition(facility: ManufacturingFacility): MapPosition | null {
  if (facility.latitude !== null && facility.longitude !== null) {
    return { latitude: facility.latitude, longitude: facility.longitude, approximate: false };
  }
  const city = cityCoordinates(facility.city);
  return city ? { latitude: city[0], longitude: city[1], approximate: true } : null;
}

const rings = INDIA_STATES.map((state) => ({
  name: state.name,
  rings: state.path
    .split("M")
    .filter(Boolean)
    .map((ring) =>
      ring
        .replace("Z", "")
        .split("L")
        .map((p) => p.split(",").map(Number) as [number, number]),
    ),
}));

/** State under a map point, by the even-odd rule. */
export function stateAt(x: number, y: number): string | null {
  for (const state of rings) {
    let inside = false;
    for (const ring of state.rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i]!;
        const [xj, yj] = ring[j]!;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
    if (inside) return state.name;
  }
  return null;
}
