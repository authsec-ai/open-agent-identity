import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import {
  playgroundErrorMessage,
  useGetPlaygroundRunQuery,
  useStartPlaygroundRunMutation,
  type PlaygroundPersonId,
} from "@/app/api/playgroundApi";

const RUN_KEY = "authsec.playground.run";
/** The callback page posts this to window.opener once the sign-in finishes. */
const CALLBACK_MESSAGE = "authsec-playground-run";

function readRunId(): string | null {
  try {
    return sessionStorage.getItem(RUN_KEY);
  } catch {
    return null;
  }
}

function writeRunId(id: string | null) {
  try {
    if (id) sessionStorage.setItem(RUN_KEY, id);
    else sessionStorage.removeItem(RUN_KEY);
  } catch {
    // Private windows can refuse storage; the run just won't survive a reload.
  }
}

/** A centred popup for AuthSec's hosted sign-in. */
function openSignInPopup(url: string): Window | null {
  const w = 480;
  const h = 720;
  const left = Math.max(0, window.screenX + (window.outerWidth - w) / 2);
  const top = Math.max(0, window.screenY + (window.outerHeight - h) / 2);
  return window.open(url, "authsec-playground-signin", `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
}

/**
 * The current Playground run: starting one opens the sign-in popup, and the run
 * is re-read when the callback page reports back (or, as a fallback, every
 * 1.5s while the popup is open). The run id survives a page reload.
 */
export function usePlaygroundRun() {
  const [runId, setRunId] = useState<string | null>(readRunId);
  const [waiting, setWaiting] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const [start, { isLoading: starting }] = useStartPlaygroundRunMutation();

  const query = useGetPlaygroundRunQuery(runId ?? "", {
    skip: !runId,
    pollingInterval: waiting ? 1500 : 0,
  });
  const { refetch } = query;
  // A skipped query keeps its last result, so after "New run" the old run would linger: only trust data for the current id.
  const run = runId && query.data?.run.id === runId ? query.data.run : undefined;

  // A run that expired or was pruned is gone for good: forget it.
  const runStatus = (query.error as { status?: number } | undefined)?.status;
  useEffect(() => {
    if (runStatus === 404 || runStatus === 410) {
      writeRunId(null);
      setRunId(null);
      setWaiting(false);
    }
  }, [runStatus]);

  // The callback page's message is only a nudge to re-read the run; the run itself comes from the server.
  useEffect(() => {
    if (!runId) return;
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; run_id?: string; ok?: boolean } | null;
      if (data?.type !== CALLBACK_MESSAGE || data.run_id !== runId) return;
      setWaiting(false);
      void refetch();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [runId, refetch]);

  // Stop polling once sign-in has an outcome, or the popup was closed without one.
  const signIn = run?.steps.sign_in;
  useEffect(() => {
    if (!waiting) return;
    if (signIn) {
      setWaiting(false);
      return;
    }
    const timer = window.setInterval(() => {
      if (popupRef.current?.closed) {
        setWaiting(false);
        void refetch();
      }
    }, 800);
    return () => window.clearInterval(timer);
  }, [waiting, signIn, refetch]);

  const startRun = useCallback(
    async (person: PlaygroundPersonId) => {
      // Open the window inside the click so popup blockers allow it, then point it at AuthSec.
      const popup = openSignInPopup("about:blank");
      try {
        const res = await start(person).unwrap();
        writeRunId(res.run.id);
        setRunId(res.run.id);
        if (popup && !popup.closed) {
          popup.location.href = res.authorize_url;
          popupRef.current = popup;
        } else {
          popupRef.current = openSignInPopup(res.authorize_url);
          if (!popupRef.current) toast.error("Your browser blocked the sign-in window. Allow pop-ups for this site and try again.");
        }
        setWaiting(true);
      } catch (err) {
        popup?.close();
        toast.error(playgroundErrorMessage(err));
      }
    },
    [start],
  );

  const clearRun = useCallback(() => {
    writeRunId(null);
    setRunId(null);
    setWaiting(false);
  }, []);

  return { runId, run, loading: query.isFetching && !run, starting, waiting, startRun, clearRun, refetch };
}
