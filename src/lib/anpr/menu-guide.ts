import type { AppPermission } from "./auth-types";
import type { SocPrimaryTab } from "./soc-engine";

/** One plain sentence for each menu. Shown on the page itself and in the menu guide. */
export const MENU_HELP: Record<SocPrimaryTab, string> = {
  command:
    "The first screen to check: today's totals, the map of sites, live alerts and vehicle flow.",
  incidents: "Everything that needs attention. Open one to assign it, add notes and close it.",
  locations: "Compares your sites side by side: cameras working, vehicles, people and alerts.",
  sensors: "Gate, fire, smoke and motion sensors, with their last reading and any alarm.",
  timeline: "Every gate event in the order it happened. Search it by vehicle number.",
  operations: "Vehicles at the gates now: who came in, who left and who has stayed too long.",
  vehicles: "Look up one vehicle to see its visits, photos, videos and alerts.",
  visitors: "See who is coming, waiting and inside, and check visitors in and out.",
  registrations:
    "Approve contractors and employees before they come, and share the registration link.",
  kyc: "Record that an officer saw a visitor's ID. Only the last 4 characters are kept.",
  crowd: "Set people limits for areas, enter counts, and see where it is getting crowded.",
  analytics: "Charts of vehicle traffic, busy hours, vehicle types and reading accuracy.",
  heatmap: "Shows which days of the year were busy, from light to dark.",
  calendar: "Shows which hours of each weekday are busy.",
  reports: "Daily, weekly and vehicle reports to download.",
  facilities: "Add or edit your sites, put them on the map and choose their cameras.",
  master: "The lists the system uses: vehicles, gates, zones, departments and types.",
  rules: "The rules that raise alerts, such as overstay and restricted vehicles.",
  "all-sites": "Today at every site on one page: people, alerts, equipment, meals and ambulances.",
  safety: "Who is inside, in which area and until when. Answer the alerts of people who overstay.",
  areas: "Record who goes in and out of each area, and add the permits people need.",
  equipment: "What visitors brought in, what is still inside and what is missing.",
  compliance: "Safety rules that are not met right now, and which sites confirmed their rules.",
  ambulances: "Ambulances and fire vehicles on the way, inside and gone, with a chart.",
  canteen:
    "How many meals, teas and snacks the kitchen must make, for employees, visitors and contractors.",
  "security-checks": "Write down checks you asked an authority for, and their answers.",
  emergency: "Count everyone at the assembly point in an emergency or a drill.",
  "site-rules":
    "What each site asks on the form, its hours, approvals, areas and who is told of an overstay.",
};

export type ToolId =
  | "camera-wall"
  | "mobile-capture"
  | "recordings"
  | "camera-management"
  | "camera-health"
  | "barrier-gates"
  | "vehicle-registry"
  | "blacklist"
  | "cctv-playback"
  | "pipeline-controls"
  | "gateway-settings"
  | "operator-profile"
  | "staff"
  | "system-settings"
  | "security-audit";

/** Screens that are hidden from people whose role does not include this. */
export const TAB_NEEDS: Partial<Record<SocPrimaryTab, AppPermission>> = {
  incidents: "alerts:resolve",
  operations: "detections:verify",
  visitors: "visitors:view",
  kyc: "visitors:view",
  registrations: "registry:manage",
  reports: "reports:view",
  facilities: "cameras:manage",
  master: "settings:manage",
  rules: "settings:manage",
  "all-sites": "registry:manage",
  safety: "visitors:view",
  areas: "visitors:view",
  equipment: "visitors:view",
  compliance: "visitors:view",
  ambulances: "visitors:view",
  canteen: "visitors:view",
  "security-checks": "registry:manage",
  emergency: "visitors:view",
  "site-rules": "settings:manage",
};

export const TOOLS: Record<ToolId, { label: string; help: string; needs?: AppPermission }> = {
  "camera-wall": {
    label: "Live Monitoring",
    help: "All cameras on one screen. Cameras without a real stream show a simulated picture.",
    needs: "stream:view",
  },
  recordings: { label: "Recordings", help: "Saved video clips and photos, listed by vehicle." },
  "mobile-capture": {
    label: "Mobile Capture",
    help: "Use a phone camera at the gate to photograph a vehicle and read its number.",
    needs: "detections:verify",
  },
  "cctv-playback": {
    label: "CCTV Playback",
    help: "Watch earlier footage for a chosen camera and time.",
    needs: "playback:view",
  },
  "barrier-gates": {
    label: "Gate Operations",
    help: "Records gate open and close requests. No real barrier is connected yet.",
    needs: "gates:control",
  },
  "vehicle-registry": {
    label: "Vehicle Registry",
    help: "Add and edit the vehicles you know, with owner and category.",
    needs: "registry:view",
  },
  blacklist: {
    label: "Watchlist",
    help: "Vehicles that must be stopped. A match raises an alert at the gate.",
    needs: "blacklist:view",
  },
  "camera-management": {
    label: "Camera Management",
    help: "Add, edit, switch off or remove cameras.",
    needs: "cameras:manage",
  },
  "camera-health": {
    label: "Camera Health",
    help: "Shows which cameras are working, slow or offline.",
    needs: "cameras:health",
  },
  "gateway-settings": {
    label: "Google Sheets & Video",
    help: "Connect your Google Sheet as the database, and set the video address.",
    needs: "settings:manage",
  },
  "security-audit": {
    label: "Activity Log",
    help: "Who did what, and when.",
    needs: "audit:view",
  },
  "pipeline-controls": {
    label: "Number Plate Reading",
    help: "Set how strict the number plate reader is.",
    needs: "settings:manage",
  },
  staff: {
    label: "Staff",
    help: "Add staff, choose what each person may do, and switch people off.",
    needs: "settings:manage",
  },
  "operator-profile": {
    label: "Operator Profile",
    help: "Name and contact details of the person using this app.",
    needs: "settings:manage",
  },
  "system-settings": {
    label: "System Settings",
    help: "Site name, time zone, alert timings and other options.",
    needs: "settings:manage",
  },
};

export const ANALYZE_VIDEO = {
  label: "Analyze Video Clip",
  help: "Choose a video from this computer and read the number plates in it.",
};
