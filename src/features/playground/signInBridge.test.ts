import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { answerSignInRequests, usePlaygroundSignIn } from "./signInBridge";

const origin = window.location.origin;
const sam = { name: "Sam", email: "sam@playground.invalid", password: "test-password" };

function message(data: unknown, source: unknown, from = origin) {
  return new MessageEvent("message", { data, origin: from, source: source as Window });
}

describe("answerSignInRequests (the chat)", () => {
  it("answers only the pop-up it opened, on its own origin", () => {
    const popup = { postMessage: vi.fn() };
    const stranger = { postMessage: vi.fn() };
    const stop = answerSignInRequests(
      () => popup as unknown as Window,
      () => sam,
    );
    const ask = { type: "authsec.playground.sign-in.request" };

    window.dispatchEvent(message(ask, stranger));
    window.dispatchEvent(message(ask, popup, "https://evil.example"));
    window.dispatchEvent(message({ type: "something else" }, popup));
    expect(popup.postMessage).not.toHaveBeenCalled();
    expect(stranger.postMessage).not.toHaveBeenCalled();

    window.dispatchEvent(message(ask, popup));
    expect(popup.postMessage).toHaveBeenCalledWith({ type: "authsec.playground.sign-in", ...sam }, origin);

    stop();
    window.dispatchEvent(message(ask, popup));
    expect(popup.postMessage).toHaveBeenCalledTimes(1);
  });
});

describe("usePlaygroundSignIn (the login pop-up)", () => {
  afterEach(() => {
    Object.defineProperty(window, "opener", { value: null, configurable: true });
  });

  it("does nothing without an opener (a real user's sign-in)", () => {
    Object.defineProperty(window, "opener", { value: null, configurable: true });
    const { result } = renderHook(() => usePlaygroundSignIn());
    expect(result.current).toBeNull();
  });

  it("asks its opener and takes only the opener's answer", () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { value: opener, configurable: true });
    const { result } = renderHook(() => usePlaygroundSignIn());
    expect(opener.postMessage).toHaveBeenCalledWith({ type: "authsec.playground.sign-in.request" }, origin);

    act(() => {
      window.dispatchEvent(message({ type: "authsec.playground.sign-in", ...sam }, { postMessage: vi.fn() }));
      window.dispatchEvent(message({ type: "authsec.playground.sign-in", ...sam }, opener, "https://evil.example"));
    });
    expect(result.current).toBeNull();

    act(() => {
      window.dispatchEvent(message({ type: "authsec.playground.sign-in", ...sam }, opener));
    });
    expect(result.current).toEqual(sam);
  });
});

describe("roughDuration", () => {
  it("says it the way a person would", async () => {
    const { roughDuration } = await import("./chat/useNotesAgent");
    expect(roughDuration(59.9 * 60_000)).toBe("1 hour");
    expect(roughDuration(30 * 60_000)).toBe("30 minutes");
    expect(roughDuration(23.99 * 3_600_000)).toBe("1 day");
    expect(roughDuration(7 * 86_400_000 - 5_000)).toBe("7 days");
  });
});
