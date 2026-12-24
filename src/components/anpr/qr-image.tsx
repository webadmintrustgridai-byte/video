import { qrDataUrl } from "@/lib/anpr/badge";

/** White behind it in the dark theme too, or phones cannot read it. */
export function QrImage({
  text,
  alt,
  className,
}: {
  text: string;
  alt: string;
  className: string;
}) {
  return (
    <img src={qrDataUrl(text)} alt={alt} className={`mx-auto rounded bg-white ${className}`} />
  );
}
