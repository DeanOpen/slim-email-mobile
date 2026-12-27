// The service on a real Android, against the test server next to this file.
//
//   node plugins/notifications/test-emulator.mjs <serial of an emulator>
//
// Installs only the test app (email.slim.notifications.test). It restarts the
// emulator once, so never point it at one that is in use, nor at a phone.
import { execFileSync } from "node:child_process";
import { createCipheriv, createECDH, hkdfSync } from "node:crypto";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { start } from "./test-server.mjs";

const serial = process.argv[2] ?? "";
if (!/^emulator-\d+$/.test(serial)) throw new Error("Only an emulator, please: emulator-5554");
const APP = "email.slim.notifications.test";
const APK = join(import.meta.dirname, "test-app/build/outputs/apk/debug/slim-email-notifications-test-debug.apk");
if (!existsSync(APK)) throw new Error("Build it first: cd plugins/notifications/test-app && ./gradlew assembleDebug");

const adb = (...args) => execFileSync("adb", ["-s", serial, ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
const shell = (line) => adb("shell", line);
const quiet = (f) => { try { return f(); } catch { return ""; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, seconds = 20) => {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const got = await what();
    if (got) return got;
    if (Date.now() > end) return false;
    await sleep(400);
  }
};
const tell = (what, json = {}) => shell(`am broadcast -n ${APP}/email.slim.notifications.TestReceiver --es do ${what} --es json '${JSON.stringify(json)}' > /dev/null`);
const home = () => shell("input keyevent HOME");
const front = () => shell(`am start -n ${APP}/email.slim.notifications.TestActivity > /dev/null`);
const service = () => shell(`dumpsys activity services ${APP}`);
const running = () => /isForeground=true/.test(service());
/** Tags and texts of what is shown. */
const shown = () => {
  const all = shell("dumpsys notification --noredact").split("NotificationRecord(").slice(1).filter((x) => x.includes(`pkg=${APP}`));
  return all.map((x) => ({
    tag: /tag=(\S+)/.exec(x)?.[1], title: /android\.title=\w+ \((.*)\)/.exec(x)?.[1], text: /android\.text=\w+ \((.*)\)/.exec(x)?.[1],
    channel: /channel=(\S+)/.exec(x)?.[1],
  }));
};
const mail = () => shown().filter((x) => x.tag?.includes("/") && !x.tag.endsWith("/all"));
const line = () => shown().find((x) => x.tag === "null" || !x.tag)?.title ?? "";

/** As the server does it: its docs/notifications.md, "Relay on the wire", 5. */
const seal = (to, letter) => {
  const once = createECDH("prime256v1"), theirs = Buffer.from(to, "base64url");
  const mine = once.generateKeys();
  const key = Buffer.from(hkdfSync("sha256", once.computeSecret(theirs), Buffer.concat([mine, theirs]), "slim-notification-1", 32));
  const cipher = createCipheriv("aes-256-gcm", key, Buffer.alloc(12));
  return Buffer.concat([mine, cipher.update(JSON.stringify(letter).padEnd(2048)), cipher.final(), cipher.getAuthTag()]).toString("base64url");
};

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || !detail ? "" : `: ${JSON.stringify(detail)}`}`);
};

const folder = mkdtempSync(join(tmpdir(), "slim-notify-"));
const one = await start({ folder, id: "home" }), two = await start({ folder: join(folder, "two"), id: "work" });
/** What the app does with a server: asks for a subscription and hands it on. */
const join_ = (at, name, more = {}) => {
  at.state.next = `n_${Math.random().toString(36).slice(2)}`;
  tell("server", { id: at.state.id, name, url: `https://10.0.2.2:${at.port}`, certificate: at.fingerprint, token: at.state.next, cursor: at.state.cursor, pingSeconds: 45, accounts: { 1: "ana@example.com", 2: "bo@example.com" }, ...more });
};
const connected = (at, seconds = 30) => until(() => at.state.stream, seconds);

