import { describe, expect, it } from "vitest";
import { applyDefaultHeaders } from "./baseApi";

describe("applyDefaultHeaders", () => {
  it("adds the console session token when the request brings none", () => {
    const h = applyDefaultHeaders(new Headers(), "admin-token");
    expect(h.get("Authorization")).toBe("Bearer admin-token");
    expect(h.get("Content-Type")).toBe("application/json");
  });

  it("keeps a token the request set itself (hosted sign-in completes as the person who signed in, not the admin)", () => {
    const h = applyDefaultHeaders(new Headers({ Authorization: "Bearer sam-token" }), "admin-token");
    expect(h.get("Authorization")).toBe("Bearer sam-token");
  });

  it("sends no Authorization without a session or a request token", () => {
    expect(applyDefaultHeaders(new Headers(), undefined).has("Authorization")).toBe(false);
  });

  it("keeps an explicit Content-Type", () => {
    const h = applyDefaultHeaders(new Headers({ "Content-Type": "application/x-www-form-urlencoded" }), "t");
    expect(h.get("Content-Type")).toBe("application/x-www-form-urlencoded");
  });
});
