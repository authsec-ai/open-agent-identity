/**
 * How apps get a client ID for this application. Lives on the Clients tab; the
 * Setup page shows a one-line summary that links here.
 */

import { useEffect, useState } from "react";
import { Settings2 } from "lucide-react";
import { toast } from "react-hot-toast";

import { useUpdateResourceServerMutation, type ResourceServer } from "@/app/api/resourceServersApi";
import { cn } from "@/lib/utils";

import { DEFAULT_REGISTRATION_MODES, REGISTRATION_MODES } from "../registrationModes";

export function ClientRegistrationSettings({ application }: { application: ResourceServer }) {
  const [updateRS, { isLoading: saving }] = useUpdateResourceServerMutation();
  const [modes, setModes] = useState<string[]>(application.registration_modes ?? DEFAULT_REGISTRATION_MODES);

  useEffect(() => {
    setModes(application.registration_modes ?? DEFAULT_REGISTRATION_MODES);
  }, [application.registration_modes]);

  const toggle = async (mode: string) => {
    const previous = modes;
    const next = modes.includes(mode) ? modes.filter((m) => m !== mode) : [...modes, mode];
    setModes(next);
    try {
      await updateRS({ id: application.id, body: { registration_modes: next } }).unwrap();
      toast.success("Saved how apps can connect.");
    } catch {
      setModes(previous);
      toast.error("Couldn't save. Try again.");
    }
  };

  return (
    <section aria-labelledby="client-registration-heading" className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <Settings2 className="size-4" aria-hidden />
        </span>
        <div>
          <h3 id="client-registration-heading" className="text-[15px] font-semibold text-slate-950">
            How apps connect
          </h3>
          <p className="text-sm text-slate-500">Choose how AI apps like Claude or Cursor get access to this server.</p>
        </div>
      </div>
      <div className="space-y-3">
        {REGISTRATION_MODES.map((m) => {
          const enabled = modes.includes(m.mode);
          return (
            <div
              key={m.mode}
              className={cn(
                "flex items-start gap-4 rounded-lg border px-4 py-3 transition-colors",
                enabled ? "border-blue-200 bg-blue-50/60" : "border-slate-200 bg-white",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-slate-900">
                  {m.label} <span className="ml-1 font-mono text-[11px] font-normal text-slate-500">{m.caption}</span>
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{m.description}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={m.label}
                disabled={saving}
                onClick={() => void toggle(m.mode)}
                className={cn(
                  "relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50",
                  enabled ? "bg-blue-600" : "bg-slate-200",
                )}
              >
                <span
                  className={cn(
                    "pointer-events-none inline-block size-4 rounded-full bg-white shadow-sm transition-transform",
                    enabled ? "translate-x-4" : "translate-x-0",
                  )}
                />
              </button>
            </div>
          );
        })}
      </div>
      {modes.length === 0 ? (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          Nothing is turned on, so no app can connect to this server.
        </p>
      ) : null}
    </section>
  );
}
