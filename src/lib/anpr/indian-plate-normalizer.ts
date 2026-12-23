import type { PlateNormalizationResult } from "./anpr-types";

// Official 2-letter state / union territory codes of India
export const INDIAN_STATE_CODES = new Set([
  "AN",
  "AP",
  "AR",
  "AS",
  "BR",
  "CH",
  "CG",
  "DD",
  "DL",
  "DN",
  "GA",
  "GJ",
  "HP",
  "HR",
  "JH",
  "JK",
  "KA",
  "KL",
  "LA",
  "LD",
  "MH",
  "ML",
  "MN",
  "MP",
  "MZ",
  "NL",
  "OD",
  "PB",
  "PY",
  "RJ",
  "SK",
  "TN",
  "TR",
  "TS",
  "UK",
  "UP",
  "WB",
]);

/**
 * Common OCR character confusion matrix for Indian license plates:
 * Letters and digits frequently swapped by noisy cameras, angled views or poor lighting.
 */
const DIGIT_TO_LETTER_MAP: Record<string, string> = {
  "0": "O",
  "1": "I",
  "2": "Z",
  "4": "A",
  "5": "S",
  "6": "G",
  "8": "B",
};

const LETTER_TO_DIGIT_MAP: Record<string, string> = {
  O: "0",
  D: "0",
  Q: "0",
  I: "1",
  L: "1",
  Z: "2",
  E: "3",
  A: "4",
  S: "5",
  G: "6",
  T: "7",
  B: "8",
};

/**
 * Cleans raw OCR string: removes special characters, non-alphanumerics, spaces, and normalizes to uppercase.
 */
