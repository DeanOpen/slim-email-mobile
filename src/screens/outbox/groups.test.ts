import { expect, test } from "vitest";
import type { MessageDetail } from "@core/ipc/types";
import { groupOf } from "./useOutbox";

const group = (m: Partial<MessageDetail>) => groupOf(m as MessageDetail);

test("an email the server doesn't have is never shown as going out", () => {
  const past = Date.now() - 1000;
  expect(group({ sendFrom: "waiting", sendState: "queued" as never, sendAt: past })).toBe("waiting");
  expect(group({ sendFrom: "server", sendState: "queued" as never, sendAt: past })).toBe("sending");
  expect(group({ sendFrom: "server", sendState: "queued" as never, sendAt: Date.now() + 3_600_000 })).toBe("scheduled");
});

test("what needs a person comes first", () => {
  for (const sendState of ["failed", "unconfirmed", "accepted", "not_sent", "may_still_send"] as const) {
    expect(group({ sendState, sendFrom: "waiting" })).toBe("failed");
  }
});
