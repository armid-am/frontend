export type TelegramResult = { ok: boolean; reason?: string };

export async function sendTelegramMessage(
  text: string,
): Promise<TelegramResult> {
  const token = process.env.TELEGRAM_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.warn(
      "[telegram] env missing (TELEGRAM_TOKEN / TELEGRAM_CHAT_ID), skipping notification",
    );
    return { ok: false, reason: "env_missing" };
  }

  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
      }),
    });
  } catch (err) {
    console.error("[telegram] network error:", err);
    return { ok: false, reason: "network_error" };
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[telegram] API ${res.status} ${res.statusText}:`, body);
    return { ok: false, reason: `api_${res.status}` };
  }

  return { ok: true };
}
