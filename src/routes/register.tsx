import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import { AppLoading } from "@/components/anpr/app-loading";
import { RegisterPage } from "@/components/anpr/register-page";
import { visitorAppUrl } from "@/lib/anpr/registration";

export const Route = createFileRoute("/register")({
  head: () => ({
    meta: [
      { title: "Register before you arrive | TRUSTGRID.AI" },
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
      <VisitorAppHere />
    </ClientOnly>
  );
}

/** Links shared before visitors had their own app still open here, so pass them on. */
function VisitorAppHere() {
  const app = visitorAppUrl("web");
  const isHere = new URL(app).origin === window.location.origin;
  useEffect(() => {
    if (!isHere) window.location.replace(app + window.location.hash);
  }, [app, isHere]);
  return isHere ? <RegisterPage /> : <AppLoading />;
}
