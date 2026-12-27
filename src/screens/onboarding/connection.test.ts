import { expect, test } from "vitest";
import { parseAddress, parseCode, SAMPLE_CODE } from "./connection";

test("a typed address must be https, on a home network too", () => {
  expect(parseAddress("mail.example.com")).toMatchObject({ url: "https://mail.example.com" });
  for (const raw of ["http://mail.example.com", "http://192.168.1.20", "http://localhost:8080", "http://nas.local"]) {
    expect(parseAddress(raw)).toBe("insecure");
  }
  expect(parseAddress("ftp://mail.example.com")).toBe("invalid");
  expect(parseAddress(" ")).toBe("empty");
});

test("a code needs https and a certificate fingerprint", () => {
  const code = { url: "https://192.168.1.20:8443", user: "me", sha256: "AB:".repeat(31) + "AB" };
  expect(parseCode(JSON.stringify(code))?.fingerprint).toBe("ab".repeat(32));
  expect(parseCode(SAMPLE_CODE)).not.toBeNull();
  for (const bad of [{ ...code, url: "http://192.168.1.20" }, { ...code, sha256: undefined }, { ...code, sha256: "ab" }, { ...code, user: "" }]) {
    expect(parseCode(JSON.stringify(bad))).toBeNull();
  }
  expect(parseCode("https://example.com")).toBeNull();
});
