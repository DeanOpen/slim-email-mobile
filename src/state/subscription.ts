import { useEffect } from "react";
import { create } from "zustand";
import { useTranslation } from "react-i18next";
import { useAccounts } from "@core/queries/hooks";
import { parseError } from "@core/ipc/errors";
import { appVersion } from "@core/ipc/updater";
import { useUi } from "@core/stores/ui";
import { HOLDS, notify, type NotifyStatus, type Show } from "../native/notifications";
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

interface Choice { show: Show; announced: number[] | null }
type Named = { id: number; email: string }[];

/** Servers that can't send notifications, such as those on Cloudflare for now. Forgotten when the app closes, and asked again then. */
export const useUnable = create<{ ids: string[] }>(() => ({ ids: [] }));

export async function subscribe(client: ServerClient, choice: Choice, accounts: Named) {
  // Someone else may have the address by now, and would get the sign-in.
  if (!(await client.prove())) throw new Error("Another server answers at this address");
  const made = await client.request<{ token: string; cursor: number; pingSeconds: number }>(
    "PUT", PATH, { transport: "socket", platform: "android", show: choice.show, accounts: choice.announced },
  ).catch((err: unknown) => {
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
    id: client.id, name: client.name, url: client.url, certificate: client.certificate, token, cursor, pingSeconds, ...choice,
    accounts: accounts.map(({ id, email }) => ({ id, name: email })),
  });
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
  return (busy ??= keep(accounts).finally(() => (busy = null)));
}

/** Right after notifications were allowed. Says whether Android would still cut the connection while the phone sleeps. */
export async function startNotifying(accounts: Named): Promise<boolean> {
  if (!HOLDS || !serverClient()) return false;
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
  if (!due(status, client.id, mark, lastTime(), Date.now())) return;
  const known = status.servers.find((x) => x.id === client.id);
  await subscribe(client, { show: known?.show ?? "full", announced: known?.announced ?? null }, accounts);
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
