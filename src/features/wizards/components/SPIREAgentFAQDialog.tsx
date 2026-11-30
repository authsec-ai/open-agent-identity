import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { CodeBlock } from "@/components/ui/code-block";
import { SPIRE_FAQ_DATA } from "./spire-faq-data";

interface SPIREAgentFAQDialogProps {
  open: boolean;
  onDone: () => void;
  isFetching?: boolean;
}

/** The file a step's label names ("File: web-service/app.py"), if any. */
function fileFromLabel(label?: string): string | undefined {
  const m = label?.match(/^File:\s*(\S+)/);
  return m?.[1];
}

/** A highlighter language for a step, from the file it names or the code itself. */
function languageFor(code: string, file?: string): string {
  if (file) {
    if (/\.py$/.test(file)) return "python";
    if (/Dockerfile$/.test(file)) return "dockerfile";
    if (/\.ya?ml$/.test(file)) return "yaml";
    if (/\.json$/.test(file)) return "json";
    return "text";
  }
  const first = code.trimStart();
  if (/^apiVersion:/.test(first)) return "yaml";
  if (/^[{[]/.test(first)) return "json";
  if (/^\d+\.\s/.test(first) || /^spiffe:\/\//.test(first) || /[├└]/.test(code)) return "text";
  return "bash";
}

/** A step heading with its code sample or screenshot. */
const StepBlock = ({ label, code, image, imageAlt }: { label?: string; code?: string; image?: string; imageAlt?: string }) => {
  const file = fileFromLabel(label);
  return (
    <div className="space-y-1.5">
      {label ? <p className="text-[13px] font-semibold text-(--color-text)">{label}</p> : null}
      {image ? (
        <img
          src={image}
          alt={imageAlt || label || "Screenshot"}
          className="h-auto w-full rounded-lg border border-(--color-border-subtle)"
        />
      ) : code ? (
        <CodeBlock code={code} language={languageFor(code, file)} title={file} />
      ) : null}
    </div>
  );
};

export function SPIREAgentFAQDialog({
  open,
  onDone,
  isFetching = false,
}: SPIREAgentFAQDialogProps) {
  const [activeSubTab, setActiveSubTab] = useState<number>(0);

  // Prevent closing via backdrop or escape key
  const handleOpenChange = (isOpen: boolean) => {
    // Only allow programmatic close via "Done" button
    if (!isOpen) {
      return; // Prevent closing
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="!max-w-none w-[65vw] max-h-[90vh] overflow-y-auto"
        onEscapeKeyDown={(e) => e.preventDefault()} // Prevent ESC close
        onPointerDownOutside={(e) => e.preventDefault()} // Prevent backdrop close
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">
            SPIRE Agent Setup Guide
          </DialogTitle>
          <DialogDescription>
            Deploy a SPIRE agent to your infrastructure using Kubernetes,
            Docker, or VM. Once deployed, click "Done" to verify and continue.
          </DialogDescription>
        </DialogHeader>

        {/* Render FAQ tabs */}
        <Tabs
          value={String(activeSubTab)}
          onValueChange={(v) => setActiveSubTab(Number(v))}
          className="mt-4"
        >
          <TabsList
            className="grid w-full"
            style={{
              gridTemplateColumns: `repeat(${SPIRE_FAQ_DATA.length}, 1fr)`,
            }}
          >
            {SPIRE_FAQ_DATA.map((faq, idx) => (
              <TabsTrigger key={idx} value={String(idx)}>
                {faq.question
                  .replace("How do I deploy my agent and workloads on ", "")
                  .replace("How do I deploy my agent on ", "")
                  .replace("?", "")
                  .replace("kubernetes cluster", "Kubernetes")
                  .replace("docker", "Docker")
                  .replace("VM(Virtual Machine)", "VM")}
              </TabsTrigger>
            ))}
          </TabsList>

          {SPIRE_FAQ_DATA.map((faq, faqIdx) => (
            <TabsContent
              key={faqIdx}
              value={String(faqIdx)}
              className="mt-4 space-y-4"
            >
              {faq.code?.python.map((method, methodIdx) => (
                <div key={methodIdx} className="space-y-4">
                  <h3 className="font-semibold text-sm">{method.methodName}</h3>
                  {method.steps.map((step, stepIdx) => (
                    <StepBlock
                      key={stepIdx}
                      label={step.label}
                      code={step.code}
                      image={step.image}
                      imageAlt={step.imageAlt}
                    />
                  ))}
                </div>
              ))}
            </TabsContent>
          ))}
        </Tabs>

        {/* Custom footer with "Done" button */}
        <DialogFooter>
          <Button
            onClick={onDone}
            disabled={isFetching}
            className="bg-black text-white hover:bg-black/90 dark:bg-white dark:text-black dark:hover:bg-white/90"
          >
            {isFetching ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Verifying...
              </>
            ) : (
              <>Done</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
