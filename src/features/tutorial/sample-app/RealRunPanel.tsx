import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useWalkState, walk } from "../walkthroughs/model";
import { REAL_WALKTHROUGH, REAL_WALKTHROUGH_ID } from "./realWalkthrough";
import { Ban, CheckCircle2, Clock, ExternalLink, Loader2, LogIn, RotateCcw, ShieldCheck, ShieldX } from "lucide-react";
import { useAppDispatch } from "@/app/hooks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";
import {
  bindRealTour,
  callTool,
  checkGrant,
  connected,
  consentRevoked,
  freshTestApp,
  loadSampleServer,
  revokeSamConsent,
  sampleArgs,
  samConsent,
  samRole,
  serverTools,
  signedIn,
  signInAsSam,
  tokenScopes,
  useRealTour,
  waitingForApproval,
} from "./realTour";

function Section({ n, title, done, children, tour }: { n: number; title: string; done: boolean; children: React.ReactNode; tour: string }) {
  return (
    <section data-tour={tour} className="rounded-lg border border-(--color-border-subtle) bg-(--color-surface-raised) p-3">
      <h4 className="flex items-center gap-2 text-[13px] font-semibold">
        {done ? <CheckCircle2 className="size-4 text-(--color-success)" /> : <span className="grid size-4 place-items-center rounded-full border text-[10px]">{n}</span>}
        {title}
      </h4>
      <div className="mt-2 pl-6 text-[13px]">{children}</div>
    </section>
  );
}

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : null);

