"use server";
/* eslint-disable @typescript-eslint/no-unused-vars */

import { routing } from "@/i18n/routing";

// Карта соответствия цифровых кодов валют к буквенным
// const currencyMap: Record<string, string> = {
//   "051": "AMD",
//   "840": "USD",
//   "978": "EUR",
//   "643": "RUB",
// };

const SITE_ORIGIN = "https://www.armid.am";

export async function donateAction(doc: any, locale?: string) {
  if (!doc) {
    throw new Error("no data");
  }

  // Keep the user's language across the redirect round-trip:
  //   1. the returnUrl must carry the locale prefix (`/ru/donation`) — if it
  //      doesn't, the next-intl middleware prefixes defaultLocale (`hy`) on
  //      the way back, and the user lands on `/hy/donation` regardless of
  //      the language they came from;
  //   2. the `language` field controls Ineco's own hosted payment UI;
  //      hardcoding `"hy"` used to override the user's choice.
  const safeLocale =
    locale && (routing.locales as readonly string[]).includes(locale)
      ? locale
      : routing.defaultLocale;

  // Преобразуем числовой код валюты в буквенный
  // const currencyCode = currencyMap[doc.currency] || doc.currency;

  const code = Math.floor(1000000000 + Math.random() * 9000000000).toString();
  const res = await fetch("https://pg.inecoecom.am/payment/rest/register.do", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      userName: process.env.INECO_USERNAME!,
      password: process.env.INECO_PASSWORD!,
      OrderNumber: `n_${code}`,
      amount: Number(doc.money) * 100,
      returnUrl: `${SITE_ORIGIN}/${safeLocale}/donation`,
      description: "Donation for Identity Cultural Foundation",
      language: safeLocale,
      pageView: "DESKTOP",
      recurrenceType: "AUTO",
      recurrenceFrequency: "000001",
      currency: "051",
      phone: "+37433399924",
    }),
  });

  const data = await res.json();
  // Проверяем на ошибки от платежного шлюза
  if (data.errorCode === "2" || data.errorMessage) {
    console.error("Payment gateway error:", data);
    throw new Error(data.errorMessage || "Payment registration failed");
  }
  // const { currency, ...rest } = doc;

  return data.formUrl;
}
