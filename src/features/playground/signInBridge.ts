import { useEffect, useState } from "react";

/**
 * The Playground's test sign-in, handed from the chat to AuthSec's login
 * pop-up it opened, so the person can fill it in with one click.
 *
 * Only the window that opened the pop-up can answer, and only on this
 * console's own origin: the pop-up asks its opener, and the chat answers only
 * the pop-up it opened itself, while it is waiting for that sign-in. The
 * password never travels through the server or the URL. Anyone else on the
 * login page (a real user) sees nothing.
 */

const REQUEST = "authsec.playground.sign-in.request";
const ANSWER = "authsec.playground.sign-in";

export interface PlaygroundSignIn {
  name: string;
  email: string;
  password: string;
}

/** In the chat: answer the login pop-up it opened. Returns the cleanup. */
export function answerSignInRequests(popup: () => Window | null, signIn: () => PlaygroundSignIn | null): () => void {
  const onMessage = (e: MessageEvent) => {
    const win = popup();
    if (!win || e.source !== win || e.origin !== window.location.origin) return;
    if ((e.data as { type?: string } | null)?.type !== REQUEST) return;
    const creds = signIn();
    if (creds) win.postMessage({ type: ANSWER, ...creds }, window.location.origin);
  };
  window.addEventListener("message", onMessage);
  return () => window.removeEventListener("message", onMessage);
}

/** On the login page: the test sign-in, if the Playground chat opened this pop-up. */
export function usePlaygroundSignIn(): PlaygroundSignIn | null {
  const [signIn, setSignIn] = useState<PlaygroundSignIn | null>(null);
  useEffect(() => {
    const opener = window.opener as Window | null;
    if (!opener || opener === window) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== opener || e.origin !== window.location.origin) return;
      const d = e.data as Partial<PlaygroundSignIn> & { type?: string };
      if (d?.type === ANSWER && d.email && d.password && d.name) {
        setSignIn({ name: d.name, email: d.email, password: d.password });
      }
    };
    window.addEventListener("message", onMessage);
    // Ask a few times: the chat may still be catching up.
    const ask = () => {
      try {
        opener.postMessage({ type: REQUEST }, window.location.origin);
      } catch {
        /* the opener went away */
      }
    };
    ask();
    const timers = [600, 1500, 3000].map((ms) => window.setTimeout(ask, ms));
    return () => {
      window.removeEventListener("message", onMessage);
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);
  return signIn;
}