/** What Sam allowed on AuthSec's consent screen, and until when. */
function ConsentBox() {
  const s = useRealTour();
  const c = samConsent(s);
  const until = when(c?.until);
  const scopes = c?.scopes ?? [];
  return (
    <div data-tour="live-consent" className="rounded-md border border-(--color-border-subtle) p-2 text-[12px]">
      <p className="font-medium text-foreground">Sam's consent</p>
      {!c ? (
        <p className="mt-0.5 text-muted-foreground">AuthSec didn't report a consent decision for this sign-in.</p>
      ) : (
        <>
          <p className="mt-0.5 text-muted-foreground">
            {c.choice === "now"
              ? "Sam allowed the agent on the consent screen just now."
              : c.choice === "earlier"
                ? "Sam had already allowed the agent, so AuthSec skipped the consent screen."
                : "Sam allowed the agent for this sign-in only; the next one asks again."}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-1">
            {scopes.length ? scopes.map((sc) => (
              <Badge key={sc} variant="outline" className="font-mono text-[11px]">{sc}</Badge>
            )) : <span className="text-muted-foreground">no scopes listed</span>}
            {until ? <span className="text-muted-foreground">· {c.time_limited ? "until" : "remembered until"} {until}</span> : null}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * The Test tab of the Playground's sample server: the live path the guided
 * tour walks (sign in and consent → approve → Sam's consent on the server →
 * tools → revoke that consent), one section per step.
 */
export function RealRunPanel({ appId }: { appId: string }) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const walkState = useWalkState();
  const s = useRealTour();
  useEffect(() => {
    bindRealTour(dispatch);
    if (!s.server) void loadSampleServer().catch(() => undefined);
  }, [dispatch, s.server]);

  const isSignedIn = signedIn(s);
  const pending = waitingForApproval(s);
  const ready = connected(s);
  const isRevoked = consentRevoked(s);
  const tools = serverTools(s);
  const scopes = tokenScopes(s);
  const busy = !!s.busy;
  const grant = s.grant;

  // Consent is revoked on the Consent Grants tab: re-read it while the agent is connected.
  useEffect(() => {
    if (!ready && !grant) return;
    const t = window.setInterval(() => {
      if (!document.hidden) void checkGrant().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(t);
  }, [ready, grant]);

  /** To another tab of this app; a running tour moves to that step, which opens the page itself. */
  const goTo = (stepId: string, tab: string) => () => {
    const at = REAL_WALKTHROUGH.steps.findIndex((x) => x.id === stepId);
    if (walkState.activeId === REAL_WALKTHROUGH_ID && !walkState.finished && at >= 0) {
      walk.resume();
      walk.goTo(at);
    } else {
      navigate(`/applications/${appId}/${tab}`);
    }
  };
  const goApprove = goTo("approve", "connections");

  const signIn = () => {
    // Opened from the click, or the browser blocks it.
    const popup = window.open("about:blank", "authsec-tour-signin", "width=520,height=720");
    void signInAsSam(popup);
  };

  return (
    <div className="space-y-3">
      {s.error ? (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-[13px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{s.error}</p>
      ) : null}

      <Section n={1} tour="live-signin" title="Sam signs in and allows the agent" done={isSignedIn}>
        {isSignedIn ? (
          <div className="space-y-2">
            <p className="text-muted-foreground">Signed in as Sam. The agent holds an ID token, not Sam's password.</p>
            <ConsentBox />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" className="text-white" onClick={signIn} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
              {busy ? s.busy : "Sign in as Sam"}
            </Button>
            {s.signInUrl ? (
              <a href={s.signInUrl} target="authsec-tour-signin" className="inline-flex items-center gap-1 text-(--color-primary) hover:underline">
                Open the sign-in page <ExternalLink className="size-3" />
              </a>
            ) : null}
            {s.signInUrl && s.sam ? (
              <div className="mt-1 w-full rounded-md border border-(--color-primary-soft-strong) bg-(--color-primary-soft) p-2">
                <p className="text-[12px] text-muted-foreground">Sign in on the pop-up as Sam, the test user:</p>
                <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-0.5 font-mono text-[12px]">
                  <dt className="text-muted-foreground">Email</dt>
                  <dd className="flex items-center gap-1">
                    {s.sam.email} <CopyButton text={s.sam.email} variant="ghost" />
                  </dd>
                  <dt className="text-muted-foreground">Password</dt>
                  <dd className="flex items-center gap-1">
                    {s.sam.password} <CopyButton text={s.sam.password} variant="ghost" />
                  </dd>
                </dl>
              </div>
            ) : null}
          </div>
        )}
      </Section>

      <Section n={2} tour="live-approval" title="An admin approves the agent" done={ready || isRevoked}>
        {pending ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
              <Clock className="size-4" /> AuthSec is holding the token: this agent is new here and needs an admin's approval.
            </p>
            <Button size="sm" variant="outline" onClick={goApprove}>
              Approve it in Connections
            </Button>
          </div>
        ) : ready || isRevoked ? (
          <p className="text-muted-foreground">{s.neededApproval ? "Approved. The agent got its token right away." : "The agent was already approved here."}</p>
        ) : (
          <p className="text-muted-foreground">{s.busy && isSignedIn ? s.busy : "After the sign-in, the agent asks this server for access."}</p>
        )}
      </Section>

      <Section n={3} tour="live-grant" title="Sam's consent on this server" done={!!grant}>
        {grant ? (
          <div className="space-y-2">
            <p className="flex flex-wrap items-center gap-1">
              {grant.revoked_at ? <ShieldX className="size-4 text-destructive" /> : <ShieldCheck className="size-4 text-(--color-success)" />}
              <span className="text-muted-foreground">
                {grant.revoked_at ? `Revoked ${when(grant.revoked_at)}.` : `Sam lets the agent use this server until ${when(grant.expires_at)}:`}
              </span>
              {grant.granted_scopes.map((sc) => (
                <Badge key={sc} variant="outline" className="font-mono text-[11px]">{sc}</Badge>
              ))}
            </p>
            <Button size="sm" variant="outline" onClick={goTo("grant", "consent-grants")}>
              See it in Consent Grants
            </Button>
          </div>
        ) : (
          <p className="text-muted-foreground">
            {ready ? "Looking for Sam's consent…" : "When the agent gets its token, AuthSec records Sam's consent on this server."}
          </p>
        )}
      </Section>

      <Section n={4} tour="live-tools" title="What the agent may do" done={s.calls.length > 0}>
        {ready || isRevoked ? (
          <div className="space-y-2">
            <p className="text-muted-foreground">
              Sam's role: <span className="font-medium text-foreground">{samRole(s)?.name ?? "none"}</span> · Token scopes:{" "}
              {scopes.map((sc) => (
                <Badge key={sc} variant="outline" className="mr-1 font-mono text-[11px]">{sc}</Badge>
              ))}
              — from Sam's role. Try a tool:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {tools.map((t) => (
                <Button key={t.name} size="sm" variant="outline" disabled={busy} onClick={() => void callTool(t.name, sampleArgs(t.name))}>
                  {t.name}
                </Button>
              ))}
            </div>
            {s.calls.length > 0 ? (
              <ul className="space-y-1">
                {s.calls.map((c, i) => {
                  const ok = c.http_status < 400 && !(c.response as { result?: { isError?: boolean } })?.result?.isError;
                  return (
                    <li key={`${c.called_at}-${i}`} className={cn("flex flex-wrap items-center gap-2 rounded border px-2 py-1 text-[12px]", ok ? "border-emerald-600/30" : "border-destructive/30")}>
                      {ok ? <CheckCircle2 className="size-3.5 text-emerald-600" /> : <ShieldX className="size-3.5 text-destructive" />}
                      <span className="font-mono font-medium">{c.tool}</span>
                      <span className="font-mono text-muted-foreground">HTTP {c.http_status}</span>
                      <span className="text-muted-foreground">{ok ? "allowed" : c.reason || "refused"}</span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        ) : (
          <p className="text-muted-foreground">Once approved, the agent lists the server's tools here.</p>
        )}
      </Section>

      <Section n={5} tour="live-revoke" title="Revoke Sam's consent" done={isRevoked && s.triedAfterRevoke && !busy}>
        {isRevoked ? (
          <p className="text-muted-foreground">
            {s.triedAfterRevoke && !busy
              ? "Consent revoked. AuthSec cancelled the agent's token, so its next call above was refused. It needs Sam to sign in and consent again."
              : "Consent revoked. The agent is trying the server again…"}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={!grant} onClick={goTo("revoke", "consent-grants")}>
              Revoke it in Consent Grants
            </Button>
            <Button size="sm" variant="ghost" disabled={!grant || busy} onClick={() => void revokeSamConsent()}>
              <Ban className="size-4" /> Revoke here
            </Button>
          </div>
        )}
      </Section>

      {isSignedIn ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void freshTestApp(true).catch(() => undefined)}
          className="text-muted-foreground"
        >
          <RotateCcw className="size-3.5" /> Start the run over (a new agent to approve, Sam signs in again)
        </Button>
      ) : null}
    </div>
  );
}
