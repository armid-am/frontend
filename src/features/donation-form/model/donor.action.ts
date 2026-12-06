"use server";

import { sendTelegramMessage } from "@/shared/lib/telegram";
import { EmailDonorTemplate } from "../ui/email-template/email-donor-template";
import { ApiRouts } from "@/shared/api";
import { EmailDonorTemplateUserEn } from "../ui/email-template/email-donor-user-template-en";
import { EmailDonorTemplateUserRu } from "../ui/email-template/email-donor-user-template-ru";
import { EmailDonorTemplateUserHy } from "../ui/email-template/email-donor-user-template-hy";
import { donorTelegramTemplate } from "./donor-telegram-template";
import { sendEmail } from "@/shared/lib/email";

const userTemplates = (status: "success" | "fail") => ({
  ru: () => EmailDonorTemplateUserRu({ status }),
  en: () => EmailDonorTemplateUserEn({ status }),
  hy: () => EmailDonorTemplateUserHy({ status }),
});

const subjects = (status: "success" | "fail") => ({
  ru:
    status === "success"
      ? "✅ Успешное пожертвование"
      : "❌ Ошибка при пожертвовании",
  en: status === "success" ? "✅ Successful Donation" : "❌ Failed Donation",
  hy:
    status === "success"
      ? "✅ Հաջողված նվիրաբերություն"
      : "❌ Ձախողված նվիրաբերություն",
});

// Fires the confirmation email regardless of whether the backend record was
// successfully persisted. Two separate failure modes the user has to know
// about:
//   • payment gateway reported failure (`status==="fail"`): user never paid,
//     we must notify them so they can retry;
//   • payment succeeded but our Payload POST died (persistOk===false):
//     user HAS paid, they need a success confirmation even though our DB
//     write failed. The admin inbox also gets a flagged subject so ops can
//     reconcile the orphan payment with the missing DB row.
async function sendDonorEmail(
  donor: any,
  status: "success" | "fail",
  locale: "ru" | "en" | "hy",
  persistOk: boolean,
) {
  if (!donor?.email) {
    console.warn("[donor] step=email skipped: no user email");
    return;
  }
  const adminSubject = persistOk
    ? `New Donor — ${status}`
    : `⚠️ Donor PERSIST FAILED — ${status}`;
  try {
    const result = await sendEmail({
      adminData: { ...donor, donate: status },
      userEmail: donor.email,
      adminSubject,
      userSubject: subjects(status)[locale],
      adminTemplate: EmailDonorTemplate,
      userTemplate: () => userTemplates(status)[locale](),
    });
    console.info(
      `[donor] step=email persistOk=${persistOk} adminOk=${result.adminOk} userOk=${result.userOk}`,
    );
  } catch (err) {
    console.error("[donor] step=email crashed:", err);
  }
}

export async function handleDonorAction(
  donor: any,
  status: "success" | "fail",
  locale: "ru" | "en" | "hy",
) {
  console.info(
    `[donor] step=start email=${donor?.email} status=${status} locale=${locale}`,
  );

  let persistOk = false;
  try {
    const response = await fetch(
      (process.env.NEXT_PUBLIC_API_URL as string) + ApiRouts.DONORS,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...donor,
          donate: status,
          locale,
        }),
      },
    );
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.error(
        `[donor] step=persist failed ${response.status} ${response.statusText}: ${body}`,
      );
    } else {
      console.info("[donor] step=persist ok");
      persistOk = true;
    }
  } catch (err) {
    console.error("[donor] step=persist network error:", err);
  }

  // Side effects run regardless of persist outcome. The user's payment has
  // either gone through at the gateway or not — that's what `status` tells
  // us. A failed Payload write (persistOk=false) must not swallow the
  // confirmation email, otherwise a paying donor gets zero acknowledgement.
  await sendDonorEmail(donor, status, locale, persistOk);

  try {
    const tgResult = await sendTelegramMessage(
      donorTelegramTemplate({
        email: donor.email,
        phone: donor.phone,
        fullName: donor.fullName,
        money: donor.money,
        date: donor.date,
        currency: donor.currency,
        donate: status,
      }) +
        (persistOk ? "" : "\n\n⚠️ <b>Payload persist failed — reconcile manually</b>"),
    );
    console.info(
      `[donor] step=telegram ok=${tgResult.ok} reason=${tgResult.reason ?? "-"}`,
    );
  } catch (err) {
    console.error("[donor] step=telegram crashed:", err);
  }

  console.info(
    `[donor] step=complete email=${donor?.email} persistOk=${persistOk}`,
  );
}
