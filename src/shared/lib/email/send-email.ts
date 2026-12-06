import "server-only";
import nodemailer from "nodemailer";

// ── Provider: Gmail SMTP via nodemailer ───────────────────────────────
//
// Reverted from the short-lived Resend migration back to Gmail SMTP at
// the ops team's request. The previous breakage ("535-5.7.8 Username
// and Password not accepted — BadCredentials") was caused by a revoked
// app password; a fresh GMAIL_APP_PASSWORD on the Vercel production
// environment is what makes this path work again. No local live test
// was performed for this commit — the local .env still carries the
// stale password, so verification must happen on the deployed Vercel
// function with the new secret.
//
// Env:
//   GMAIL_USER          (required) — sender account (e.g. info.armid.am@gmail.com)
//   GMAIL_APP_PASSWORD  (required) — 16-char app password from
//                                     myaccount.google.com/apppasswords
//                                     (NOT the account's main password)
//   ADMIN_EMAIL         (optional) — where admin notifications land;
//                                     defaults to GMAIL_USER's inbox.
//                                     Setting this to a non-Gmail address
//                                     is a good idea because Gmail
//                                     silently buckets same-sender mail
//                                     into "Sent" instead of Inbox.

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
  const from = `"Identity Foundation / Ինքնություն հիմնադրամ" <${process.env.GMAIL_USER}>`;

  const [adminResult, userResult] = await Promise.allSettled([
    transporter.sendMail({
      from,
      replyTo: REPLY_TO,
      to: adminEmail,
      subject: adminSubject,
      html: adminTemplate(adminData),
    }),
    transporter.sendMail({
      from,
      replyTo: REPLY_TO,
      to: userEmail,
      subject: userSubject,
      html: userTemplate(adminData),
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
