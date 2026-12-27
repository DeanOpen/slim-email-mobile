import { beforeEach, expect, test, vi } from "vitest";
import type { ServerStatus } from "@core/ipc/types";
import { queryClient } from "@core/queries/client";
import { connectionOf, find, isHome, isServerLink, useConnection } from "./connection";

const call = vi.hoisted(() => vi.fn());
vi.mock("@core/ipc/commands", () => ({ call }));
beforeEach(() => call.mockReset());

const status: ServerStatus = {
  state: "online", url: "https://192.168.1.20:8443", serverId: "s1", serverKey: "5e".repeat(32), login: "me", fingerprint: "ab".repeat(32), seenFingerprint: null,
  hostedHere: false, moved: true, lastSyncAt: 1, waitingChanges: 0, recoveryKeyPending: false, backupPath: null,
};

test("the connection is what the engine says, and nothing else", () => {
  expect(connectionOf(undefined).mode).toBeNull();
  expect(connectionOf({ ...status, state: "off", url: null })).toEqual({ mode: null, server: null });
  const now = connectionOf(status);
  expect(now).toEqual({ mode: "server", server: { id: "s1", key: "5e".repeat(32), url: status.url, name: "192.168.1.20:8443", user: "me", fingerprint: status.fingerprint } });
  // The same object, so a screen that reads it doesn't draw again.
  expect(connectionOf(status)).toBe(now);
  // Signed out or offline is still this server.
  for (const state of ["offline", "signed_out", "certificate_changed"] as const) expect(connectionOf({ ...status, state }).mode).toBe("server");
  expect(connectionOf({ ...status, fingerprint: null }).server).not.toHaveProperty("fingerprint");
  queryClient.setQueryData(["server", "status"], status);
  expect(useConnection.getState().server?.id).toBe("s1");
});

test("only addresses at home need the system's permission", () => {
  for (const url of ["https://192.168.1.20:8443", "https://10.0.2.2:9000", "https://172.20.0.1", "https://100.100.1.1", "https://nas.local", "https://nas", "https://[fd00::1]", "https://[fe80::1]"]) {
    expect(isHome(url), url).toBe(true);
  }
  for (const url of ["https://mail.example.org", "https://8.8.8.8", "https://172.32.0.1", "https://100.128.0.1", "https://192.169.1.1", "https://[2001:db8::1]", "https://fd.example.org", "nothing"]) {
    expect(isHome(url), url).toBe(false);
  }
});

test("what a code leads to is known before anything is sent", async () => {
  const link = "slimemail://pair?server=https%3A%2F%2F10.0.2.2&code=x&fp=" + "ab".repeat(32);
  call.mockResolvedValue({ url: "https://10.0.2.2", fingerprint: "ab".repeat(32), needsSetup: false, link: "pair", setupCode: null });
  expect(await find(` ${link} `)).toEqual({ url: "https://10.0.2.2", name: "10.0.2.2", fingerprint: "ab".repeat(32), way: "pair", link });
  call.mockResolvedValue({ url: "https://a.example", fingerprint: null, needsSetup: false, link: null, setupCode: null });
  expect((await find("a.example")).way).toBe("login");
  call.mockResolvedValue({ url: "https://a.example", fingerprint: null, needsSetup: true, link: null, setupCode: null });
  expect((await find("a.example")).way).toBe("setup");
  expect(call.mock.calls.every(([command]) => command === "server_check")).toBe(true);
});

test("a link from another app is told apart from a widget's", () => {
  expect(isServerLink("slimemail://pair?server=x")).toBe(true);
  expect(isServerLink("slimemail://setup/?server=x")).toBe(true);
  for (const other of ["slimemail://thread/5", "slimemail://pairs?x", "https://pair?x"]) expect(isServerLink(other)).toBe(false);
});
