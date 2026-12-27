import { useEffect } from "react";
import { create } from "zustand";
import { useTranslation } from "react-i18next";
import { useAccounts } from "@core/queries/hooks";
import i18n from "@core/i18n";
import { parseError } from "@core/ipc/errors";
import { appVersion } from "@core/ipc/updater";
import { useUi } from "@core/stores/ui";
import { HOLDS, notify, type NotifyStatus, type Scope, type Show } from "../native/notifications";
import { useConnection } from "../screens/onboarding/connection";
import { serverClient, type ServerClient } from "./server";

/**
 * This device's subscription at the person's own server. It is made by the app
 * and kept by the app: doing it again changes nothing, so when in doubt it is
 * done again. The native side can't, because only the app has the sign-in.
 */
const PATH = "/v1/notifications/subscription";
const DAY = 86_400_000;
const KEY = "slimemail.subscribed";

/** For people without a Google project of their own. Anyone can run one, and its address goes into Settings. */
export const RELAY = "https://rpn.slim.email";
/** `relay`: null for straight from the server, which is the normal way. */
interface Choice { show: Show; announced: number[] | null; relay: string | null; scope: Scope; tabs: string[] }
type Named = { id: number; email: string }[];

/** Servers that can't send notifications, such as those on Cloudflare for now. Forgotten when the app closes, and asked again then. */
export const useUnable = create<{ ids: string[] }>(() => ({ ids: [] }));

/** What is wrong with the relay, if one is used. */
export const useRelay = create<{ /** The server says it takes nothing, since then. */ failingSince: number | null; /** Registering again failed, in words. */ error: string | null }>(
  () => ({ failingSince: null, error: null }),
);

async function join(client: ServerClient, relay: string) {
  if (!client.key) throw new Error(i18n.t("mobile:notify.relayErrors.relay_no_key"));
  try {
    return await notify.joinRelay(client.id, /^[a-z]+:\/\//i.test(relay) ? relay : `https://${relay}`, client.key);
  } catch (err) {
    const { code, message } = parseError(err);
    throw new Error(i18n.t(`mobile:notify.relayErrors.${code}`, { defaultValue: message }));
  }
}

let turn: Promise<unknown> = Promise.resolve();
/** One after the other: what the app does by itself may not undo what the person just chose. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = turn.then(work, work);
  turn = mine.catch(() => {});
  return mine;
}

export const subscribe = (client: ServerClient, choice: Choice, accounts: Named) => inTurn(() => make(client, choice, accounts));

/** One PUT changes the way, so it is never both and never none: until the server says yes, the old one stays. */
async function make(client: ServerClient, choice: Choice, accounts: Named) {
  // Someone else may have the address by now, and would get the sign-in.
  if (!(await client.prove())) throw new Error("Another server answers at this address");
  const way = choice.relay == null ? null : await join(client, choice.relay);
  const made = await client.request<{ token: string; cursor: number; pingSeconds: number }>(
    "PUT", PATH, { ...(way ? { transport: "relay", ...way } : { transport: "socket" }), platform: "android", show: choice.show, accounts: choice.announced, scope: choice.scope, tabs: choice.scope === "tabs" ? choice.tabs : null },
  ).catch(async (err: unknown) => {
    if (way) await notify.leaveRelay().catch(() => {});
    if (parseError(err).code === "wrong_state") return null;
    throw err;
  });
  if (!made) {
    useUnable.setState(({ ids }) => ({ ids: [...new Set([...ids, client.id])] }));
    // It may have been able to before it moved.
    return notify.removeServer(client.id);
  }
  const { token, cursor, pingSeconds } = made;
  await notify.setServer({
    id: client.id, name: client.name, url: client.url, certificate: client.certificate, token, cursor, pingSeconds, ...choice, relay: way?.relay ?? null,
    accounts: accounts.map(({ id, email }) => ({ id, name: email })),
  });
  useRelay.setState({ failingSince: null, error: null });
}

/** The phone stops first: whatever the server answers, nothing arrives any more. */
export async function unsubscribe(client: ServerClient | null) {
  if (!HOLDS) return;
  localStorage.removeItem(KEY);
  await notify.removeServer(client?.id);
  await client?.request("DELETE", PATH).catch(() => {});
}

export const sendTest = (client: ServerClient) => client.request<void>("POST", "/v1/notifications/test");

/** Whether it has to be done again, given what was done last. */
export function due(status: NotifyStatus, id: string, mark: string, last: { mark: string; at: number } | null, now: number): boolean {
  if (!status.allowed) return false;
  const known = status.servers.find((x) => x.id === id);
  if (!known || known.state === "subscribe" || known.state === "other" || known.state === "replaced") return true;
  return last?.mark !== mark || now - last.at >= DAY || now < last.at;
}

function lastTime() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as { mark: string; at: number } | null;
  } catch {
    return null;
  }
}

