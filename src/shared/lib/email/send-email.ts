import "server-only";

// ── Provider: Resend API over HTTPS ───────────────────────────────────
//
// We dropped nodemailer+Gmail: the app-password route was broken by
// Google ("535-5.7.8 Username and Password not accepted — BadCredentials"),
// taking welcome/confirmation emails down across subscribe, contact and
// donor flows. Resend's HTTPS API is purpose-built for serverless, has
// no SMTP handshake to fail on Vercel, and gives us structured error
// bodies for logging.
//
// Env:
//   RESEND_API_KEY   (required)  — Resend secret key
//   RESEND_FROM      (optional)  — e.g. `"Identity Foundation <no-reply@armid.am>"`
//                                   Must be on a Resend-verified domain to
//                                   deliver to arbitrary recipients. Until
//                                   a domain is verified, Resend only
//                                   accepts the API-key owner's address as
//                                   `to`, and anything else is rejected
//                                   with HTTP 403. Default here points at
//                                   `onboarding@resend.dev`, which keeps
//                                   admin notifications working out of the
//                                   box and documents the failure mode for
//                                   user emails until the domain is set
//                                   up.
//   ADMIN_EMAIL      (optional)  — where admin notifications land
//                                   (defaults to the historical hardcode)

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RESEND_FROM =
  process.env.RESEND_FROM?.trim() ||
  '"Identity Foundation" <onboarding@resend.dev>';
const DEFAULT_ADMIN_EMAIL = "info.armid.am@gmail.com";
const REPLY_TO = "info.armid.am@gmail.com";

export type SendEmailResult = {
  adminOk: boolean;
  userOk: boolean;
  adminError?: string;
  userError?: string;
};

type ResendPayload = {
  from: string;
  to: string;
  subject: string;
  html: string;
  reply_to?: string;
};

async function resendSend(payload: ResendPayload): Promise<string> {
  if (!RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not set");
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const body = await res.text();
  if (!res.ok) {
    // Preserve Resend's response body (e.g. the 403 "verify a domain"
    // message) so [email] admin/user failed:… logs name the actual cause.
    throw new Error(`Resend ${res.status} ${res.statusText}: ${body}`);
  }
  return body;
}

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

  const [adminResult, userResult] = await Promise.allSettled([
    resendSend({
      from: RESEND_FROM,
      reply_to: REPLY_TO,
      to: adminEmail,
      subject: adminSubject,
      html: adminTemplate(adminData),
    }),
    resendSend({
      from: RESEND_FROM,
      reply_to: REPLY_TO,
      to: userEmail,
      subject: userSubject,
      html: userTemplate(adminData),
    }),
  ]);

  const adminOk = adminResult.status === "fulfilled";
  const userOk = userResult.status === "fulfilled";

  if (adminOk) {
    console.info(`[email] admin delivered to=${adminEmail}`);
  } else {
    console.error("[email] admin send failed:", adminResult.reason);
  }
  if (userOk) {
    console.info(`[email] user delivered to=${userEmail}`);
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
