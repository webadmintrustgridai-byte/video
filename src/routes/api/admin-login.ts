import { createFileRoute } from "@tanstack/react-router";

import { handleAdminLogin } from "@/lib/admin-login";

export const Route = createFileRoute("/api/admin-login")({
  server: { handlers: { POST: ({ request }) => handleAdminLogin(request) } },
});
