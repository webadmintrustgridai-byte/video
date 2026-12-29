/** Records loaded with docs/database/demo/seed-demo-data.sql, and everything at its sample sites. */
export const isSampleRecord = (...ids: string[]) =>
  ids.some((id) => /^(?:OVERSTAY-)?(?:DEMO-|de30da7a-)/i.test(id));
