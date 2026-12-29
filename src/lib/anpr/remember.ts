const MOST = 20_000;

/**
 * Remembers the answers of a slow time zone calculation. The screens ask for the local day of the
 * same records again after every change.
 */
export function remember<R>(work: (iso: string, timeZone: string) => R) {
  const answers = new Map<string, R>();
  return (iso: string, timeZone: string): R => {
    const key = `${timeZone}|${iso}`;
    const known = answers.get(key);
    if (known !== undefined) return known;
    const answer = work(iso, timeZone);
    if (answers.size >= MOST) answers.clear();
    answers.set(key, answer);
    return answer;
  };
}
