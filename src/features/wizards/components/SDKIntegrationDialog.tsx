import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CodeBlock } from "@/components/ui/code-block";
import { Code2 } from "lucide-react";

interface SDKIntegrationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// SDK Integration content (from SPRIRE_FAQ_DATA)
const sdkIntegrationSteps = {
  python: [
    {
      label: "Step 1: Install AuthSec SDK",
      language: "bash",
      code: `pip install git+https://github.com/authsec-ai/sdk-authsec.git`,
    },
    {
      label: "Import Dependencies",
      language: "python",
      code: `from authsec_sdk import QuickStartSVID`,
    },
    {
      label: "Example Usage",
      language: "python",
      code: `from AuthSec_SDK import (
    mcp_tool, # unprotected tool decorator
    protected_by_AuthSec, # protected tool decorator
    run_mcp_server_with_oauth, # function to run MCP server with OAuth
    QuickStartSVID  # SPIRE workload identity
)

@mcp_tool(
    "get_spire_identity",
    description="Get current SPIRE workload identity (SPIFFE ID and certificate paths)",
    inputSchema={"type": "object", "properties": {}}
)
async def get_spire_identity(arguments: dict) -> list:
    """Get SPIRE workload identity information"""
    try:
        svid = await QuickStartSVID.initialize(socket_path="your/agent/path.sock")
        result = {
            "status": "success",
            "spiffe_id": svid.spiffe_id,
            "certificate": str(svid.cert_file_path),
            "private_key": str(svid.key_file_path),
            "ca_bundle": str(svid.ca_file_path),
            "auto_renewal": "enabled (30 min)"
        }
        return [{"type": "text", "text": json.dumps(result, indent=2)}]
    except RuntimeError as e:
        # SPIRE not enabled
        return [{"type": "text", "text": json.dumps({
            "status": "disabled",
            "message": str(e),
            "note": "To enable SPIRE, add 'spire_socket_path' parameter to run_mcp_server_with_oauth()"
        }, indent=2)}]
    except Exception as e:
        # SPIRE enabled but error occurred
        return [{"type": "text", "text": json.dumps({
            "status": "error",
            "error": str(e),
            "note": "SPIRE is enabled but agent connection failed"
        }, indent=2)}]`,
    },
    {
      label: "Main Server Entry Point",
      language: "python",
      code: `if __name__ == "__main__":
    import sys

    run_mcp_server_with_oauth(
        user_module=sys.modules[__name__],
        client_id="your_client_id",
        app_name="Secure MCP Server with AuthSec",
        host="0.0.0.0",
        port=3008,
    )`,
    },
  ],
  typescript: [
    {
      label: "Define Types",
      language: "typescript",
      code: `import axios from 'axios';

interface CreateClientPayload {
  name: string;
  description: string;
  type: 'mcp_server' | 'app' | 'api';
  active: boolean;
}

interface ClientResponse {
  client_id: string;
  client_secret: string;
  name: string;
  description: string;
}`,
    },
    {
      label: "Create Client Function",
      language: "typescript",
      code: `async function createClient(
  token: string,
  clientName: string,
  description: string
): Promise<ClientResponse | null> {
  const url = 'https://<your-api-host>/api/v1/clients';

  const headers = {
    'Authorization': \`Bearer \${token}\`,
    'Content-Type': 'application/json'
  };

  const payload: CreateClientPayload = {
    name: clientName,
    description: description,
    type: 'mcp_server',
    active: true
  };

  try {
    const response = await axios.post<ClientResponse>(url, payload, { headers });
    const client = response.data;

    console.log('Client created successfully!');
    console.log(\`Client ID: \${client.client_id}\`);
    console.log(\`Client Secret: \${client.client_secret}\`);

    return client;
  } catch (error) {
    console.error('Failed to create client:', error);
    return null;
  }
}`,
    },
    {
      label: "Usage",
      language: "typescript",
      code: `const token = 'your-access-token';
const client = await createClient(token, 'My MCP Server', 'Production MCP server');`,
    },
  ],
};

/** A step heading with its code sample. */
const StepBlock = ({ label, code, language }: { label: string; code: string; language: string }) => (
  <div className="space-y-1.5">
    <p className="text-[13px] font-semibold text-(--color-text)">{label}</p>
    <CodeBlock code={code} language={language} />
  </div>
);

export function SDKIntegrationDialog({
  open,
  onOpenChange,
}: SDKIntegrationDialogProps) {
  const [activeLanguage, setActiveLanguage] = useState("python");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="!max-w-none w-[65vw] max-h-[90vh] overflow-y-auto"
        data-dashboard="overview"
        data-sdk-surface="sdk-integration-dialog"
      >
        <DialogHeader className="sdk-editorial-soft-panel p-4">
          <DialogTitle className="text-lg font-semibold">
            How do I attest my workload?
          </DialogTitle>
          <DialogDescription>
            Learn how to attest your workload by programmatically integrating
            with the AuthSec SDK
          </DialogDescription>
        </DialogHeader>

        <Tabs value={activeLanguage} onValueChange={setActiveLanguage} className="mt-4">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="python" className="gap-2">
              <Code2 className="h-4 w-4" />
              Python
            </TabsTrigger>
            <TabsTrigger value="typescript" className="gap-2">
              <Code2 className="h-4 w-4" />
              TypeScript
            </TabsTrigger>
          </TabsList>

          <TabsContent value="python" className="mt-4 space-y-4">
            {sdkIntegrationSteps.python.map((step, index) => (
              <StepBlock key={index} label={step.label} code={step.code} language={step.language} />
            ))}
          </TabsContent>

          <TabsContent value="typescript" className="mt-4 space-y-4">
            {sdkIntegrationSteps.typescript.map((step, index) => (
              <StepBlock key={index} label={step.label} code={step.code} language={step.language} />
            ))}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
