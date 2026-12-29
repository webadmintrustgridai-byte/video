import type { AppPermission } from "./auth-types";

/** Setup, Integration and the Control Room are one app, with the same sign-in and records. */
export const INTEGRATION_URL = "https://gatewatch-integration.vercel.app/";
/** Each part of it needs one of these. */
export const INTEGRATION_NEEDS: AppPermission[] = [
  "settings:manage",
  "cameras:manage",
  "stream:view",
];
export const COMMAND_CENTER_URL = "https://video-chi-ten.vercel.app/";