export function cleanRawOcrText(raw: string): string {
  return (raw || "")
    .toUpperCase()
    .replace(/IND/g, "") // remove "IND" national prefix often embossed on HSRP plates
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Normalizes Indian Vehicle Registration Numbers.
 * Supports:
 *  1. Standard: e.g. TN 09 CK 1482, KA 03 MN 9091, DL 1C AA 1111, MH 12 QX 6077, HR 26 DQ 5551
 *  2. Bharat Series: e.g. 22 BH 1234 AA, 21 BH 9999 ZZ
 *  3. Short Series: e.g. UP 16 Z 9999, DL 4 C 1234
 *  4. Commercial / Electric variations: e.g. DL 01 EV 1234
 */
export function normalizeIndianPlateNumber(rawOcr: string): PlateNormalizationResult {
  const notes: string[] = [];
  const rawClean = cleanRawOcrText(rawOcr);

  if (!rawClean || rawClean.length < 5) {
    return {
      normalizedPlate: rawOcr.trim().toUpperCase(),
      rawOcrText: rawOcr,
      isValidIndianFormat: false,
      stateCode: null,
      rtoCode: null,
      series: null,
      uniqueNumber: null,
      formatType: "unknown",
      confidenceAdjustment: -20,
      notes: ["String too short to form a valid vehicle registration"],
    };
  }

  // Check 1: Bharat Series (BH) -> YY BH #### XX (e.g. 22BH1234AA)
  const bhMatch = rawClean.match(/^(\d{2})([A-Z]{2})(\d{4})([A-Z]{1,2})$/);
  if (bhMatch && bhMatch[2] === "BH") {
    const year = bhMatch[1]!;
    const code = bhMatch[2];
    const num = bhMatch[3]!;
    const letters = bhMatch[4]!;
    const formatted = `${year} ${code} ${num} ${letters}`;
    return {
      normalizedPlate: formatted,
      rawOcrText: rawOcr,
      isValidIndianFormat: true,
      stateCode: "BH",
      rtoCode: year,
      series: letters,
      uniqueNumber: num,
      formatType: "bharat_series",
      confidenceAdjustment: +5,
      notes: ["Detected Bharat Series (BH) Central All-India Registration"],
    };
  }

  // Check 2: Standard Indian Plate -> SS RR [L/LL/LLL] NNNN
  // Let's attempt positional ambiguity correction:
  // Position 0..1: State code (MUST be letters)
  let chars = rawClean.split("");
  let correctedStateLetters = false;

  if (chars[0] && DIGIT_TO_LETTER_MAP[chars[0]]) {
    const candidate = DIGIT_TO_LETTER_MAP[chars[0]]! + (chars[1] ?? "");
    if (INDIAN_STATE_CODES.has(candidate)) {
      chars[0] = DIGIT_TO_LETTER_MAP[chars[0]]!;
      correctedStateLetters = true;
    }
  }

  const rawState = (chars[0] ?? "") + (chars[1] ?? "");
  const stateCode = INDIAN_STATE_CODES.has(rawState) ? rawState : null;

  if (correctedStateLetters) {
    notes.push(`Disambiguated state letters to "${stateCode}"`);
  }

  // If we have a valid state code (e.g., TN, KA, MH, DL, etc.)
  if (stateCode) {
    const rest = chars.slice(2).join("");

    // Standard pattern: 1 or 2 RTO digits, 1 to 3 series letters, 1 to 4 digits
    // Example: 09CK1482 or 1CAA1111 or 3MN9091 or 12QX6077
    const standardMatch = rest.match(/^(\d{1,2})([A-Z]{1,3})(\d{1,4})$/);
    if (standardMatch) {
      const rto = standardMatch[1]!.padStart(2, "0");
      const series = standardMatch[2]!;
      const num = standardMatch[3]!.padStart(4, "0");
      const formatted = `${stateCode} ${rto} ${series} ${num}`;

      return {
        normalizedPlate: formatted,
        rawOcrText: rawOcr,
        isValidIndianFormat: true,
        stateCode,
        rtoCode: rto,
        series,
        uniqueNumber: num,
        formatType: series.includes("EV") ? "electric" : "standard",
        confidenceAdjustment: +8,
        notes: [...notes, "Matched standard Indian HSRP registration format"],
      };
    }

    // Attempt positional repair if OCR swapped digit/letter in RTO or unique digits
    // e.g., "TN O9 CK I482" -> "TN 09 CK 1482"
    let repairedRest = rest;
    // RTO positions (first 2 chars of rest should be digits)
    if (repairedRest.length >= 6) {
      const r0 = LETTER_TO_DIGIT_MAP[repairedRest[0] ?? ""] ?? repairedRest[0];
      const r1 = LETTER_TO_DIGIT_MAP[repairedRest[1] ?? ""] ?? repairedRest[1];
      const tail = repairedRest.slice(-4);
      // tail 4 digits
      const repairedTail = tail
        .split("")
        .map((c) => LETTER_TO_DIGIT_MAP[c] ?? c)
        .join("");

      const middleLetters = repairedRest.slice(2, -4);
      const testMatch = `${r0}${r1}${middleLetters}${repairedTail}`.match(
        /^(\d{2})([A-Z]{1,3})(\d{4})$/,
      );
      if (testMatch) {
        const rto = testMatch[1]!;
        const series = testMatch[2]!;
        const num = testMatch[3]!;
        const formatted = `${stateCode} ${rto} ${series} ${num}`;
        return {
          normalizedPlate: formatted,
          rawOcrText: rawOcr,
          isValidIndianFormat: true,
          stateCode,
          rtoCode: rto,
          series,
          uniqueNumber: num,
          formatType: "standard",
          confidenceAdjustment: +3,
          notes: [...notes, "Applied positional character disambiguation (O/0, I/1)"],
        };
      }
    }
  }

  // Fallback: Group into readable segments: SS RR XXX NNNN or spaced out
  const spaced = rawClean.replace(/^([A-Z]{2})(\d{1,2})([A-Z]+)(\d+)$/, "$1 $2 $3 $4");
  const isValid = INDIAN_STATE_CODES.has(rawClean.slice(0, 2)) && /\d{4}$/.test(rawClean);

  return {
    normalizedPlate: spaced || rawClean,
    rawOcrText: rawOcr,
    isValidIndianFormat: isValid,
    stateCode: INDIAN_STATE_CODES.has(rawClean.slice(0, 2)) ? rawClean.slice(0, 2) : null,
    rtoCode: null,
    series: null,
    uniqueNumber: rawClean.slice(-4),
    formatType: "unknown",
    confidenceAdjustment: isValid ? 0 : -10,
    notes: isValid
      ? ["Recognized Indian pattern with non-standard spacing"]
      : ["Non-standard format; operator review recommended"],
  };
}
