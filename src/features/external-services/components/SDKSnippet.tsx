import { ExternalLink } from "lucide-react";
import { CodeBlock } from "@/components/ui/code-block";
import { cn } from "../../../lib/utils";
import type { ExternalServiceFormData } from "../types";

interface SDKSnippetProps {
  serviceData: ExternalServiceFormData;
  className?: string;
}

export function SDKSnippet({ serviceData, className }: SDKSnippetProps) {
  // Generate Python code based on the form data
  const generatePythonCode = () => {
    const providerImport = serviceData.provider
      ? `from authsec.ext import ${getProviderClassName(serviceData.provider)}`
      : "from authsec.ext import ExternalService  # Select a provider";

    const providerClass = serviceData.provider
      ? getProviderClassName(serviceData.provider)
      : "ExternalService";

    const serviceIdComment = serviceData.serviceId ? "" : "  # auto-generated from service name";

    const clientIdValue = serviceData.clientId || "YOUR_CLIENT_ID";
    const clientIdComment = serviceData.clientId ? "" : "   # paste from provider console";

    const defaultClientComment = serviceData.defaultClientId
      ? `\n\n# Redirect URI for ${getClientName(serviceData.defaultClientId)}: ${
          serviceData.redirectUri
        }`
      : "";

    return `# pip install authsec
${providerImport}

${providerClass.toLowerCase()} = ${providerClass}(
    workspace_id = "acme-prod",
    service_id   = "${serviceData.serviceId || "service-id"}"${serviceIdComment},
    client_id    = "${clientIdValue}"${clientIdComment},
    client_secret= "${serviceData.clientSecret || "YOUR_CLIENT_SECRET"}"
)

@app.route("/connect/${serviceData.serviceId || "service"}")
def connect():
    return ${providerClass.toLowerCase()}.auth_url()${defaultClientComment}`;
  };

  const getProviderClassName = (providerId: string) => {
    const providerMap: Record<string, string> = {
      google_drive: "GoogleDrive",
      google_calendar: "GoogleCalendar",
      salesforce: "Salesforce",
      microsoft_graph: "MicrosoftGraph",
      slack: "Slack",
      github: "GitHub",
      dropbox: "Dropbox",
      box: "Box",
      custom_oauth2: "CustomOAuth2",
    };

    return providerMap[providerId] || "ExternalService";
  };

  const getClientName = (clientId: string) => {
    // This would normally fetch from a client list
    // For now, we'll just return a placeholder
    return clientId || "default client";
  };

  const openDocs = () => {
    window.open("https://docs.authsec.dev/getting-started", "_blank");
  };

  return (
    <div className={cn("space-y-2", className)}>
      <CodeBlock language="python" code={generatePythonCode()} />
      <button
        type="button"
        onClick={openDocs}
        className="inline-flex items-center gap-1 text-[12px] font-medium text-(--color-primary) hover:underline"
      >
        Python SDK docs
        <ExternalLink className="size-3" />
      </button>
    </div>
  );
}
