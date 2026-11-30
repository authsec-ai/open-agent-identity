import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { CodeBlock } from "@/components/ui/code-block";
import { ExternalLink, Code } from "lucide-react";
import type { RoleFormData } from "../types";
import { DOCS } from "@/lib/docs";

interface SDKSnippetProps {
  roleData: RoleFormData;
  className?: string;
}

export function SDKSnippet({ roleData, className }: SDKSnippetProps) {
  const generatePythonCode = () => {
    const roleId = roleData.roleId || "NEW_ROLE";
    const grants = roleData.grants.map((grant) => {
      const scopesStr = grant.scopes.map((s) => `"${s}"`).join(",");
      return `        {"resource": "${grant.resource}", "scopes": [${scopesStr}]}`;
    });

    const grantsStr = grants.length > 0 ? grants.join(",\n") : "        # No grants configured yet";

    return `from authsec import RBAC

rbac = RBAC(workspace_id="acme-prod")

role = rbac.create_role(
    role_id   = "${roleId}",
    grants    = [
${grantsStr}
    ]
)`;
  };

  const handleDocsClick = () => {
    // Open docs in new tab
    window.open(DOCS.rolesAndAccess, "_blank", "noopener,noreferrer");
  };

  return (
    <Card className={className}>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <Code className="h-5 w-5 text-primary" />
          </div>
          <div>
            <CardTitle className="text-xl font-semibold text-foreground">
              Role SDK Integration Code
            </CardTitle>
            <CardDescription className="text-base text-foreground">
              Copy and paste this code into your application. Updates automatically as you configure
              role settings.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <CodeBlock language="python" code={generatePythonCode()} />

        <div className="flex items-center gap-2 mt-4">
          <span className="font-mono text-xs text-foreground">Role ID:</span>
          <span className="font-mono text-xs bg-muted px-2 py-1 rounded select-all">
            {roleData.roleId || "NEW_ROLE"}
          </span>
          <span className="font-mono text-xs text-foreground">•</span>
          <span className="font-mono text-xs text-foreground">
            {roleData.grants.length} grant{roleData.grants.length !== 1 ? "s" : ""}
          </span>
          <button
            className="p-1 rounded hover:bg-accent ml-auto"
            onClick={handleDocsClick}
            aria-label="Open documentation"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
        </div>
      </CardContent>
    </Card>
  );
}
