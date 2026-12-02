// A stand-in for Supabase for the e2e tests, backed by a local Postgres that
// has the real matching migrations applied. It answers just what the backend
// calls: auth (the access token is the user's id), the users/profile lookup,
// and the matching RPCs. Everything else is a 404 so surprises are loud.
import http from "node:http";
import { execFileSync } from "node:child_process";

const DB = process.env.E2E_DB ?? "sq_e2e_ui";
const psql = (q) => execFileSync("psql", ["-h", "localhost", "-d", DB, "-AtX", "-c", q], { encoding: "utf8" }).trim();
const lit = (v) => `'${(typeof v === "string" ? v : JSON.stringify(v)).replaceAll("'", "''")}'`;
const uuid = (s) => (/^[0-9a-f-]{36}$/.test(s ?? "") ? s : "00000000-0000-0000-0000-000000000000");

http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const send = (code, obj) => {
        res.writeHead(code, { "content-type": "application/json" });
        res.end(JSON.stringify(obj));
      };
      try {
        const url = new URL(req.url, "http://x");
        if (url.pathname === "/auth/v1/user") {
          const id = uuid((req.headers.authorization ?? "").replace("Bearer ", ""));
          return psql(`select count(*) from auth.users where id='${id}'`) === "1"
            ? send(200, { id, email: `${id}@northeastern.edu` })
            : send(401, { message: "bad jwt" });
        }
        if (url.pathname === "/rest/v1/users") {
          const id = uuid((url.searchParams.get("user_id") ?? "").replace("eq.", ""));
          const row = psql(
            `select coalesce(row_to_json(t)::text,'') from (select u.username, u.northeastern_email,
             (select row_to_json(i) from user_information i where i.user_id = u.user_id) as user_information
             from users u where u.user_id = '${id}') t`,
          );
          return row ? send(200, JSON.parse(row)) : send(406, { code: "PGRST116", details: "The result contains 0 rows", message: "no rows" });
        }
        const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)/);
        if (rpc) {
          const args = body ? JSON.parse(body) : {};
          const list = Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`).join(", ");
          const out = psql(`select public.${rpc[1]}(${list})`);
          return send(200, out ? JSON.parse(out) : null);
        }
        send(404, { message: `fake supabase: unhandled ${req.method} ${req.url}` });
      } catch (e) {
        send(500, { message: String(e.message).slice(0, 300) });
      }
    });
  })
  .listen(Number(process.env.FAKE_PORT ?? 54331));
