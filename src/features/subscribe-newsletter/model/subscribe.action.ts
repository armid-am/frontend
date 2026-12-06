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

const failSubjects = {
  ru: "⚠️ Не удалось оформить подписку — Фонд «Идентичность»",
  en: "⚠️ Subscription Could Not Be Completed — Identity Foundation",
  hy: "⚠️ Բաժանորդագրումը չհաջողվեց — «Ինքնություն» հիմնադրամ",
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
  // Phone is normalised to +<digits> before parsing; client already does the
  // same, this is a defence in depth for direct API callers.
  phone: z.string().regex(/^\+?[0-9]{7,15}$/, "invalid phone"),
});

const subscribeRateLimit = createRateLimit(
  "subscribe",
  Ratelimit.slidingWindow(10, "10 m"),
);

// Telegram HTML mode treats these characters as markup; escape them before
// interpolating user input so a stray `<` or `&` in an email never causes a
// 400 that would bubble up and kill the whole subscription flow.
const escapeTelegramHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const normalisePhone = (raw: string) => raw.replace(/[\s\-()]/g, "");

// Best-effort "we couldn't save your subscription" notification. Runs after
// persist has already failed so a secondary error here must not crash the
// outer action — we just log and carry on. Admin also gets a copy so ops
// can see server-side failures in their inbox, not only in logs.
async function sendSubscribeFailureEmail(
  email: string,
  phone: string,
  locale: "ru" | "en" | "hy",
) {
  try {
    const result = await sendEmail({
      adminData: { email, phone },
      userEmail: email,
      adminSubject: "⚠️ FAILED Subscribe — Identity Foundation",
      userSubject: failSubjects[locale],
      adminTemplate: EmailSubscribeTemplate,
      userTemplate: () => userTemplates[locale]({ status: "fail" }),
    });
    console.info(
      `[subscribe] step=fail_email adminOk=${result.adminOk} userOk=${result.userOk}`,
    );
  } catch (err) {
    console.error("[subscribe] step=fail_email crashed:", err);
  }
}

