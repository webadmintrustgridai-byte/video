import qrcode from "qrcode-generator";

export interface BadgeDetails {
  /** Large text at the top, for example Vendor. */
  type: string;
  name: string;
  /** Pass number, when the person has one. */
  pass: string;
  lines: string[];
  /** What the QR code holds: only a pass number or a visit ID, never personal details. */
  code: string;
}

/** Badges hold one of these. Anything else scanned at the gate is not ours. */
export const isBadgeCode = (text: string) =>
  /^(GW-[A-Z0-9]{4}-[A-Z0-9]{4}|(reg-)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|demo-visitor-[\w-]+)$/.test(
    text,
  );

export function qrDataUrl(text: string): string {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  return code.createDataURL(8, 32);
}

/** Draws the badge as a picture, for saving or printing. Null when the browser cannot draw. */
export function drawBadge(badge: BadgeDetails): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 860 + badge.lines.length * 48;
  const draw = canvas.getContext("2d");
  if (!draw) return null;
  draw.fillStyle = "#ffffff";
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.fillStyle = "#00008b";
  draw.fillRect(0, 0, canvas.width, 130);
  draw.textAlign = "center";
  const line = (text: string, y: number, font: string, color: string) => {
    draw.font = `${font} "IBM Plex Sans", sans-serif`;
    draw.fillStyle = color;
    draw.fillText(text, 400, y, 720);
  };
  line(badge.type.toUpperCase(), 86, "700 58px", "#ffffff");
  line(badge.name, 215, "700 60px", "#111111");
  badge.lines.forEach((text, i) => line(text, 275 + i * 48, "32px", "#333333"));

  const top = 290 + badge.lines.length * 48;
  const qr = qrcode(0, "M");
  qr.addData(badge.code);
  qr.make();
  const count = qr.getModuleCount();
  const size = Math.floor(420 / count);
  const left = Math.round((canvas.width - size * count) / 2);
  draw.fillStyle = "#000000";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) draw.fillRect(left + col * size, top + row * size, size, size);
    }
  }
  if (badge.pass) line(badge.pass, top + 485, "700 46px", "#00008b");
  draw.strokeStyle = "#00008b";
  draw.lineWidth = 6;
  draw.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
  return canvas.toDataURL("image/png");
}

export function saveBadge(badge: BadgeDetails, fileName: string) {
  const picture = drawBadge(badge);
  if (!picture) return;
  const link = document.createElement("a");
  link.href = picture;
  link.download = `${fileName}.png`;
  link.click();
}

/** Prints only the badge, not the page behind it. */
export function printBadge(picture: string) {
  const frame = document.createElement("iframe");
  frame.title = "Badge to print";
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.srcdoc = `<style>@page{margin:8mm}body{margin:0}img{width:80mm}</style><img alt="" src="${picture}">`;
  frame.onload = () => {
    const page = frame.contentWindow;
    if (!page) return;
    page.onafterprint = () => frame.remove();
    page.focus();
    page.print();
  };
  document.body.append(frame);
}
