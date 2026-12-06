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

export async function handleDonorAction(
  donor: any,
  status: "success" | "fail",
  locale: "ru" | "en" | "hy",
) {
  console.info(
    `[donor] step=start email=${donor?.email} status=${status} locale=${locale}`,
  );

  let response: Response;
  try {
    response = await fetch(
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
  } catch (err) {
    console.error("[donor] step=persist network error:", err);
    throw new Error("Failed to create donor");
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(
      `[donor] step=persist failed ${response.status} ${response.statusText}: ${body}`,
    );
    throw new Error("Failed to create donor");
  }
  console.info("[donor] step=persist ok");

  // Donor record is persisted. Side effects (confirmation email + Telegram
  // alert) must not throw out of this function — the payment has already
  // gone through at the gateway and the DB row exists, so a broken Gmail
  // cred or a misconfigured Telegram bot shouldn't look like the entire
  // donation failed to the caller in useResponseCode.
  try {
    const emailResult = await sendEmail({
      adminData: { ...donor, donate: status },
      userEmail: donor.email,
      adminSubject: `New Donor — ${status}`,
      userSubject: subjects(status)[locale],
      adminTemplate: EmailDonorTemplate,
      userTemplate: () => userTemplates(status)[locale](),
    });
    console.info(
      `[donor] step=email adminOk=${emailResult.adminOk} userOk=${emailResult.userOk}`,
    );
  } catch (err) {
    console.error("[donor] step=email crashed:", err);
  }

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
      }),
    );
    console.info(
      `[donor] step=telegram ok=${tgResult.ok} reason=${tgResult.reason ?? "-"}`,
    );
  } catch (err) {
    console.error("[donor] step=telegram crashed:", err);
  }

  console.info(`[donor] step=complete email=${donor?.email}`);
}