try {
  quiet(() => adb("uninstall", APP));
  adb("install", "-g", APK);
  const sdk = Number(shell("getprop ro.build.version.sdk"));
  console.log(`Android API ${sdk}`);

  if (sdk >= 33) {
    shell(`pm revoke ${APP} android.permission.POST_NOTIFICATIONS`);
    front();
    join_(one, "Home");
    await sleep(3000);
    check("nothing runs while notifications aren't allowed", !running() && one.state.opened === 0);
    shell(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
  }
  if (sdk >= 37) {
    shell(`pm revoke ${APP} android.permission.ACCESS_LOCAL_NETWORK`);
    front();
    join_(one, "Home");
    check("says when it may not use the home network", await until(() => /may not use your home network/.test(line())) && one.state.opened === 0, line());
    shell(`pm grant ${APP} android.permission.ACCESS_LOCAL_NETWORK`);
    home();
  }
  front();
  join_(one, "Home");
  check("connects, in the foreground", await connected(one) && await until(running), service());
  check("as special use", sdk < 34 || /types=0x40000000/i.test(service()) || /foregroundServiceType=1073741824/.test(service()), service().split("\n").filter((x) => /oreground/.test(x)));
  home();
  check("says what it is connected to", await until(() => line() === "Connected to Home"), line());

  one.control("mail", { thread: 7, title: "Bob", body: "Lunch?\nAt noon", key: "a" });
  const bob = await until(() => mail().find((x) => x.title === "Bob"));
  check("shows mail with the app closed", bob && bob.text === "Lunch?" && bob.channel === "home/1", shown());
  check("acknowledges it", await until(() => one.state.queue.length === 0));
  one.control("mail", { key: "a", title: "Bob again" });
  check("the same key replaces it", await until(() => mail().length === 1 && mail()[0].title === "Bob again"), mail());
  one.control("mail", { key: "b", account: 2, none: 1 });
  check("writes its own words when nothing may be shown", await until(() => mail().some((x) => x.title === "New email" && x.channel === "home/2")), mail());
  one.control("clear", { keys: "a" });
  check("takes away what was read elsewhere", await until(() => mail().length === 1), mail());
  check("and its group's heading", await until(() => !shown().some((x) => x.tag === "home/1/all")), shown());
  one.control("newer");
  one.control("test");
  check("passes over what it doesn't know, shows the test", await until(() => mail().some((x) => x.title === "Test notification") && one.state.queue.length === 0), mail());
  one.control("clear", { keys: "b,test" });

  tell("viewing", { server: "home", thread: 9 });
  front();
  await sleep(1500);
  one.control("mail", { thread: 9, title: "On the screen" });
  one.control("mail", { thread: 10, title: "Elsewhere" });
  check("leaves out the thread on the screen", await until(() => mail().some((x) => x.title === "Elsewhere")) && !mail().some((x) => x.title === "On the screen"), mail());
  home();
  await sleep(1000);
  one.control("mail", { thread: 9, title: "Now it isn't" });
  check("but not once the app is away", await until(() => mail().some((x) => x.title === "Now it isn't")), mail());
  tell("viewing", { server: "home", thread: 9 });
  check("opening a thread takes its notifications away", await until(() => !mail().some((x) => x.title === "Now it isn't")), mail());

  const opened = one.state.opened;
  one.control("cut");
  check("comes back after the connection broke", await until(() => one.state.opened > opened && one.state.stream, 12));
  one.control("stop");
  await sleep(500);
  one.control("mail", { title: "While away", n: 3 });
  check("and gets what came meanwhile", await until(() => mail().filter((x) => x.title === "While away").length === 3, 30), mail());

  const quietly = one.state.opened;
  one.control("silent", { on: "1" });
  check("notices a connection that went silent, by its ping", await until(() => one.state.opened > quietly, 90));
  one.control("silent", { on: "0" });
  await connected(one);

  shell("cmd connectivity airplane-mode enable");
  check("waits without a network", await until(() => line() === "Waiting for a network", 20), line());
  one.control("mail", { n: 230, title: "Many" });
  shell("cmd connectivity airplane-mode disable");
  check("catches up after it", await connected(one, 60) && await until(() => one.state.queue.length === 0, 60), one.state.queue.length);
  await sleep(2000);
  const many = mail();
  check("without going over Android's limit, and counts the rest", many.length <= 41 && many.some((x) => /\d+ more new emails/.test(x.title)), many.length);

  tell("server", { id: "work", name: "Work", url: `https://10.0.2.2:${two.port}`, certificate: "00".repeat(32), token: "n_x", cursor: 1, pingSeconds: 45 });
  check("a wrong certificate gets no request", await until(() => /certificate of Work/.test(line())) && two.state.opened + two.state.refused === 0, line());
  join_(two, "Work");
  check("two servers side by side", await connected(two) && await until(() => line() === "Connected to Home and Work"), line());
  two.control("mail", { key: "a", title: "From work" });
  check("each with its own channel", await until(() => mail().some((x) => x.tag === "work/a" && x.channel === "work/1")), mail().slice(0, 3));
  two.control("end");
  check("says when it has to be opened again", await until(() => /Open Slim Email/.test(line())), line());
  const refused = two.state.refused, times = two.state.opened;
  await sleep(8000);
  check("and doesn't try with the old token", two.state.refused === refused && two.state.opened === times);
  check("the other one goes on", !!one.state.stream);
  tell("remove", { id: "work" });
  check("a server that left takes its mail along", await until(() => !mail().some((x) => x.tag.startsWith("work/"))) && !/work\/1/.test(shell(`dumpsys notification --noredact | grep "NotificationChannel{" | grep "${APP}" || true`)));

  one.state.id = "someone-else";
  one.control("cut");
  check("another server at the address: stops", await until(() => /Another server/.test(line()), 25), line());
  const before = one.state.refused;
  await sleep(8000);
  check("and the token isn't sent again", one.state.refused === before);
  check("the service ends when nothing is left to do", await until(() => !running(), 10), service());
  one.state.id = "home";
  front();
  join_(one, "Home");
  check("a new subscription starts it again", await connected(one) && await until(() => line() === "Connected to Home"), line());
  home();

  shell(`am kill ${APP}`);
  await sleep(1000);
  const pid = () => quiet(() => shell(`pidof ${APP}`)).trim();
  const old = pid();
  quiet(() => shell(`run-as ${APP} kill -9 ${old}`));
  check("comes back after being killed", await until(() => pid() && pid() !== old, 90) && await connected(one, 60), pid());

  // Deep sleep, first as any app, then exempted.
  const doze = async (name, seconds) => {
    shell("dumpsys battery unplug");
    shell("input keyevent SLEEP");
    shell("dumpsys deviceidle enable deep > /dev/null; dumpsys deviceidle force-idle deep");
    await sleep(5000);
    one.control("mail", { title: name });
    const ok = await until(() => mail().some((x) => x.title === name), seconds);
    const how = shell("dumpsys deviceidle get deep").trim();
    shell("dumpsys deviceidle unforce; dumpsys battery reset; input keyevent WAKEUP");
    return [ok, how];
  };
  const [plain, how1] = await doze("Asleep", 30);
  console.log(`note mail in deep sleep without the exemption (${how1}): ${plain ? "arrived" : "waited"}`);
  if (!plain) check("arrives once the phone wakes", await until(() => mail().some((x) => x.title === "Asleep"), 60));
  shell(`cmd deviceidle whitelist +${APP}`);
  await sleep(1000);
  await connected(one, 60);
  const [exempt, how2] = await doze("Asleep, exempted", 30);
  check(`mail in deep sleep with the exemption (${how2})`, exempt);
  shell(`cmd deviceidle whitelist -${APP}`);

  tell("options", { stay: false });
  check("'off' ends the connection", await until(() => !one.state.stream && !running()));
  one.control("mail", { title: "At the check" });
  shell(`cmd jobscheduler run -f ${APP} 20766`);
  check("then the 15 minute check brings it", await until(() => mail().some((x) => x.title === "At the check"), 30), mail().slice(0, 2));
  check("and lets go again", await until(() => !one.state.stream, 20));
  tell("options", { stay: true, language: "vi" });
  front();
  home();
  check("speaks the app's language", await connected(one) && await until(() => line() === "Đã kết nối với Home"), line());

  // Through a relay, without Google: the key a server would get, and what Firebase would hand over.
  const said = (what) => until(() => new RegExp(`${what} (.*)`).exec(shell("logcat -d -s SlimTest"))?.[1], 10);
  tell("google");
  console.log(`note Google Play services: ${await said("google")}`);
  tell("server", { id: "far", name: "Far", url: "https://10.0.2.2:1", token: "none", cursor: 1, pingSeconds: 45, relay: "https://relay.example", accounts: { 1: "far@example.com" } });
  tell("key", { id: "far" });
  const key = await said("key");
  check("a key pair for the relay, in the keystore", key && (sdk < 31 || /inKeystore=true/.test(key)), key);
  const push = (message, server = "far") => tell("push", { c: seal(key.split(" ")[0], { server, subscription: "s", message }) });
  const far = (n, more = {}) => ({ type: "show", cursor: n, key: `f${n}`, account: 1, thread: n, message: n, title: `Far ${n}`, body: "Hello", at: Date.now(), ...more });
  push(far(1));
  check("opens and shows what came through the relay", await until(() => mail().some((x) => x.title === "Far 1" && x.channel === "far/1")), mail().slice(0, 3));
  push({ type: "clear", cursor: 2, keys: ["f1", "f3"] });
  check("takes it away again", await until(() => !mail().some((x) => x.title === "Far 1")));
  push(far(3));
  push(far(4), "someone-else");
  push(far(5));
  check("and only shows what is new and meant for it", await until(() => mail().some((x) => x.title === "Far 5")) && !mail().some((x) => /Far [34]/.test(x.title)), mail().slice(0, 4));
  check("no stream is held for it", line().includes("Home") && !line().includes("Far"), line());
  tell("remove", { id: "far" });

  // Meetings
  const meeting = (name, inMs, startsIn) => ({ key: name, title: name, start: Date.now() + startsIn, end: Date.now() + startsIn + 1_800_000, at: Date.now() + inMs });
  const soon = meeting("Soon", 20_000, 620_000), later = meeting("After the restart", 90_000, 1_200_000), gone = meeting("Called off", 20_000, 620_000);
  const meets = (name) => shown().some((x) => x.title === name && x.channel === "meetings");
  tell("meet", { all: [soon, later, gone] });
  tell("meet", { all: [soon, later] });
  check("reminds before a meeting", await until(() => meets("Soon"), 60), shown().slice(0, 3));
  check("not of one that was called off", !meets("Called off"));
  tell("meet", { all: [later] });
  check("takes the reminder back when the meeting goes", await until(() => !meets("Soon")));
  shell("cmd alarm set-timezone Pacific/Auckland");
  check("the zone change leaves the rest in place", !meets("After the restart"));

  if (process.argv[3] !== "--no-restart") {
    const times2 = one.state.opened;
    adb("reboot");
    adb("wait-for-device");
    await until(() => quiet(() => shell("getprop sys.boot_completed")).trim() === "1", 180);
    check("starts by itself after the phone restarts", await until(() => one.state.opened > times2 && one.state.stream, 120));
    check("and still reminds of the meeting", await until(() => meets("After the restart"), 240), shown().slice(0, 3));
  }
} finally {
  quiet(() => shell("cmd connectivity airplane-mode disable; dumpsys deviceidle unforce; dumpsys battery reset"));
  one.server.closeAllConnections(); two.server.closeAllConnections();
  one.server.close(); two.server.close();
}
console.log(failed ? `${failed} failed` : "All passed");
process.exit(failed ? 1 : 0);