let busy: Promise<void> | null = null;
/** Makes the subscription if there should be one and it is missing, old, or from another version of the app. */
export function keepSubscribed(accounts: Named): Promise<void> {
  return (busy ??= inTurn(() => keep(accounts)).finally(() => (busy = null)));
}

/** With a relay nothing on the phone notices when it stops, so the server is asked. True: subscribe again. */
export async function relayLost(client: ServerClient): Promise<boolean> {
  try {
    const { failingSince, failingReason } = await client.request<{ failingSince: number | null; failingReason?: string | null }>("GET", PATH);
    useRelay.setState({ failingSince: failingSince ?? null, error: failingReason === "banned" ? i18n.t("mobile:notify.relayErrors.relay_banned") : null });
    return false;
  } catch (err) {
    // Any other error says nothing about the subscription.
    return parseError(err).code === "not_found";
  }
}

/** Right after notifications were allowed. Says whether Android would still cut the connection while the phone sleeps. */
export async function startNotifying(accounts: Named, relay: string | null = null): Promise<boolean> {
  const client = HOLDS ? serverClient() : null;
  if (!client) return false;
  if (relay != null) {
    await subscribe(client, { show: "full", announced: null, relay, scope: "shared", tabs: [] }, accounts);
    // Google wakes the phone: no connection, so nothing to ask about.
    return false;
  }
  await keepSubscribed(accounts);
  const { servers, stay, battery } = await notify.status();
  return servers.length > 0 && stay && !battery;
}

async function keep(accounts: Named) {
  const client = HOLDS ? serverClient() : null;
  if (!client || useUnable.getState().ids.includes(client.id)) return;
  const status = await notify.status();
  // New accounts need their own channel, a new version perhaps another request.
  const mark = [client.id, client.url, client.certificate, useConnection.getState().server?.user, await appVersion(), ...accounts.map((a) => `${a.id}:${a.email}`)].join("|");
  const known = status.servers.find((x) => x.id === client.id);
  if (!due(status, client.id, mark, lastTime(), Date.now()) && !(known?.relay && (await relayLost(client)))) return;
  try {
    await make(client, { show: known?.show ?? "full", announced: known?.announced ?? null, relay: known?.relay ?? null, scope: known?.scope ?? "shared", tabs: known?.tabs ?? [] }, accounts);
  } catch (err) {
    // Said in Settings, with the direct way beside it. Which way it goes stays the person's choice.
    if (known?.relay) useRelay.setState({ error: err instanceof Error ? err.message : String(err) });
    throw err;
  }
  if (!useUnable.getState().ids.includes(client.id)) localStorage.setItem(KEY, JSON.stringify({ mark, at: Date.now() }));
}

/** Once, in the app: keeps the subscription, and tells the native side what is open. */
export function useSubscription() {
  const { i18n } = useTranslation();
  const { data: accounts } = useAccounts();
  const thread = useUi((s) => s.openThreadId);
  // A new address, certificate or sign-in is a reason to look again.
  const connected = useConnection((c) => (c.mode === "server" && c.server ? [c.server.url, c.server.fingerprint, c.server.user].join("|") : null));
  const on = connected != null && HOLDS && serverClient() != null;

  useEffect(() => {
    if (on) void notify.setOptions({ language: i18n.language }).catch(() => {});
  }, [on, i18n.language]);

  useEffect(() => {
    if (!on || !accounts) return;
    // Also when the app comes back: notifications may have been allowed, or a day gone by.
    const look = () => document.visibilityState === "visible" && void keepSubscribed(accounts).catch((err) => console.warn("Not subscribed", err));
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [on, connected, accounts]);

  useEffect(() => {
    if (on) void notify.viewing(serverClient()?.id ?? null, thread).catch(() => {});
  }, [on, thread]);
}
