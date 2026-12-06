"use server";

import { headers } from "next/headers";
import { Ratelimit } from "@upstash/ratelimit";
import { ContactFormSchemaType } from "./contact-form.schema";
import { EmailContactTemplate } from "../ui/email-template/email-contact-template";
import { EmailContactTemplateUserEn } from "../ui/email-template/email-contact-user-template-en";
import { EmailContactTemplateUserHy } from "../ui/email-template/email-contact-user-template-hy";
import { EmailContactTemplateUserRu } from "../ui/email-template/email-contact-user-template-ru";
import { sendTelegramMessage } from "@/shared/lib/telegram";
import { ApiRouts } from "@/shared/api";
import { contacnTelegramTemplate } from "./contact-telegram-template";
import { sendEmail } from "@/shared/lib/email";
import { createRateLimit } from "@/shared/lib/rate-limit";

const userTemplates = {
  ru: EmailContactTemplateUserRu,
  en: EmailContactTemplateUserEn,
  hy: EmailContactTemplateUserHy,
};
const subjects = {
  ru: "📨 Мы получили ваше сообщение",
  en: "📨 We Have Received Your Message",
  hy: "📨 Նամակը ստացել ենք",
};

const errors = {
  ru: "Не удалось отправить сообщение. Пожалуйста, попробуйте ещё раз",
  en: "Message not sent. Please try again",
  hy: "Նամակը չի ուղարկվել։ Խնդրում ենք փորձել կրկին",
};

const rateLimited = {
  ru: "Слишком много запросов. Пожалуйста, попробуйте позже",
  en: "Too many requests. Please try again later.",
  hy: "Չափից շատ հարցումներ: Խնդրում ենք փորձել ավելի ուշ:",
};

const contactRateLimit = createRateLimit(
  "contact",
  Ratelimit.slidingWindow(10, "10 m"),
);

export async function contactFormAction(
  data: ContactFormSchemaType,
  locale: "ru" | "en" | "hy",
): Promise<{ ok: boolean; error?: string }> {
  if (
    !data.email ||
    !data.phone ||
    !data.fullName ||
    !data.theme ||
    !data.message
  ) {
    console.error("[contact] missing required fields");
    return { ok: false, error: errors[locale] };
  }

  const headersList = await headers();
  const ip =
    headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headersList.get("x-real-ip") ??
    "unknown";

  console.info(
    `[contact] step=start ip=${ip} locale=${locale} email=${data.email}`,
  );

  let rateLimitAllowed = true;
  try {
    const { success } = await contactRateLimit.limit(ip);
    rateLimitAllowed = success;
  } catch (err) {
    console.error("[contact] step=rate_limit error:", err);
  }
  if (!rateLimitAllowed) {
    console.warn(`[contact] step=rate_limit blocked ip=${ip}`);
    return { ok: false, error: rateLimited[locale] };
  }

  let response: Response;
  try {
    response = await fetch(
      (process.env.NEXT_PUBLIC_API_URL as string) + ApiRouts.EMAIL_MESSAGES,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, locale }),
      },
    );
  } catch (err) {
    console.error("[contact] step=persist network error:", err);
    return { ok: false, error: errors[locale] };
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(
      `[contact] step=persist failed ${response.status} ${response.statusText}: ${body}`,
    );
    return { ok: false, error: errors[locale] };
  }
  console.info("[contact] step=persist ok");

  // Message is persisted. Side effects (email + Telegram) must not fail the
  // whole action — a broken Gmail cred or a misconfigured Telegram bot
  // would otherwise look to the user like their message never arrived even
  // though it's already in the DB.
  try {
    const emailResult = await sendEmail({
      adminData: data,
      userEmail: data.email,
      adminSubject: data.theme || "New Message — Identity Foundation",
      userSubject: subjects[locale],
      adminTemplate: EmailContactTemplate,
      userTemplate: userTemplates[locale],
    });
    console.info(
      `[contact] step=email adminOk=${emailResult.adminOk} userOk=${emailResult.userOk}`,
    );
  } catch (err) {
    console.error("[contact] step=email crashed:", err);
  }

  try {
    const tgResult = await sendTelegramMessage(contacnTelegramTemplate(data));
    console.info(
      `[contact] step=telegram ok=${tgResult.ok} reason=${tgResult.reason ?? "-"}`,
    );
  } catch (err) {
    console.error("[contact] step=telegram crashed:", err);
  }

  console.info(`[contact] step=complete email=${data.email}`);
  return { ok: true };
}
