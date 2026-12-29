import { DoorOpen, MapPin, MessageCircle } from "lucide-react";

import { mapLink, visitorGates, whatsappLink, type PublicPlace } from "@/lib/anpr/site-gates";

const linkLook =
  "inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-primary";

/** Tells a visitor where the location is and which gate to use, as the company set it up. */
export function PlaceNote({
  place,
  hasVehicle,
  help,
  className = "",
}: {
  place: PublicPlace | undefined;
  hasVehicle: boolean;
  /** The first words of a WhatsApp message to security. Without it there is no button. */
  help?: string;
  className?: string;
}) {
  const gates = visitorGates(place, hasVehicle);
  const position = gates.length === 1 ? (gates[0]!.position ?? place?.position) : place?.position;
  if (!place || (gates.length === 0 && !position && !(help && place.whatsapp))) return null;
  return (
    <section
      aria-label="Where to go"
      className={`space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-3.5 ${className}`}
    >
      {gates.length > 0 && (
        <div className="flex items-start gap-2.5">
          <DoorOpen className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">Enter by {gates.map((g) => g.name).join(" or ")}</p>
            {gates
              .filter((g) => g.directions)
              .map((g) => (
                <p key={g.name} className="break-words text-sm text-muted-foreground">
                  {gates.length > 1 && `${g.name}: `}
                  {g.directions}
                </p>
              ))}
          </div>
        </div>
      )}
      {place.address && <p className="break-words text-sm">{place.address}</p>}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {position && (
          <a href={mapLink(position)} target="_blank" rel="noreferrer" className={linkLook}>
            <MapPin className="size-4" aria-hidden="true" />
            Open the map
          </a>
        )}
        {help && place.whatsapp && (
          <a
            href={whatsappLink(place.whatsapp, help)}
            target="_blank"
            rel="noreferrer"
            className={linkLook}
          >
            <MessageCircle className="size-4" aria-hidden="true" />
            WhatsApp security
          </a>
        )}
      </div>
    </section>
  );
}
