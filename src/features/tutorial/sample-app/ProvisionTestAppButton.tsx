import { useState, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, FlaskConical, RotateCcw, Trash2 } from "lucide-react";
import { useAppDispatch } from "@/app/hooks";
import { useGetPlaygroundQuery } from "@/app/api/playgroundApi";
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

  // A server with the Playground switched on gives every workspace a real one; the sandbox is the fallback when it 404s.
  const playground = useGetPlaygroundQuery(undefined, { skip: tutorial });
  const exists = tutorial && hasSampleApp(getDemoDb());

  if (!tutorial && playground.data) {
    return (
      <Button variant="outline" className={ctaClass} onClick={() => navigate("/playground")}>
        <FlaskConical className="icon-sm" /> Playground
      </Button>
    );
  }

  const provision = () => {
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
