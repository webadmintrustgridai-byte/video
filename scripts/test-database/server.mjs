// A private copy of the shared database for testing, on this computer only.
// It runs the real script docs/database/setup-all.sql (tables, rules, functions) and answers
// the apps the way Supabase does. Nothing here ever reaches the live database.
//
//   npm install --no-save @electric-sql/pglite
//   node scripts/test-database/server.mjs            (add --no-demo for an empty database)
//
// It writes the test sign-ins to scripts/test-database/.sign-ins.json (git-ignored).
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { WebSocketServer } from "ws";

const here = import.meta.dirname;
const root = path.resolve(here, "../..");
const port = Number(process.env.TEST_DATABASE_PORT ?? 5490);
// PGLITE_FROM: another folder whose node_modules holds pglite.
const need = createRequire(path.join(process.env.PGLITE_FROM ?? root, "package.json"));
const load = (name) => import(pathToFileURL(need.resolve(name).replace(/\.cjs$/, ".js")).href);
const { PGlite } = await load("@electric-sql/pglite");
const { pg_trgm } = await load("@electric-sql/pglite/contrib/pg_trgm");
const { pgcrypto } = await load("@electric-sql/pglite/contrib/pgcrypto");

const db = new PGlite({ extensions: { pg_trgm, pgcrypto } });
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema storage; create publication supabase_realtime;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique,
  raw_user_meta_data jsonb default '{}');
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint,
  allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text,
  owner uuid, metadata jsonb, unique (bucket_id, name));
alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql immutable as
  $$ select (string_to_array(n, '/'))[1:array_length(string_to_array(n, '/'), 1) - 1] $$;
grant usage on schema auth, storage, public to anon, authenticated;
grant all on storage.objects, storage.buckets to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;`);
await db.exec(readFileSync(path.join(root, "docs/database/setup-all.sql"), "utf8"));

// ---- Test sign-ins -------------------------------------------------------------------------
const signInsFile = path.join(here, ".sign-ins.json");
const signIns = existsSync(signInsFile)
  ? JSON.parse(readFileSync(signInsFile, "utf8"))
  : ["admin", "supervisor", "guard", "guard2"].map((who) => ({
      who,
      email: `${who}@demo-data.test`,
      password: randomBytes(9).toString("base64url"),
    }));
writeFileSync(signInsFile, JSON.stringify(signIns, null, 2));
const ROLE = { admin: "admin", supervisor: "security_supervisor" };
const NAME = {
  admin: "Demo Admin",
  supervisor: "Demo Supervisor",
  guard: "Demo Guard",
  guard2: "Demo Guard Two",
};
const users = new Map();
for (const s of signIns) {
  const { rows } = await db.query("insert into auth.users (email) values ($1) returning id", [
    s.email,
  ]);
  users.set(s.email, { id: rows[0].id, email: s.email, password: s.password });
  await db.query(
    "update public.user_profiles set role = $2, is_active = true, full_name = $3 where user_id = $1",
    [rows[0].id, ROLE[s.who] ?? "security_operator", NAME[s.who]],
  );
}

// ---- Sample records ------------------------------------------------------------------------
if (!process.argv.includes("--no-demo")) {
  await db.exec(readFileSync(path.join(root, "docs/database/demo/seed-demo-data.sql"), "utf8"));
  await db.exec(readFileSync(path.join(root, "docs/database/demo/seed-demo-audit.sql"), "utf8"));
  // Here the sample company is the main one. In the live database it stands beside the real one.
  await db.exec(`insert into public.app_records (collection, id, data) select 'organizations', o.id,
    r.data || jsonb_build_object('id', o.id) from public.app_records r,
    (values ('00000000-0000-4000-8000-000000000001')) o (id) where r.collection = 'organizations'`);
  // The supervisor and first guard work at the first two sites, the second guard at the third.
  await db.query(`insert into public.user_locations (user_id, facility_id)
    select u.id, f.id from auth.users u join public.manufacturing_facilities f on true
    where (u.email like 'supervisor@%' and f.facility_id in ('DEMO-CHN', 'DEMO-CBE'))
       or (u.email like 'guard@%' and f.facility_id in ('DEMO-CHN', 'DEMO-CBE'))
       or (u.email like 'guard2@%' and f.facility_id = 'DEMO-HYD') on conflict do nothing`);
}

// ---- Tokens --------------------------------------------------------------------------------
const secret = randomBytes(32);
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const sign = (text) => createHmac("sha256", secret).update(text).digest("base64url");
const makeToken = (user) => {
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const text = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, email: user.email, role: "authenticated", aud: "authenticated", exp })}`;
  return `${text}.${sign(text)}`;
};
const claimsOf = (header = "") => {
  const [head, body, sig] = header.replace(/^Bearer /i, "").split(".");
  if (!sig || sign(`${head}.${body}`) !== sig) return { role: "anon" };
  const claims = JSON.parse(Buffer.from(body, "base64url"));
  return claims.exp * 1000 > Date.now() ? claims : { role: "anon" };
};
const publicUser = (u) => ({
  id: u.id,
  aud: "authenticated",
  role: "authenticated",
  email: u.email,
  app_metadata: { provider: "email" },
  user_metadata: {},
  identities: [],
  created_at: new Date().toISOString(),
});
const session = (u) => ({
  access_token: makeToken(u),
  token_type: "bearer",
  expires_in: 43200,
  expires_at: Math.floor(Date.now() / 1000) + 43200,
  refresh_token: Buffer.from(u.email).toString("base64url"),
  user: publicUser(u),
});

