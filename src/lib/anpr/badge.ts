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

export interface TicketDetails {
  /** VISITOR PASS or CONTRACTOR PASS. */
  title: string;
  name: string;
  company: string;
  pass: string;
  status: string;
  photo: string;
  rows: [label: string, value: string][];
}

const picture = (source: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => done(null);
    image.src = source;
  });

/** The pass as a ticket, like one worn at a conference. Null when the browser cannot draw. */
export async function drawTicket(ticket: TicketDetails): Promise<Blob | null> {
  const [logo, face] = await Promise.all([
    picture("/trustgrid-logo.svg"),
    ticket.photo ? picture(ticket.photo) : null,
  ]);
  const rowsHigh = Math.ceil(ticket.rows.length / 2) * 104;
  const top = 480;
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = top + rowsHigh + 620;
  const draw = canvas.getContext("2d");
  if (!draw) return null;
  const blue = "#00008c";
  const text = (
    words: string,
    x: number,
    y: number,
    font: string,
    color: string,
    width: number,
    align: CanvasTextAlign = "left",
  ) => {
    draw.font = `${font} Inter, "Segoe UI", sans-serif`;
    draw.fillStyle = color;
    draw.textAlign = align;
    draw.fillText(words, x, y, width);
  };
  draw.fillStyle = "#ffffff";
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.fillStyle = blue;
  draw.fillRect(0, 0, canvas.width, 170);
  draw.fillStyle = "#ffffff";
  draw.fillRect(40, 40, 150, 90);
  if (logo) {
    const scale = Math.min(126 / logo.width, 66 / logo.height);
    const [w, h] = [logo.width * scale, logo.height * scale];
    draw.drawImage(logo, 115 - w / 2, 85 - h / 2, w, h);
  }
  text("TRUSTGRID.AI", 220, 82, "700 40px", "#ffffff", 640);
  text(ticket.title, 220, 128, "600 30px", "#d9dcff", 640);

  if (face) draw.drawImage(face, 40, 210, 200, 200);
  const left = face ? 270 : 40;
  text(ticket.name, left, 280, "700 58px", "#111827", 860 - left);
  text(ticket.company, left, 330, "400 32px", "#4b5563", 860 - left);
  text(ticket.status, left, 392, "700 32px", blue, 860 - left);

  ticket.rows.forEach(([label, value], i) => {
    const x = i % 2 === 0 ? 40 : 470;
    const y = top + Math.floor(i / 2) * 104;
    text(label, x, y, "500 24px", "#6b7280", 390);
    text(value, x, y + 40, "600 32px", "#111827", 390);
  });

  const cut = top + rowsHigh;
  draw.strokeStyle = "#9ca3af";
  draw.lineWidth = 3;
  draw.setLineDash([14, 12]);
  draw.beginPath();
  draw.moveTo(40, cut);
  draw.lineTo(860, cut);
  draw.stroke();
  draw.setLineDash([]);

  const qr = qrcode(0, "M");
  qr.addData(ticket.pass);
  qr.make();
  const count = qr.getModuleCount();
  const size = Math.floor(400 / count);
  const from = Math.round((canvas.width - size * count) / 2);
  draw.fillStyle = "#000000";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) {
        draw.fillRect(from + col * size, cut + 40 + row * size, size, size);
      }
    }
  }
  text(ticket.pass, 450, cut + 510, "700 48px", blue, 820, "center");
  text(
    "Show this QR code and your ID at reception",
    450,
    cut + 562,
    "400 28px",
    "#4b5563",
    820,
    "center",
  );
  draw.strokeStyle = blue;
  draw.lineWidth = 6;
  draw.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
  return new Promise((done) => canvas.toBlob(done, "image/png"));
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
