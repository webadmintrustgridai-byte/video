/**
 * Checks the Admin login on the server, for use before a Google Sheet is connected. The private
 * setting ADMIN_LOGIN_HASH holds a scrambled copy of the email and password; the password itself
 * is not kept anywhere. `node scripts/admin-login-hash.mjs` makes a new one.
 */
const MAX_WRONG = 5;
const WAIT_MS = 15 * 60_000;
// Counted by each running server, so this slows guessing down but is not an exact limit.
const wrong = new Map<string, { count: number; until: number }>();

const answer = (status: number, error?: string) =>
  Response.json(error ? { error } : { ok: true }, {
    status,
    headers: { "cache-control": "no-store" },
  });

function setting(): string {
  if (!process.env["ADMIN_LOGIN_HASH"]) {
    try {
      process.loadEnvFile(".env"); // on a developer's own computer
    } catch {
      // Hosted: the setting comes from the host.
    }
  }
  return process.env["ADMIN_LOGIN_HASH"] ?? "";
}

/** `salt.hash`, both as hex. */
export async function hashLogin(email: string, password: string, salt: string): Promise<string> {
  const text = new TextEncoder();
  const login = text.encode(`${email.trim().toLowerCase()}\n${password}`);
  const key = await crypto.subtle.importKey("raw", login, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: text.encode(salt), iterations: 100_000 },
    key,
    256,
  );
  const hex = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${salt}.${hex}`;
}

function isSame(a: string, b: string): boolean {
  let different = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) different |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return different === 0;
}

export async function handleAdminLogin(request: Request): Promise<Response> {
  const saved = setting();
  if (!/^[0-9a-f]{32}\.[0-9a-f]{64}$/.test(saved)) return answer(503, "Admin login is not set up");
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const { email, password } = body ?? {};
  if (typeof email !== "string" || typeof password !== "string" || password.length > 200) {
    return answer(400, "Enter your email and password");
  }
  const from = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const now = Date.now();
  for (const [key, tries] of wrong) if (tries.until < now) wrong.delete(key);
  const tries = wrong.get(from) ?? { count: 0, until: now + WAIT_MS };
  if (tries.count >= MAX_WRONG) return answer(429, "Too many wrong tries. Wait 15 minutes");

  // Counted before the check, so many tries at once cannot slip past the limit.
  wrong.set(from, { ...tries, count: tries.count + 1 });
  if (!isSame(await hashLogin(email, password, saved.slice(0, 32)), saved)) {
    return answer(401, "The email or password is wrong");
  }
  wrong.delete(from);
  return answer(200);
}
