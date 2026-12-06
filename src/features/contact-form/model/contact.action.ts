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

  const { success } = await contactRateLimit.limit(ip);
  if (!success) {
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
    console.error("[contact] backend POST network error:", err);
    return { ok: false, error: errors[locale] };
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(
      `[contact] backend POST ${response.status} ${response.statusText}:`,
      body,
    );
    return { ok: false, error: errors[locale] };
  }

  // Message is persisted. Side effects must not fail the whole action — a
  // broken Gmail cred or a misconfigured Telegram bot used to throw out of
  // the Promise.all below and roll the user back to a generic error toast
  // even though their message was already in the DB.
  try {
    await sendEmail({
      adminData: data,
      userEmail: data.email,
      adminSubject: data.theme || "New Message — Identity Foundation",
      userSubject: subjects[locale],
      adminTemplate: EmailContactTemplate,
      userTemplate: userTemplates[locale],
    });
  } catch (err) {
    console.error("[contact] sendEmail failed:", err);
  }

  try {
    await sendTelegramMessage(contacnTelegramTemplate(data));
  } catch (err) {
    console.error("[contact] sendTelegramMessage failed:", err);
  }

  return { ok: true };
}
