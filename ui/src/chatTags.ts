import type { ChatSession, ChatTag, ChatTagFilter } from "./api";
import { m } from "./paraglide/messages.js";

export const CHAT_TAGS: ChatTag[] = ["red", "orange", "yellow", "green", "blue", "purple", "gray"];
export const ALL_CHAT_TAGS: ChatTagFilter = { tags: [], hideTags: false };

export const chatTagLabel = (tag: ChatTag): string => ({
  red: m.chat_tag_red,
  orange: m.chat_tag_orange,
  yellow: m.chat_tag_yellow,
  green: m.chat_tag_green,
  blue: m.chat_tag_blue,
  purple: m.chat_tag_purple,
  gray: m.chat_tag_gray,
})[tag]();

export const chatTagClass: Record<ChatTag, string> = {
  red: "bg-accent-red",
  orange: "bg-accent-orange",
  yellow: "bg-mark-amber",
  green: "bg-mark-green",
  blue: "bg-accent-blue",
  purple: "bg-accent-purple",
  gray: "bg-subtext",
};

export function matchesChatTags(session: Pick<ChatSession, "tags">, filter: ChatTagFilter): boolean {
  return !filter.tags.length || filter.tags.some((tag) => session.tags?.includes(tag)) !== filter.hideTags;
}
