import { expect, test } from "vitest";
import { bytesOf } from "./bytes";

test("the file comes back whole, or not at all", async () => {
  expect(await bytesOf({ kind: "text", text: "a,b", truncated: false }, "text/csv")!.text()).toBe("a,b");
  expect(bytesOf({ kind: "text", text: "a", truncated: true }, null)).toBeNull();
  expect(await bytesOf({ kind: "pdf", base64: btoa("%PDF") }, null)!.text()).toBe("%PDF");
  expect(await bytesOf({ kind: "image", dataUri: `data:image/png;base64,${btoa("x")}` }, "image/png")!.text()).toBe("x");
  expect(await bytesOf({ kind: "image", dataUri: "data:image/svg+xml;utf8,%3Csvg%2F%3E" }, null)!.text()).toBe("<svg/>");
  expect(bytesOf({ kind: "html", html: "<p>" }, null)).toBeNull();
});