/** Runs as the person who asked, so the real access rules decide. */
const as = (claims, work) =>
  db.transaction(async (t) => {
    await t.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await t.exec(`set local role ${claims.role === "authenticated" ? "authenticated" : "anon"}`);
    return work(t);
  });

// ---- The part of the REST address language the apps use ------------------------------------
const q = (name) => `"${String(name).replace(/"/g, '""')}"`;
const OPS = {
  eq: "=",
  neq: "<>",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  like: "like",
  ilike: "ilike",
};
function condition(column, text, args) {
  const not = text.startsWith("not.");
  const [, op, value] = /^([a-z]+)\.([\s\S]*)$/.exec(not ? text.slice(4) : text) ?? [];
  const bind = (v) => `$${args.push(v)}`;
  let sql;
  if (op === "is") sql = `${q(column)} is ${/^(null|true|false)$/.exec(value)[0]}`;
  else if (op === "in") {
    const list = [...value.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)].map(
      (m) => m[1] ?? m[2],
    );
    sql = list.length ? `${q(column)}::text in (${list.map(bind)})` : "false";
  } else if (OPS[op])
    sql = `${q(column)} ${OPS[op]} ${bind(/like/.test(op) ? value.replace(/\*/g, "%") : value)}`;
  else throw Object.assign(new Error(`Not supported: ${text}`), { code: "PGRST100" });
  return not ? `not (${sql})` : sql;
}
function splitTop(text) {
  const parts = [];
  let depth = 0,
    from = 0;
  for (let i = 0; i <= text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if ((text[i] === "," && depth === 0) || i === text.length) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  return parts;
}
const NOT_FILTERS = ["select", "order", "limit", "offset", "on_conflict", "columns"];
function where(params, args) {
  const all = [];
  for (const [key, value] of params) {
    if (NOT_FILTERS.includes(key)) continue;
    if (key === "or" || key === "and") {
      all.push(
        `(${splitTop(value.slice(1, -1))
          .map((p) => {
            const dot = p.indexOf(".");
            return condition(p.slice(0, dot), p.slice(dot + 1), args);
          })
          .join(` ${key} `)})`,
      );
    } else all.push(condition(key, value, args));
  }
  return all.length ? ` where ${all.join(" and ")}` : "";
}
const columnsOf = (params) => {
  const picked = params.get("select");
  return !picked || picked === "*"
    ? "*"
    : picked
        .split(",")
        .map((c) => q(c.trim()))
        .join(",");
};

async function rest(req, url, body, claims) {
  const table = decodeURIComponent(url.pathname.split("/")[3]);
  const prefer = req.headers.prefer ?? "";
  const params = url.searchParams;
  if (table === "rpc") {
    const fn = url.pathname.split("/")[4];
    // Shows which screen removed something, to find removals nobody asked for.
    if (fn === "delete_app_record") {
      console.log(
        new Date().toISOString(),
        "removed",
        body.kind,
        body.record_id,
        req.headers.origin,
      );
    }
    const names = Object.keys(body ?? {});
    const values = names.map((n) =>
      body[n] !== null && typeof body[n] === "object" ? JSON.stringify(body[n]) : body[n],
    );
    const { rows } = await as(claims, (t) =>
      t.query(
        `select public.${q(fn)}(${names.map((n, i) => `${q(n)} => $${i + 1}`)}) as answer`,
        values,
      ),
    );
    return { status: 200, data: rows[0]?.answer === "" ? null : (rows[0]?.answer ?? null) };
  }
  const name = `public.${q(table)}`;
  const args = [];
  if (req.method === "GET" || req.method === "HEAD") {
    const filter = where(params, args);
    const order = (params.get("order") ?? "")
      .split(",")
      .filter(Boolean)
      .map((o) => {
        const [col, dir, nulls] = o.split(".");
        return `${q(col)} ${dir === "desc" ? "desc" : "asc"}${nulls === "nullslast" ? " nulls last" : ""}`;
      });
    // Like the real service, never more than 1,000 rows a time.
    const limit = Math.min(Number(params.get("limit") ?? 1000), 1000);
    const offset = Number(params.get("offset") ?? 0);
    return as(claims, async (t) => {
      const counted = /count=/.test(prefer)
        ? (await t.query(`select count(*)::int n from ${name}${filter}`, args)).rows[0].n
        : null;
      const rows =
        req.method === "HEAD"
          ? []
          : (
              await t.query(
                `select to_jsonb(r) j from (select ${columnsOf(params)} from ${name}${filter}${order.length ? ` order by ${order}` : ""} limit ${limit} offset ${offset}) r`,
                args,
              )
            ).rows.map((r) => r.j);
      return {
        status: 200,
        data: rows,
        range: `${rows.length ? `${offset}-${offset + rows.length - 1}` : "*"}/${counted ?? "*"}`,
      };
    });
  }
  const back = /return=representation/.test(prefer);
  let sql;
  if (req.method === "POST") {
    const list = Array.isArray(body) ? body : [body];
    const cols = [...new Set(list.flatMap((r) => Object.keys(r)))];
    args.push(JSON.stringify(list));
    sql = `insert into ${name} (${cols.map(q)}) select ${cols.map(q)} from jsonb_populate_recordset(null::${name}, $1::jsonb)`;
    const merge = /resolution=(merge|ignore)/.exec(prefer)?.[1];
    if (merge) {
      const keys = (params.get("on_conflict") ?? "id").split(",");
      const set = cols.filter((c) => !keys.includes(c)).map((c) => `${q(c)} = excluded.${q(c)}`);
      sql += ` on conflict (${keys.map(q)}) do ${merge === "ignore" || !set.length ? "nothing" : `update set ${set}`}`;
    }
  } else if (req.method === "PATCH") {
    const cols = Object.keys(body);
    args.push(JSON.stringify(body));
    sql = `update ${name} set ${cols.map((c) => `${q(c)} = (select x.${q(c)} from jsonb_populate_record(null::${name}, $1::jsonb) x)`)}${where(params, args)}`;
  } else sql = `delete from ${name}${where(params, args)}`;
  const rows = await as(
    claims,
    async (t) =>
      (
        await t.query(
          back
            ? `with w as (${sql} returning *) select to_jsonb(r) j from (select ${columnsOf(params)} from w) r`
            : sql,
          args,
        )
      ).rows,
  );
  return {
    status: req.method === "POST" ? 201 : back ? 200 : 204,
    data: back ? rows.map((r) => r.j) : null,
  };
}

// ---- Files ---------------------------------------------------------------------------------
const files = new Map();
async function storage(req, url, raw, claims) {
  const parts = decodeURIComponent(url.pathname).split("/").slice(4);
  const isSign = parts[0] === "sign";
  const [bucket, ...rest] =
    isSign || parts[0] === "public" || parts[0] === "authenticated" ? parts.slice(1) : parts;
  const place = `${bucket}/${rest.join("/")}`;
  if (req.method === "GET") {
    if (isSign && url.searchParams.get("token") !== sign(place))
      return { status: 400, data: { message: "Bad link" } };
    const file = files.get(place);
    return file
      ? { status: 200, raw: file.body, type: file.type }
      : { status: 404, data: { message: "Not found" } };
  }
  if (isSign) {
    const { rows } = await as(claims, (t) =>
      t.query("select 1 from storage.objects where bucket_id = $1 and name = $2", [
        bucket,
        rest.join("/"),
      ]),
    );
    if (!rows.length)
      return {
        status: 400,
        data: { statusCode: "404", error: "not_found", message: "Object not found" },
      };
    return { status: 200, data: { signedURL: `/object/sign/${place}?token=${sign(place)}` } };
  }
  await as(claims, (t) =>
    t.query(
      "insert into storage.objects (bucket_id, name, owner) values ($1, $2, auth.uid()) on conflict (bucket_id, name) do nothing",
      [bucket, rest.join("/")],
    ),
  );
  let content = raw,
    type = req.headers["content-type"] ?? "application/octet-stream";
  const boundary = /boundary=(.+)$/.exec(type)?.[1];
  if (boundary) {
    // The file is the last part of the form.
    const text = raw.toString("latin1");
    const part =
      text
        .split(`--${boundary}`)
        .filter((p) => /name=""|filename=/.test(p))
        .pop() ?? "";
    const cut = part.indexOf("\r\n\r\n");
    type = /content-type: ([^\r\n]+)/i.exec(part)?.[1] ?? "application/octet-stream";
    content = Buffer.from(part.slice(cut + 4, -2), "latin1");
  }
  files.set(place, { body: content, type });
  return { status: 200, data: { Key: place, Id: randomUUID() } };
}

// ---- Web server ----------------------------------------------------------------------------
const STATUS = { 42501: 403, 23505: 409, 23503: 409, "42P01": 404, 42883: 404 };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*, authorization",
    "access-control-allow-methods": "*",
    "access-control-expose-headers": "content-range",
  };
  if (req.method === "OPTIONS")
    return res
      .writeHead(204, {
        ...headers,
        "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
      })
      .end();
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks);
  const send = ({ status, data = null, range, raw: file, type }) => {
    res.writeHead(status, {
      ...headers,
      "content-type": type ?? "application/json",
      ...(range ? { "content-range": range } : {}),
    });
    res.end(file ?? (status === 204 || req.method === "HEAD" ? undefined : JSON.stringify(data)));
  };
  try {
    const claims = claimsOf(req.headers.authorization);
    if (url.pathname.startsWith("/storage/v1/object/"))
      return send(await storage(req, url, raw, claims));
    const body = raw.length ? JSON.parse(raw) : null;
    if (url.pathname.startsWith("/rest/v1/")) return send(await rest(req, url, body, claims));
    if (url.pathname === "/auth/v1/token") {
      const user =
        url.searchParams.get("grant_type") === "refresh_token"
          ? users.get(Buffer.from(body.refresh_token ?? "", "base64url").toString())
          : users.get(body.email);
      const good = user && (body.refresh_token || user.password === body.password);
      return send(
        good
          ? { status: 200, data: session(user) }
          : {
              status: 400,
              data: {
                code: 400,
                error_code: "invalid_credentials",
                msg: "Invalid login credentials",
              },
            },
      );
    }
    if (url.pathname === "/auth/v1/user") {
      const user = claims.email && users.get(claims.email);
      return send(
        user
          ? { status: 200, data: publicUser(user) }
          : { status: 401, data: { msg: "Not signed in" } },
      );
    }
    if (url.pathname === "/auth/v1/logout") return send({ status: 204 });
    send({ status: 404, data: { message: "Not part of the test database" } });
  } catch (error) {
    send({
      status: STATUS[error.code] ?? 400,
      data: {
        code: error.code ?? "XX000",
        message: error.message,
        details: error.detail ?? null,
        hint: null,
      },
    });
  }
});

