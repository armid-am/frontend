"use client";
import { subscribeAction } from "./subscribe.action";
import { emailSubscribeShema } from "./schema";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { useMedia } from "react-use";

export type TranslateFn = (key: string) => string;
export const useSubscribeForm = () => {
  const [isPending, startTransition] = useTransition();
  const _locale = useLocale();
  const locale = (_locale ?? "en") as "ru" | "en" | "hy";
  const t = useTranslations("Subscribe");
  const tForm = useTranslations("Footer.Subscribe.form");
  const isMobile = useMedia("(min-width: 768px)", true);
  const form = useForm({
    resolver: zodResolver(emailSubscribeShema(tForm)),
    defaultValues: {
      email: "",
      phone: "",
    },
  });

  const onSubmit = async (data: any) => {
    startTransition(async () => {
      try {
        const res = await subscribeAction(data, locale);

        if (!res.ok) {
          toast.error(res?.error || t("messagePopup.fail"), {
            position: "bottom-right",
          });
          // Keep the inputs intact so the user can correct them instead of
          // retyping everything after a rate-limit / duplicate / network hit.
          return;
        }
        toast.success(t("messagePopup.success"), {
          position: !isMobile ? "bottom-center" : "bottom-right",
          icon: "🎉",
          style: {
            paddingInline: "16px",
            paddingBlock: "8px",
            maxWidth: !isMobile ? "100%" : "350px",
          },
          duration: 8000,
        });
        form.reset();

        setTimeout(() => {
          window.open(res.returnUrl, "_blank");
        }, 3000);
      } catch (e: any) {
        console.error("[subscribe] client submit failed:", e);
        toast.error(t("messagePopup.fail"), { position: "bottom-right" });
      }
    });
  };

  return { form, onSubmit, isPending };
};
