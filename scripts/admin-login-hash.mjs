// Makes the private ADMIN_LOGIN_HASH setting. It asks for the email and password, one per line,
// so that they are not kept in the terminal history. Keep the result out of the repository.
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";

import { hashLogin } from "../src/lib/admin-login.ts";

const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
console.error("Email, then password:");
const email = (await lines.next()).value;
const password = (await lines.next()).value;
if (!email || !password) throw new Error("Both are needed");
console.log(await hashLogin(email, password, randomBytes(16).toString("hex")));
process.exit(0);
