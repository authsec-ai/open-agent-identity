import { ClientsTable } from "@/features/clients/ClientsTable";
import { useApplicationContext } from "./useApplicationContext";
import { ClientRegistrationSettings } from "./components/ClientRegistrationSettings";

export default function ApplicationClientsPage() {
  const { application } = useApplicationContext();

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Clients
        </h2>
        <p className="text-sm text-muted-foreground">
          Choose how apps connect, then manage the ones that have. Approve
          pending requests, revoke access, or add a client yourself. Revoking
          affects only this workspace.
        </p>
      </header>

      <ClientRegistrationSettings application={application} />

      <ClientsTable
        scope={{ kind: "resource_server", rsId: application.id }}
      />
    </div>
  );
}
