import { useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, FlaskConical, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "react-hot-toast";
import { useAppDispatch } from "@/app/hooks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSetTutorialMode, useTutorialMode } from "@/hooks/useTutorialMode";
import { demoVersion, getDemoDb, notifyDemoChange, subscribeDemo } from "../demo/state";
import { refreshDemoQueries } from "../refresh";
import { useWalkState, walk } from "../walkthroughs/model";
import { startWalkthrough } from "../walkthroughs/start";
import { useGetPlaygroundServersQuery, type PlaygroundServer } from "@/app/api/playgroundApi";
import { cancelLiveRun } from "./liveRun";
import { bindRealTour, freshTestApp, getRealTour, setRealTourServer } from "./realTour";
import { REAL_WALKTHROUGH, REAL_WALKTHROUGH_ID } from "./realWalkthrough";
import { hasSampleApp, removeSampleApp, requestSampleProvision } from "./provision";
import { SAMPLE_APP, SAMPLE_APP_ID, SAMPLE_WALKTHROUGH_ID } from "./sampleData";
import { SAMPLE_WALKTHROUGH } from "./walkthrough";

const SETUP_PATH = `/applications/${SAMPLE_APP_ID}/setup`;
const TEST_PATH = `/applications/${SAMPLE_APP_ID}/test`;

/**
 * Provisions the sample MCP app in the Tutorial sandbox and starts its guided
 * tour. Once it exists, the button offers resume, reset and remove instead.
 */
interface Props {
  /** "header" renders a compact, filled call-to-action for the top bar. */
  placement?: "header" | "page";
}

export function ProvisionTestAppButton({ placement = "page" }: Props) {
  const inHeader = placement === "header";
  // A tinted secondary action: the page's own primary button (e.g. "Create application") stays the main call to action.
  const ctaClass = inHeader
    ? "h-8 gap-1.5 rounded-full border border-(--color-primary-soft-strong) bg-(--color-primary-soft) px-3.5 text-[13px] font-semibold text-(--color-primary) shadow-none hover:bg-(--color-primary-soft-strong) [&_svg]:text-(--color-primary)"
    : undefined;
  const tutorial = useTutorialMode();
  const setTutorialMode = useSetTutorialMode();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const walkState = useWalkState();
  const [confirmOpen, setConfirmOpen] = useState(false);
  useSyncExternalStore(subscribeDemo, demoVersion);

  // Outside Tutorial mode, the Playground's real sample server is the test app.
  const { data: playground } = useGetPlaygroundServersQuery(undefined, { skip: tutorial });
  const realServer = tutorial ? undefined : playground?.servers.find((s) => s.sample);

  const exists = tutorial && hasSampleApp(getDemoDb());

  if (realServer) return <RealTestAppButton server={realServer} className={ctaClass} />;

  const provision = () => {
    cancelLiveRun();
    if (!tutorial) {
      // The store provisions the app and starts the tour right after the sandbox is built.
      requestSampleProvision();
      setTutorialMode(true);
    } else {
      startWalkthrough(SAMPLE_WALKTHROUGH_ID, dispatch);
    }
    setConfirmOpen(false);
    navigate(SETUP_PATH);
  };

  /** Jumps the tour to its Test step so the Sample run panel is highlighted, not a stale earlier step. */
  const openSampleRun = () => {
    if (walkState.activeId !== SAMPLE_WALKTHROUGH_ID || walkState.finished) walk.start(SAMPLE_WALKTHROUGH_ID);
    walk.resume();
    const testStep = SAMPLE_WALKTHROUGH.steps.findIndex((s) => s.id === "test");
    if (testStep >= 0) walk.goTo(testStep);
    navigate(TEST_PATH);
  };

  const remove = () => {
    cancelLiveRun();
    removeSampleApp(getDemoDb());
    if (walkState.activeId === SAMPLE_WALKTHROUGH_ID) walk.exit();
    notifyDemoChange();
    refreshDemoQueries(dispatch);
    navigate("/applications");
  };

  if (exists) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className={ctaClass}>
            <FlaskConical className="icon-sm" /> Test app <ChevronDown className="icon-sm opacity-80" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={openSampleRun}>
            <FlaskConical className="icon-sm" /> Open sample run
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={provision}>
            <RotateCcw className="icon-sm" /> Reset test app
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={remove} className="text-(--color-danger)">
            <Trash2 className="icon-sm" /> Remove test app
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <>
      <Button
        variant="outline"
        className={ctaClass}
        onClick={() => (tutorial ? provision() : setConfirmOpen(true))}
      >
        <FlaskConical className="icon-sm" /> Provision test app
      </Button>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent data-cr className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Provision a test app?</DialogTitle>
            <DialogDescription>
              AuthSec will open a sandbox and set up {SAMPLE_APP.name}, a sample MCP server with tools, scopes, roles, a user and
              an agent. A guided tour then takes you through each screen and a live sign-in and tool call. It takes under ten
              minutes.
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            The sandbox is Tutorial mode: nothing in it reaches your real applications or users. Turn Tutorial mode off at any
            time to return to your workspace.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button className="text-white" onClick={provision}>
              <FlaskConical className="icon-sm" /> Provision and start tour
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * The test app on the real workspace: the Playground's sample MCP server, a
 * real app in Applications. The tour walks its screens, then a live sign-in,
 * approval, tool calls and revoke. Reset puts the Playground back to its
 * starting point; other applications are never touched.
 */
function RealTestAppButton({ server, className }: { server: PlaygroundServer; className?: string }) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const walkState = useWalkState();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const touring = walkState.activeId === REAL_WALKTHROUGH_ID && !walkState.finished;

  /**
   * Every tour starts on a clean test app: a new agent that needs approval,
   * a Sam who consents again and has no role yet (the Access step sets it).
   */
  const start = async (): Promise<boolean> => {
    bindRealTour(dispatch);
    setRealTourServer(server);
    setResetting(true);
    try {
      await freshTestApp(false);
    } catch {
      toast.error("Couldn't reset the test app.");
      return false;
    } finally {
      setResetting(false);
    }
    startWalkthrough(REAL_WALKTHROUGH_ID, dispatch);
    setConfirmOpen(false);
    navigate(`/applications/${getRealTour().server?.id ?? server.id}/setup`);
    return true;
  };

  const openTest = () => {
    bindRealTour(dispatch);
    setRealTourServer(server);
    if (!touring) walk.start(REAL_WALKTHROUGH_ID);
    walk.resume();
    const at = REAL_WALKTHROUGH.steps.findIndex((s) => s.id === "sign-in");
    if (at >= 0 && (!touring || walkState.step < at)) walk.goTo(at);
    navigate(`/applications/${server.id}/test`);
  };

  const reset = async () => {
    if (await start()) toast.success("Test app reset: a new agent to approve, a new sign-in for Sam, first notes.");
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className={className}>
            <FlaskConical className="icon-sm" /> Test app <ChevronDown className="icon-sm opacity-80" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => (touring ? walk.resume() : setConfirmOpen(true))}>
            <FlaskConical className="icon-sm" /> {touring ? "Resume the tour" : "Start the guided tour"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={openTest}>
            <FlaskConical className="icon-sm" /> Go to the live run
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void reset()} disabled={resetting}>
            <RotateCcw className="icon-sm" /> Reset test app
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent data-cr className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Tour the test app?</DialogTitle>
            <DialogDescription>
              {server.name} is a sample MCP server already set up in your workspace, with tools, scopes, roles, a test user
              (Sam) and an agent. The tour shows each screen, then Sam signs in and consents for real, you approve the agent,
              it uses the tools Sam's role allows, and you revoke Sam's consent.
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Starting resets the test app (a new agent, a new sign-in for Sam). It takes under ten minutes. Your other
            applications aren't touched.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button className="text-white" onClick={() => void start()} disabled={resetting}>
              <FlaskConical className="icon-sm" /> {resetting ? "Resetting…" : "Start the tour"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
