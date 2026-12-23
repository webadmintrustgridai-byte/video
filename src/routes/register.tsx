import { ClientOnly, createFileRoute } from "@tanstack/react-router";

import { AppLoading } from "@/components/anpr/app-loading";
import { RegisterPage } from "@/components/anpr/register-page";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Register before you arrive | Gatewatch" },
      { name: "description", content: "Enter your details and vehicle number before you come." },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Register,
});

function Register() {
  return (
    <ClientOnly fallback={<AppLoading />}>
      <RegisterPage />
    </ClientOnly>
  );
}