// ---- Live updates --------------------------------------------------------------------------
await db.exec(`
create function public.test_changed() returns trigger language plpgsql security definer as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  perform pg_notify('changed', jsonb_build_object('table', tg_table_name, 'type', tg_op,
    'id', r -> 'id', 'collection', r -> 'collection')::text);
  return null;
end $$;
do $$ declare t text; begin
  for t in select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' loop
    execute format('create trigger zz_test_changed after insert or update or delete on public.%I for each row execute function public.test_changed()', t);
  end loop;
end $$;`);
const sockets = new Set();
const live = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) =>
  live.handleUpgrade(req, socket, head, (ws) => {
    const me = { ws, claims: { role: "anon" }, topics: new Map() };
    sockets.add(me);
    ws.on("close", () => sockets.delete(me));
    ws.on("message", (message) => {
      const [joinRef, ref, topic, event, payload] = JSON.parse(message);
      const reply = (response) =>
        ws.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status: "ok", response }]));
      if (payload?.access_token) me.claims = claimsOf(payload.access_token);
      if (event === "phx_join") {
        const wanted = (payload.config?.postgres_changes ?? []).map((c, i) => ({
          ...c,
          id: i + 1,
        }));
        me.topics.set(topic, { joinRef, wanted });
        reply({ postgres_changes: wanted });
        ws.send(
          JSON.stringify([
            joinRef,
            null,
            topic,
            "system",
            {
              extension: "postgres_changes",
              status: "ok",
              message: "Subscribed to PostgreSQL",
              channel: topic,
            },
          ]),
        );
      } else {
        if (event === "phx_leave") me.topics.delete(topic);
        if (event !== "access_token") reply({});
      }
    });
  }),
);
await db.listen("changed", async (text) => {
  const change = JSON.parse(text);
  for (const me of [...sockets]) {
    for (const [topic, { joinRef, wanted }] of me.topics) {
      const ids = wanted
        .filter(
          (w) =>
            (!w.table || w.table === change.table || w.table === "*") &&
            (w.event === "*" || w.event === change.type),
        )
        .map((w) => w.id);
      if (!ids.length) continue;
      let record = {};
      if (change.type !== "DELETE") {
        const args = [String(change.id), ...(change.collection ? [change.collection] : [])];
        const { rows } = await as(me.claims, (t) =>
          t.query(
            `select to_jsonb(r) j from public.${q(change.table)} r where r.id::text = $1${change.collection ? " and r.collection = $2" : ""}`,
            args,
          ),
        ).catch(() => ({ rows: [] }));
        // This person may not see the record.
        if (!rows.length) continue;
        record = rows[0].j;
      }
      const old = {
        id: change.id,
        ...(change.collection ? { collection: change.collection } : {}),
      };
      me.ws.send(
        JSON.stringify([
          joinRef,
          null,
          topic,
          "postgres_changes",
          {
            ids,
            data: {
              type: change.type,
              schema: "public",
              table: change.table,
              commit_timestamp: new Date().toISOString(),
              columns: [],
              record,
              old_record: old,
              errors: null,
            },
          },
        ]),
      );
    }
  }
});

server.listen(port, "127.0.0.1", () =>
  console.log(`Test database ready at http://localhost:${port}`),
);
