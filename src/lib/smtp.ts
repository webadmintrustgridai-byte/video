import { connect as connectPlain, type Socket } from "node:net";
import { connect as connectTls } from "node:tls";

export interface MailServer {
  host: string;
  /** 465 is encrypted from the start. Any other port must offer STARTTLS. */
  port: number;
  user: string;
  password: string;
}
export interface Mail {
  from: string;
  to: string[];
  subject: string;
  text: string;
}

const WAIT_MS = 15_000;
const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");
/** An address goes into a command line, so nothing but an address may pass. */
export const isMailAddress = (text: string) =>
  /^[^\s@<>,;:"\\]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(text);

/** Reads the server's answers, which can be several lines long. */
function talker(socket: Socket) {
  let buffer = "";
  let waiting: ((answer: string) => void) | null = null;
  let failed: Error | null = null;
  let fail: ((error: Error) => void) | null = null;
  const look = () => {
    const end = /^\d{3} .*\r?\n/m.exec(buffer);
    if (!end || !waiting) return;
    const answer = buffer.slice(0, end.index + end[0].length);
    buffer = buffer.slice(answer.length);
    waiting(answer);
    waiting = null;
  };
  const stop = (error: Error) => {
    failed = error;
    fail?.(error);
  };
  const onData = (part: Buffer) => {
    buffer += part.toString("utf8");
    look();
  };
  socket.on("data", onData);
  socket.on("error", stop);
  socket.on("close", () => stop(new Error("The mail server closed the connection")));
  socket.setTimeout(WAIT_MS, () => socket.destroy(new Error("The mail server does not answer")));
  const read = (wanted: string) =>
    new Promise<string>((resolve, reject) => {
      if (failed) return reject(failed);
      fail = reject;
      waiting = (answer) =>
        answer.startsWith(wanted)
          ? resolve(answer)
          : reject(new Error(`The mail server answered ${answer.slice(0, 3)}`));
      look();
    });
  return {
    read,
    ask: (line: string, wanted: string) => {
      socket.write(`${line}\r\n`);
      return read(wanted);
    },
    release: () => socket.off("data", onData),
  };
}

/** Signs in to the mail server and sends the mail. Without a mail it only signs in. */
export async function sendMail(
  server: MailServer,
  mail: Mail | null,
  /** Only the tests change this. */
  options: { rejectUnauthorized?: boolean } = {},
): Promise<void> {
  const tls = { host: server.host, servername: server.host, ...options };
  let socket: Socket =
    server.port === 465
      ? connectTls({ ...tls, port: 465 })
      : connectPlain({ host: server.host, port: server.port });
  try {
    let line = talker(socket);
    await line.read("220");
    await line.ask("EHLO gatewatch", "250");
    if (server.port !== 465) {
      await line.ask("STARTTLS", "220");
      line.release();
      const secure = connectTls({ ...tls, socket });
      line = talker(secure);
      socket = secure;
      await line.ask("EHLO gatewatch", "250");
    }
    await line.ask("AUTH LOGIN", "334");
    await line.ask(base64(server.user), "334");
    await line.ask(base64(server.password), "235");
    if (mail) {
      if (![mail.from, ...mail.to].every(isMailAddress))
        throw new Error("Check the mail addresses");
      await line.ask(`MAIL FROM:<${mail.from}>`, "250");
      for (const to of mail.to) await line.ask(`RCPT TO:<${to}>`, "25");
      await line.ask("DATA", "354");
      const body = base64(mail.text).replace(/.{76}/g, "$&\r\n");
      await line.ask(
        [
          `From: TRUSTGRID.AI <${mail.from}>`,
          `To: ${mail.to.join(", ")}`,
          `Subject: =?UTF-8?B?${base64(mail.subject.slice(0, 40))}?=`,
          `Date: ${new Date().toUTCString()}`,
          "MIME-Version: 1.0",
          "Content-Type: text/plain; charset=utf-8",
          "Content-Transfer-Encoding: base64",
          "",
          body,
          ".",
        ].join("\r\n"),
        "250",
      );
    }
    socket.write("QUIT\r\n");
  } finally {
    socket.end();
    setTimeout(() => socket.destroy(), 500).unref();
  }
}
