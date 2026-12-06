import "server-only";
import nodemailer from "nodemailer";

// Fallback is the same address this project has hardcoded for years. The
// `ADMIN_EMAIL` env var lets ops point admin notifications at a mailbox
// other than GMAIL_USER itself — important because Gmail puts same-sender
// emails into "Sent" instead of the Inbox, which routinely gets perceived
// as "the admin isn't getting notifications."
const DEFAULT_ADMIN_EMAIL = "info.armid.am@gmail.com";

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
      replyTo: "info.armid.am@gmail.com",
      to: adminEmail,
      subject: adminSubject,
      html: adminTemplate(adminData),
    }),
    transporter.sendMail({
      from,
      replyTo: "info.armid.am@gmail.com",
      to: userEmail,
      subject: userSubject,
      html: userTemplate(adminData),
    }),
  ]);

  const adminOk = adminResult.status === "fulfilled";
  const userOk = userResult.status === "fulfilled";

  if (!adminOk) {
    console.error("[email] admin sendMail failed:", adminResult.reason);
  }
  if (!userOk) {
    console.error("[email] user sendMail failed:", userResult.reason);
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
