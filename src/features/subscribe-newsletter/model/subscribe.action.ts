"use server";

import { headers } from "next/headers";
import { Ratelimit } from "@upstash/ratelimit";
import { EmailSubscribeTemplate } from "../ui/email-template/email-subscribe-template";
import { EmailSubscribeTemplateUserEn } from "../ui/email-template/email-subscribe-user-template-en";
import { EmailSubscribeTemplateUserHy } from "../ui/email-template/email-subscribe-user-template-hy";
import { EmailSubscribeTemplateUserRu } from "../ui/email-template/email-subscribe-user-template-ru";
import { sendTelegramMessage } from "@/shared/lib/telegram";
import { ApiRouts, fetchApi } from "@/shared/api";
import { z } from "zod";
import { EmailSubscribeShemaType } from "./schema";
import { sendEmail } from "@/shared/lib/email";
import { createRateLimit } from "@/shared/lib/rate-limit";

const userTemplates = {
  ru: EmailSubscribeTemplateUserRu,
  en: EmailSubscribeTemplateUserEn,
  hy: EmailSubscribeTemplateUserHy,
};

const subjects = {
  ru: "📩 Вы подписались на рассылку фонда «Идентичность»",
  en: "📩 You Have Joined the Identity Foundation Newsletter",
  hy: "📩 Դուք միացաք «Ինքնություն» հիմնադրամի տեղեկագրին",
};

const errors = {
  ru: "Ваша подписка не удалась. Пожалуйста, попробуйте ещё раз",
  en: "Your subscription failed. please try again",
  hy: "Ձեր բաժանորդագրությունը չի հաջողվել։ Խնդրում ենք փորձել կրկին",
};

const exist = {
  ru: "Вы уже подписаны на нашу рассылку",
  en: "You are already subscribed to our newsletter",
  hy: "Ձեր բաժանորդագրությունը առկա հաջողվել է",
};

const rateLimited = {
  ru: "Слишком много запросов. Пожалуйста, попробуйте позже",
  en: "Too many requests. Please try again later.",
  hy: "Չափից շատ հարցումներ: Խնդրում ենք փորձել ավելի ուշ:",
};

const subscribeSchema = z.object({
  email: z.email(),
  phone: z.string().min(6),
});

const subscribeRateLimit = createRateLimit(
  "subscribe",
  Ratelimit.slidingWindow(10, "10 m"),
);

// Telegram HTML mode treats these characters as markup; escape them before
// interpolating user input so a stray `<` or `&` in an email never causes a
// 400 that would bubble up and kill the whole subscription flow.
const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

export async function subscribeAction(
  formData: EmailSubscribeShemaType,
  locale: "ru" | "en" | "hy",
): Promise<{
  ok: boolean;
  error?: string;
  returnUrl?: string;
  telegramLink?: string;
}> {
  const headersList = await headers();
  const ip =
    headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headersList.get("x-real-ip") ??
    "unknown";

  const { success } = await subscribeRateLimit.limit(ip);

  if (!success) {
    // Previously this path threw — the client then showed a generic failure
    // toast with no hint about rate limiting. Return a structured response
    // so the user sees the actual reason.
    return { ok: false, error: rateLimited[locale] };
  }

  const parsed = subscribeSchema.safeParse({
    email: formData.email,
    phone: formData.phone,
  });

  if (!parsed.success) {
    console.error("[subscribe] validation failed:", parsed.error.flatten());
    return { ok: false, error: errors[locale] };
  }

  const data = parsed.data;

  // Duplicate check: query the backend for this exact email instead of
  // paging through everyone. The previous `fetchApi(EMAIL_SUBSCRIBE)` only
  // returned the first page (Payload defaults to limit=10), so after a few
  // dozen subscribers the check silently stopped detecting duplicates. Also,
  // the old `some(email) && some(phone)` could false-positive a brand new
  // user whenever their email AND their phone each matched *different*
  // existing records.
  try {
    const existing = await fetchApi(
      `${ApiRouts.EMAIL_SUBSCRIBE}?where[email][equals]=${encodeURIComponent(
        data.email,
      )}&limit=1`,
    );
    if (Array.isArray(existing?.docs) && existing.docs.length > 0) {
      return { ok: false, error: exist[locale] };
    }
  } catch (err) {
    // Don't block the signup if the lookup itself fails — the backend
    // enforces email uniqueness and will reject duplicates on POST.
    console.error("[subscribe] duplicate lookup failed:", err);
  }

  let response: Response;
  try {
    response = await fetch(
      (process.env.NEXT_PUBLIC_API_URL as string) + ApiRouts.EMAIL_SUBSCRIBE,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, locale }),
      },
    );
  } catch (err) {
    console.error("[subscribe] backend POST network error:", err);
    return { ok: false, error: errors[locale] };
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(
      `[subscribe] backend POST ${response.status} ${response.statusText}:`,
      body,
    );
    return { ok: false, error: errors[locale] };
  }

  // Past this point the subscription is persisted. Side effects (welcome
  // email, Telegram notification) must not fail the whole action and leave
  // an orphaned record — we isolate each one so a broken Gmail cred or a
  // misconfigured Telegram bot never looks to the user like the signup
  // itself failed.
  try {
    await sendEmail({
      adminData: data,
      userEmail: data.email,
      adminSubject: "New Subscribe — Identity Foundation",
      userSubject: subjects[locale],
      adminTemplate: EmailSubscribeTemplate,
      userTemplate: userTemplates[locale],
    });
  } catch (err) {
    console.error("[subscribe] sendEmail failed:", err);
  }

  try {
    await sendTelegramMessage(
      [
        "<b>🎉 New Subscribe</b>",
        `📧 Email: ${escapeHtml(data.email)}`,
        `📱 Phone: ${escapeHtml(data.phone)}`,
        `🕒 Date: ${new Date().toLocaleString("ru-RU", {
          timeZone: "Asia/Yerevan",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}`,
      ].join("\n"),
    );
  } catch (err) {
    console.error("[subscribe] sendTelegramMessage failed:", err);
  }

  return {
    ok: true,
    returnUrl: "https://t.me/armenianid",
    telegramLink: "https://t.me/@ArmidNotifyBot",
  };
}
