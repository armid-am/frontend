import "server-only";
import nodemailer from "nodemailer";

// ── Provider: Gmail SMTP via nodemailer ───────────────────────────────
//
// Reverted from a brief Resend experiment back to Gmail SMTP at the ops
// team's request. For this transport to actually deliver, Google needs
// a *fresh* app password:
//   https://myaccount.google.com/apppasswords
// The 16-character output goes into Vercel env as GMAIL_APP_PASSWORD.
// After rotating, the Vercel production function must be redeployed
// because env changes are only picked up on a new build.
//
// Deliverability tweaks that live here rather than in the templates:
//   • every send ships a `text:` plain-text alternative derived from
//     the HTML — Gmail scores HTML-only mail from small senders as
//     suspicious, and attaching text drops it into Primary / Inbox
//     noticeably more often.
//   • every send carries a `List-Unsubscribe` header pointing at a
//     mailto: — this is the header Gmail added to its bulk-sender
//     requirements in Feb 2024 and it quietly helps per-send even for
//     low-volume senders.
//
// Env:
//   GMAIL_USER          (required) sender account, e.g. info.armid.am@gmail.com
//   GMAIL_APP_PASSWORD  (required) 16-char app password
//   ADMIN_EMAIL         (optional) override admin recipient; falls back
//                                  to GMAIL_USER so a Gmail-to-same-Gmail
//                                  self-send path remains functional.

const DEFAULT_ADMIN_EMAIL = "info.armid.am@gmail.com";
const REPLY_TO = "info.armid.am@gmail.com";

export type SendEmailResult = {
  adminOk: boolean;
  userOk: boolean;
  adminError?: string;
  userError?: string;
};

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

// Lightweight HTML → plain-text. Used only for the text/plain MIME part
// that rides alongside the HTML body. Not meant to look pretty — meant
// to give spam filters a readable alternative so they stop flagging
// HTML-only mail from a free Gmail sender as suspicious.
function htmlToText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const UNSUBSCRIBE_HEADERS = {
  "List-Unsubscribe": `<mailto:${REPLY_TO}?subject=unsubscribe>`,
  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
};

export const sendEmail = async ({
  adminData,
  userEmail,
  adminSubject = "Message for Identity Foundation",
  userSubject = "Message for Identity Foundation",
  adminTemplate,
  userTemplate,
}: {
  adminData: any;
  userEmail: string;
  adminSubject?: string;
  userSubject?: string;
  adminTemplate: (data: any) => string;
  userTemplate: (data: any) => string;
}): Promise<SendEmailResult> => {
  const adminEmail = process.env.ADMIN_EMAIL?.trim() || DEFAULT_ADMIN_EMAIL;
  const from = `"Identity Foundation" <${process.env.GMAIL_USER}>`;

  const adminHtml = adminTemplate(adminData);
  const userHtml = userTemplate(adminData);

  const [adminResult, userResult] = await Promise.allSettled([
    transporter.sendMail({
      from,
      replyTo: REPLY_TO,
      to: adminEmail,
      subject: adminSubject,
      html: adminHtml,
      text: htmlToText(adminHtml),
      headers: UNSUBSCRIBE_HEADERS,
    }),
    transporter.sendMail({
      from,
      replyTo: REPLY_TO,
      to: userEmail,
      subject: userSubject,
      html: userHtml,
      text: htmlToText(userHtml),
      headers: UNSUBSCRIBE_HEADERS,
    }),
  ]);

  const adminOk = adminResult.status === "fulfilled";
  const userOk = userResult.status === "fulfilled";

  if (adminOk) {
    const info = (adminResult as PromiseFulfilledResult<any>).value;
    console.info(
      `[email] admin delivered to=${adminEmail} response=${info?.response ?? ""} messageId=${info?.messageId ?? ""}`,
    );
  } else {
    console.error("[email] admin send failed:", adminResult.reason);
  }
  if (userOk) {
    const info = (userResult as PromiseFulfilledResult<any>).value;
    console.info(
      `[email] user delivered to=${userEmail} response=${info?.response ?? ""} messageId=${info?.messageId ?? ""}`,
    );
  } else {
    console.error("[email] user send failed:", userResult.reason);
  }

  return {
    adminOk,
    userOk,
    adminError: adminOk
      ? undefined
      : String(
          (adminResult as PromiseRejectedResult).reason ?? "unknown error",
        ),
    userError: userOk
      ? undefined
      : String(
          (userResult as PromiseRejectedResult).reason ?? "unknown error",
        ),
  };
};
