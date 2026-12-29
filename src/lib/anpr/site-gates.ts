import type { ManufacturingFacility } from "./facility-types";
import { rulesOf } from "./site-rules";

// Where a location is, its boundary, and its gates. Kept with the location's own rules. The part a
// visitor may see is copied to `rules.form.place`, which is all the public form receives.

export type Position = [latitude: number, longitude: number];

export interface SiteGate {
  id: string;
  name: string;
  /** Visitors may come in here. A back gate or a goods gate usually says no. */
  visitors: boolean;
  /** Vehicles can drive in here. */
  vehicles: boolean;
  /** For example: Opposite the bus stop, ask for reception. */
  directions: string;
  position?: Position;
}

export interface PublicPlace {
  address: string;
  position?: Position;
  gates: Array<Pick<SiteGate, "name" | "vehicles" | "directions" | "position">>;
  /** Digits only, with the country code. */
  whatsapp?: string;
}

/** Reads "12.9716, 80.2209" or a copied map link. Null when it is not a place on earth. */
export function readPosition(text: string): Position | null {
  const found =
    /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(text) ??
    /[?&](?:q|query|ll)=(-?\d{1,2}(?:\.\d+)?)(?:,|%2C)\s*(-?\d{1,3}(?:\.\d+)?)/i.exec(text) ??
    /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text);
  if (!found) return null;
  const [lat, lng] = [Number(found[1]), Number(found[2])];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

export const positionText = (p: Position | undefined | null) =>
  p ? `${p[0].toFixed(6)}, ${p[1].toFixed(6)}` : "";

export const mapLink = (p: Position) =>
  `https://www.google.com/maps/search/?api=1&query=${p[0]},${p[1]}`;

/** Digits with the country code, for a WhatsApp link. A 10-digit number is an Indian one. */
export function whatsappNumber(typed: string): string {
  const digits = typed.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : "";
}
export const whatsappLink = (number: string, text: string) =>
  `https://wa.me/${number}?text=${encodeURIComponent(text)}`;

export const gatesOf = (facility: Pick<ManufacturingFacility, "rules"> | null | undefined) =>
  facility?.rules?.gates ?? [];

const EARTH = 6_371_000;
const rad = (degrees: number) => (degrees * Math.PI) / 180;
/** The corners in metres from the first one, which is close enough for one site. */
export function inMetres(corners: readonly Position[], from = corners[0]): [number, number][] {
  if (!from) return [];
  return corners.map(([lat, lng]) => [
    rad(lng - from[1]) * Math.cos(rad(from[0])) * EARTH,
    rad(lat - from[0]) * EARTH,
  ]);
}
/** Square metres inside the boundary. */
export function areaOf(corners: readonly Position[]): number {
  const points = inMetres(corners);
  const twice = points.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length]!;
    return sum + x * nextY - nextX * y;
  }, 0);
  return Math.abs(twice) / 2;
}

/** The gates a visitor may use. With a vehicle, only those a vehicle fits through. */
export function visitorGates(place: PublicPlace | undefined, hasVehicle: boolean) {
  const gates = place?.gates ?? [];
  const fitting = gates.filter((g) => !hasVehicle || g.vehicles);
  return fitting.length > 0 ? fitting : gates;
}
export const gateNames = (place: PublicPlace | undefined, hasVehicle: boolean) =>
  visitorGates(place, hasVehicle)
    .map((g) => g.name)
    .join(" or ");

/** Keeps what visitors see the same as what was set up. Nothing changes for a site without either. */
export function withPublicPlace(facility: ManufacturingFacility): ManufacturingFacility {
  const gates = gatesOf(facility);
  const position: Position | undefined =
    facility.latitude !== null && facility.longitude !== null
      ? [facility.latitude, facility.longitude]
      : undefined;
  const whatsapp = whatsappNumber(facility.rules?.helpWhatsapp ?? "");
  if (gates.length === 0 && !position && !whatsapp && !facility.rules?.form?.place) return facility;
  const rules = rulesOf(facility);
  const place: PublicPlace = {
    address: [facility.address, facility.city].filter(Boolean).join(", "),
    ...(position ? { position } : {}),
    ...(whatsapp ? { whatsapp } : {}),
    gates: gates
      .filter((g) => g.visitors)
      .map(({ name, vehicles, directions, position: at }) => ({
        name,
        vehicles,
        directions,
        ...(at ? { position: at } : {}),
      })),
  };
  return { ...facility, rules: { ...rules, form: { ...rules.form, place } } };
}
