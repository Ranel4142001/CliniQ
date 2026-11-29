"use client";

import React, { useLayoutEffect, useMemo, useRef } from "react";
import { Lock } from "lucide-react";
import { getInitials } from "@/lib/format";
import { ChatBubbleGroup } from "@/features/consultations/components/chat/ChatBubbleGroup";
import { ROLE_LABELS } from "@/components/layout/SidebarUserCard";
import { TypingIndicator } from "@/features/consultations/components/chat/TypingIndicator";
import {
  getReceipt,
  groupMessages,
  type ChatMessageView,
} from "@/features/consultations/utils/group-messages";

/** Distance from the bottom (px) within which the user counts as "following" the conversation. */
const STICK_TO_BOTTOM_THRESHOLD_PX = 80;

interface ChatMessageListProps {
  messages: ChatMessageView[];
  currentUserId: string;
  counterpartName: string;
  isCounterpartTyping: boolean;
  /** Line under the name before the first message. */
  emptyHint?: string;
  /** Which messages sit on the viewer's side (default: the viewer's own). */
  isOwnSide?: (message: ChatMessageView) => boolean;
  /** Label groups from other people with their name and role (shared inboxes). */
  showSenderNames?: boolean;
}

export function ChatMessageList({
  messages,
  currentUserId,
  counterpartName,
  isCounterpartTyping,
  emptyHint,
  isOwnSide,
  showSenderNames = false,
}: ChatMessageListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isFollowingRef = useRef(true);

  const items = useMemo(
    () => groupMessages(messages, currentUserId, new Date(), isOwnSide),
    [messages, currentUserId, isOwnSide]
  );
  const receipt = useMemo(() => getReceipt(messages, currentUserId), [messages, currentUserId]);
  const lastMessage = messages[messages.length - 1];

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    isFollowingRef.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < STICK_TO_BOTTOM_THRESHOLD_PX;
  };

  // Keep the newest message in view, unless the user scrolled up to read history.
  // Always jump down after the user sends a message themselves.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || !lastMessage) return;
    if (isFollowingRef.current || lastMessage.sender.id === currentUserId) {
      el.scrollTop = el.scrollHeight;
    }
  }, [lastMessage, currentUserId, isCounterpartTyping]);

  if (messages.length === 0 && !isCounterpartTyping) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-2xl font-semibold text-primary">
          {getInitials(counterpartName)}
        </div>
        <p className="mt-1 text-base font-semibold text-foreground">{counterpartName}</p>
        <p className="flex max-w-[260px] items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="h-3 w-3 shrink-0" />
          {emptyHint ?? `Private to you and ${counterpartName}. Say hello 👋`}
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      role="log"
      aria-live="polite"
      aria-label={`Conversation with ${counterpartName}`}
      className="flex flex-1 flex-col gap-2 overflow-y-auto px-3 py-4"
    >
      {items.map((item) =>
        item.kind === "divider" ? (
          <p
            key={item.key}
            className="mb-1 mt-3 text-center text-[11px] font-medium text-muted-foreground first:mt-0"
          >
            {item.label}
          </p>
        ) : (
          <ChatBubbleGroup
            key={item.key}
            sender={item.sender}
            messages={item.messages}
            isMine={item.isMine}
            senderLabel={
              // Only colleagues on the viewer's own side need a name: the other party is in the header.
              showSenderNames && item.isMine && item.sender.id !== currentUserId
                ? `${item.sender.fullName} · ${ROLE_LABELS[item.sender.role] ?? item.sender.role}`
                : undefined
            }
            receipt={receipt}
            counterpartName={counterpartName}
          />
        )
      )}
      {isCounterpartTyping && <TypingIndicator name={counterpartName} />}
    </div>
  );
}
