// A mail server that only does notifications, to try the phone's side without
// a real one. It speaks the contract in the server's docs/notifications.md.
//
//   node plugins/notifications/test-server.mjs [port] [folder for its certificate]
//
// Anything a test wants to happen goes through /control, see the bottom.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, X509Certificate } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const KEEP = 200;
const PING = '{"type":"ping"}', PONG = '{"type":"pong"}';

export function identity(folder) {
  mkdirSync(folder, { recursive: true });
  const [key, cert] = ["key.pem", "cert.pem"].map((f) => join(folder, f));
  if (!existsSync(cert)) {
    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "3650", "-subj", "/CN=Slim Email test server", "-keyout", key, "-out", cert], { stdio: "ignore" });
  }
  return { key: readFileSync(key), cert: readFileSync(cert) };
}
export const fingerprint = (cert) => new X509Certificate(cert).fingerprint256.replaceAll(":", "").toLowerCase();

export function start({ port = 0, folder = join(tmpdir(), "slim-email-notify"), id = "test-server", pingSeconds = 45, log = () => {} } = {}) {
  const tls = identity(folder);
  const state = {
    id, pingSeconds, tokens: new Set(), next: null, cursor: Date.now(), queue: [], dropped: 0,
    stream: null, acked: 0, pings: 0, opened: 0, refused: 0, silent: false,
  };
  const send = (m) => state.stream?.text(JSON.stringify(m));
  const add = (m) => {
    const message = { ...m, cursor: ++state.cursor };
    state.queue.push(message);
    while (state.queue.length > KEEP) { state.queue.shift(); state.dropped++; }
    send(message);
    return message;
  };
  const ack = (cursor) => {
    state.acked = Math.max(state.acked, cursor);
    state.queue = state.queue.filter((m) => m.cursor > cursor);
  };
  const fits = (req) => req.headers["slim-server"] === state.id;
  const bearer = (req) => /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];

  const server = createServer(tls, async (req, res) => {
    const url = new URL(req.url, "https://x");
    let raw = "";
    for await (const part of req) raw += part;
    const say = (code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(body === undefined ? "" : JSON.stringify(body)); };
    if (url.pathname.startsWith("/control/")) return say(200, control(url.pathname.slice(9), Object.fromEntries(url.searchParams)) ?? {});
    if (!fits(req)) return say(421, { code: "wrong_server", message: "Another server" });
    if (bearer(req) !== "device") return say(401, { code: "unauthorized", message: "Sign in" });
    if (url.pathname === "/v1/notifications/subscription" && req.method === "PUT") {
      state.next = `n_${randomBytes(24).toString("hex")}`;
      return say(200, { id: "sub", token: state.next, cursor: state.cursor, pingSeconds: state.pingSeconds });
    }
    if (url.pathname === "/v1/notifications/subscription" && req.method === "DELETE") {
      control("end", {});
      return say(204);
    }
    if (url.pathname === "/v1/notifications/test") { add({ type: "test" }); return say(204); }
    say(404, { code: "not_found", message: "Not here" });
  });

  server.on("upgrade", (req, socket) => {
    const url = new URL(req.url, "https://x");
    const no = (code, body = {}) => { state.refused++; const text = JSON.stringify(body); socket.end(`HTTP/1.1 ${code} No\r\ncontent-type: application/json\r\ncontent-length: ${text.length}\r\nconnection: close\r\n\r\n${text}`); };
    if (!fits(req)) return no(421);
    if (state.busy) return no(503, { code: "busy", message: "Later", retryAfterMs: state.busy });
    const token = bearer(req);
    if (token && token === state.next) { state.tokens = new Set([token]); state.next = null; }
    if (!state.tokens.has(token)) return no(401);
    const accept = createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${accept}\r\n\r\n`);
    state.stream?.close(4000);
    const stream = state.stream = frames(socket, (text) => {
      if (state.silent) return;
      if (text === PING) { state.pings++; log("ping"); return stream.text(PONG); }
      const m = JSON.parse(text);
      if (m.type === "ack") { log("ack", m.cursor); ack(m.cursor); }
    }, () => { if (state.stream === stream) { state.stream = null; log("closed"); } });
    state.opened++;
    log("opened", url.searchParams.get("after"));
    const after = Number(url.searchParams.get("after"));
    if (after) ack(after);
    if (state.dropped) { const count = state.dropped; state.dropped = 0; stream.text(JSON.stringify({ type: "more", cursor: state.queue[0].cursor - 1, count })); }
    for (const m of state.queue) stream.text(JSON.stringify(m));
  });

  let mail = 0;
  /** What a test can make happen. */
  function control(what, q) {
    if (what === "mail") {
      const n = Number(q.n ?? 1);
      for (let i = 0; i < n; i++) {
        mail++;
        add({ type: "show", key: q.key ?? `m${mail}`, account: Number(q.account ?? 1), thread: Number(q.thread ?? mail), message: mail, ...(q.none ? {} : { title: q.title ?? "Ana Moreau" }), ...(q.none || q.sender ? {} : { body: q.body ?? `Lunch ${mail}?\nShall we meet at noon` }), at: Date.now() });
      }
    } else if (what === "clear") add({ type: "clear", keys: q.keys.split(",") });
    else if (what === "test") add({ type: "test" });
    else if (what === "newer") add({ type: "confetti", colour: "red" });
    else if (what === "end") { state.tokens.clear(); state.next = null; state.stream?.close(4001); }
    else if (what === "stop") state.stream?.close(1001);
    // As a router that forgot the connection: nothing arrives and nobody says so.
    else if (what === "silent") state.silent = q.on !== "0";
    else if (what === "cut") state.stream?.cut();
    else if (what === "busy") state.busy = Number(q.ms ?? 0);
    else if (what === "become") state.id = q.id;
    return {
      id: state.id, connected: !!state.stream, waiting: state.queue.length, acked: state.acked, cursor: state.cursor,
      pings: state.pings, opened: state.opened, refused: state.refused, fingerprint: fingerprint(tls.cert),
    };
  }
  return new Promise((ready) => server.listen(port, () => ready({ server, state, control, port: server.address().port, fingerprint: fingerprint(tls.cert) })));
}

/** Just enough of RFC 6455: text, ping and close, in frames of any size, from one phone. */
function frames(socket, heard, closed) {
  let rest = Buffer.alloc(0), over = false;
  const write = (op, data) => {
    if (socket.destroyed) return;
    const n = data.length;
    const head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : null;
    if (!head) throw new Error("Too long for a test");
    socket.write(Buffer.concat([head, data]));
  };
  const end = () => { if (!over) { over = true; closed(); } };
  socket.on("data", (part) => {
    rest = Buffer.concat([rest, part]);
    for (;;) {
      if (rest.length < 6) return;
      let n = rest[1] & 127, at = 2;
      if (n === 126) { n = rest.readUInt16BE(2); at = 4; }
      if (rest.length < at + 4 + n) return;
      const mask = rest.subarray(at, at + 4);
      const data = Buffer.from(rest.subarray(at + 4, at + 4 + n).map((b, i) => b ^ mask[i % 4]));
      const op = rest[0] & 15;
      rest = rest.subarray(at + 4 + n);
      if (op === 1) heard(data.toString());
      else if (op === 9) write(10, data);
      else if (op === 8) { write(8, data); socket.end(); end(); }
    }
  });
  socket.on("close", end);
  socket.on("error", end);
  return {
    text: (s) => write(1, Buffer.from(s)),
    close: (code) => { write(8, Buffer.from([code >> 8, code & 255])); end(); setTimeout(() => socket.destroy(), 2000).unref(); },
    cut: () => socket.destroy(),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { port, fingerprint: print } = await start({ port: Number(process.argv[2] ?? 8443), folder: process.argv[3], log: (...x) => console.log(new Date().toISOString().slice(11, 19), ...x) });
  console.log(`Listening on ${port}, certificate ${print}`);
}