export async function subscribeAction(
  formData: EmailSubscribeShemaType,
  locale: "ru" | "en" | "hy",
): Promise<{
  ok: boolean;
  error?: string;
  returnUrl?: string;
  telegramLink?: string;
  // Non-blocking failures (admin email didn't land, Telegram bot broken, …).
  // The subscription itself still succeeded — ops uses this for alerting.
  warnings?: string[];
}> {
  const headersList = await headers();
  const ip =
    headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headersList.get("x-real-ip") ??
    "unknown";

  console.info(
    `[subscribe] step=start ip=${ip} locale=${locale} email=${formData?.email ?? "<empty>"}`,
  );

  // ── step 1: rate limit ────────────────────────────────────────────────
  let rateLimitAllowed = true;
  try {
    const { success } = await subscribeRateLimit.limit(ip);
    rateLimitAllowed = success;
  } catch (err) {
    // Upstash misconfigured (bad URL/token) — log and fall open so the user
    // isn't blocked by infra config. The abuse window is small compared to
    // keeping registration working.
    console.error("[subscribe] step=rate_limit error:", err);
  }
  if (!rateLimitAllowed) {
    console.warn(`[subscribe] step=rate_limit blocked ip=${ip}`);
    return { ok: false, error: rateLimited[locale] };
  }

  // ── step 2: validate ──────────────────────────────────────────────────
  const normalisedPhone = normalisePhone(formData?.phone ?? "");
  const parsed = subscribeSchema.safeParse({
    email: formData?.email,
    phone: normalisedPhone,
  });

  if (!parsed.success) {
    console.error(
      "[subscribe] step=validate failed:",
      parsed.error.flatten(),
    );
    return { ok: false, error: errors[locale] };
  }
  const data = parsed.data;
  console.info(
    `[subscribe] step=validate ok email=${data.email} phone=${data.phone}`,
  );

  // ── step 3: duplicate check (pre-POST, nice UX message) ───────────────
  try {
    const existing = await fetchApi(
      `${ApiRouts.EMAIL_SUBSCRIBE}?where[email][equals]=${encodeURIComponent(
        data.email,
      )}&limit=1`,
    );
    const exists = Array.isArray(existing?.docs) && existing.docs.length > 0;
    console.info(`[subscribe] step=duplicate_check exists=${exists}`);
    if (exists) {
      return { ok: false, error: exist[locale] };
    }
  } catch (err) {
    // Non-blocking: backend will still enforce email uniqueness on POST.
    console.error("[subscribe] step=duplicate_check error:", err);
  }

  // ── step 4: persist (backend POST) ────────────────────────────────────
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
    console.error("[subscribe] step=persist network error:", err);
    await sendSubscribeFailureEmail(data.email, data.phone, locale);
    return { ok: false, error: errors[locale] };
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error(
      `[subscribe] step=persist failed ${response.status} ${response.statusText}: ${body}`,
    );
    // Payload returns a generic 500 "Something went wrong." on duplicate
    // email with no indication that duplication is the cause. On any 5xx
    // we re-run the duplicate lookup: if the record is there now, it was
    // a race between step 3 and step 4 (or the client retried) and the
    // honest answer to the user is "already subscribed", not a scary
    // backend error.
    if (response.status >= 500) {
      try {
        const recheck = await fetchApi(
          `${ApiRouts.EMAIL_SUBSCRIBE}?where[email][equals]=${encodeURIComponent(
            data.email,
          )}&limit=1`,
        );
        if (Array.isArray(recheck?.docs) && recheck.docs.length > 0) {
          console.info(
            "[subscribe] step=persist 500 masked a duplicate — surfacing as 'already subscribed'",
          );
          return { ok: false, error: exist[locale] };
        }
      } catch (err) {
        console.error("[subscribe] step=persist recheck error:", err);
      }
    }
    await sendSubscribeFailureEmail(data.email, data.phone, locale);
    return { ok: false, error: errors[locale] };
  }

  const createdId = await response
    .clone()
    .json()
    .then((j) => j?.doc?.id)
    .catch(() => undefined);
  console.info(
    `[subscribe] step=persist ok id=${createdId ?? "<unknown>"}`,
  );

  // From here on the subscription is persisted. Side effects must not fail
  // the whole action and must not be allowed to silently rot — each failure
  // gets its own log line and lands in `warnings` for operational alerting.
  const warnings: string[] = [];

  // ── step 5: emails (admin + user) ─────────────────────────────────────
  try {
    const emailResult = await sendEmail({
      adminData: data,
      userEmail: data.email,
      adminSubject: "New Subscribe — Identity Foundation",
      userSubject: subjects[locale],
      adminTemplate: EmailSubscribeTemplate,
      userTemplate: () => userTemplates[locale]({ status: "success" }),
    });
    console.info(
      `[subscribe] step=email adminOk=${emailResult.adminOk} userOk=${emailResult.userOk}`,
    );
    if (!emailResult.adminOk) warnings.push("admin_email_failed");
    if (!emailResult.userOk) warnings.push("user_email_failed");
  } catch (err) {
    console.error("[subscribe] step=email crashed:", err);
    warnings.push("email_crashed");
  }

  // ── step 6: Telegram admin notification ───────────────────────────────
  try {
    const tgResult = await sendTelegramMessage(
      [
        "<b>🎉 New Subscribe</b>",
        `📧 Email: ${escapeTelegramHtml(data.email)}`,
        `📱 Phone: ${escapeTelegramHtml(data.phone)}`,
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
    console.info(
      `[subscribe] step=telegram ok=${tgResult.ok} reason=${tgResult.reason ?? "-"}`,
    );
    if (!tgResult.ok) {
      warnings.push(`telegram_failed:${tgResult.reason ?? "unknown"}`);
    }
  } catch (err) {
    console.error("[subscribe] step=telegram crashed:", err);
    warnings.push("telegram_crashed");
  }

  console.info(
    `[subscribe] step=complete email=${data.email} warnings=${warnings.join(",") || "none"}`,
  );

  return {
    ok: true,
    returnUrl: "https://t.me/armenianid",
    telegramLink: "https://t.me/@ArmidNotifyBot",
    warnings: warnings.length ? warnings : undefined,
  };
}
