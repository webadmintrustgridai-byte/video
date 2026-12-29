// Joins the database scripts into docs/database/setup-all.sql, so there is one file to paste.
// Run after changing any of them: node scripts/build-database-setup.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const folder = path.resolve(import.meta.dirname, "../docs/database");
const read = (file) =>
  readFileSync(path.join(folder, file), "utf8").replaceAll("\r\n", "\n").trim();
const [base, ...rest] = readdirSync(path.join(folder, "migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => `migrations/${f}`);
const parts = [base, "shared-access.sql", ...rest].map(
  (file) => `-- >>>>>>>> ${file} <<<<<<<<\n${read(file)}\n`,
);
writeFileSync(
  path.join(folder, "setup-all.sql"),
  `-- Made by scripts/build-database-setup.mjs. Do not edit; change the files it is made from.\n-- Paste all of it into the Supabase SQL Editor and press Run. Safe to run again.\n\n${parts.join("\n")}`,
);
// The newest changes alone, for a project that was set up before. The parts hold their own begin and commit.
writeFileSync(
  path.join(folder, "update-now.sql"),
  `-- Made by scripts/build-database-setup.mjs. For a project that is already set up.\n-- Paste all of it into the Supabase SQL Editor and press Run. It deletes no records. Safe to run again.\n\n${["laptop-photo.sql", "migrations/008_locations_gates_cameras.sql", "migrations/009_sensor_messages.sql", "migrations/010_staff_visit_approvals.sql"].map((file) => `-- >>>>>>>> ${file} <<<<<<<<\n${read(file)}\n`).join("\n")}`,
);
