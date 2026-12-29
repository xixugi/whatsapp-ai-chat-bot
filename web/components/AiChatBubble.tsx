import { Bot, CheckCheck } from "lucide-react";
import { useI18n } from "../lib/i18n.js";

export function AiChatBubble({
  message,
  time,
  delivered = true,
}: {
  message: string;
  time: string;
  delivered?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="chat chat-start">
      <div className="chat-image avatar">
        <div className="grid size-8 place-items-center rounded-box bg-accent/15 text-accent">
          <Bot aria-hidden="true" className="size-4" />
        </div>
      </div>
      <div className="chat-header mb-1 flex items-center gap-2">
        <span className="badge badge-accent badge-soft badge-xs">AI</span>
        <time className="font-mono text-[9px] text-base-content/35">{time}</time>
      </div>
      <div className="chat-bubble border border-accent/15 bg-accent/10 text-base-content max-w-md text-sm leading-6">
        {message}
      </div>
      <div className="chat-footer mt-1 flex items-center gap-1 text-[9px] text-base-content/35">
        {delivered && <CheckCheck aria-hidden="true" className="size-3 text-whatsapp" />}
        {delivered ? t("delivered") : t("waiting")}
      </div>
    </div>
  );
}
