import { useContext } from "react";
import { DirectionProvider } from "@base-ui/react/direction-provider";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { Check, Tags } from "lucide-react";
import type { ChatTag, ChatTagFilter } from "../api";
import { ALL_CHAT_TAGS, CHAT_TAGS, chatTagClass, chatTagLabel } from "../chatTags";
import { m } from "../paraglide/messages.js";
import { WorkspaceDomContext } from "../WorkspaceDom";
import { Button, IconButton, MenuItem, SEGMENTED_CLASS_NAME, Tooltip } from "./ui";

export function ChatTagMarks({ tags = [] }: { tags?: ChatTag[] }) {
  if (!tags.length) return null;
  return <span className="inline-flex shrink-0 items-center gap-1">
    {tags.map((tag) => <Tooltip key={tag} content={chatTagLabel(tag)} className="inline-flex shrink-0">
      <span aria-hidden="true" className={`size-2 rounded-full ${chatTagClass[tag]}`} />
    </Tooltip>)}
  </span>;
}

export function ChatTagMenuItems({ tags, onChange }: { tags: ChatTag[]; onChange: (tags: ChatTag[]) => void }) {
  return <>{CHAT_TAGS.map((tag) => <Menu.CheckboxItem key={tag} checked={tags.includes(tag)} closeOnClick={false}
    nativeButton render={<MenuItem size="compact" className="justify-start gap-2 data-highlighted:bg-surface" />}
    onCheckedChange={(checked) => onChange(checked ? CHAT_TAGS.filter((color) => color === tag || tags.includes(color)) : tags.filter((color) => color !== tag))}>
    <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${chatTagClass[tag]}`} />
    <span className="flex-1">{chatTagLabel(tag)}</span>
    <Menu.CheckboxItemIndicator><Check size={14} aria-hidden="true" /></Menu.CheckboxItemIndicator>
  </Menu.CheckboxItem>)}</>;
}

export function ChatTagsButton({ tags = [], onChange }: { tags?: ChatTag[]; onChange: (tags: ChatTag[]) => void }) {
  const { portalContainer } = useContext(WorkspaceDomContext);
  return <DirectionProvider direction={document.documentElement.dir === "rtl" ? "rtl" : "ltr"}>
    <Menu.Root>
      <Tooltip interactive content={m.chat_tags()}>
        <Menu.Trigger render={<IconButton aria-label={m.chat_tags()} active={tags.length > 0} />}>
          <Tags size={16} aria-hidden="true" />
        </Menu.Trigger>
      </Tooltip>
      <Menu.Portal container={portalContainer}>
        <Menu.Positioner className="z-100" side="bottom" align="end" sideOffset={6} collisionPadding={8}>
          <Menu.Popup aria-label={m.chat_tags()} className="option-menu min-w-40 rounded-md border border-border bg-background p-1 shadow-menu outline-none">
            <ChatTagMenuItems tags={tags} onChange={onChange} />
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  </DirectionProvider>;
}

export function SidebarTagFilter({ value, onChange }: { value: ChatTagFilter; onChange: (value: ChatTagFilter) => void }) {
  const { portalContainer } = useContext(WorkspaceDomContext);
  return <DirectionProvider direction={document.documentElement.dir === "rtl" ? "rtl" : "ltr"}>
    <Popover.Root>
      <Tooltip interactive content={m.chat_filter_tags()}>
        <Popover.Trigger render={<IconButton size="small" aria-label={m.chat_filter_tags()} active={value.tags.length > 0} className="text-subtext" />}>
          <Tags size={16} aria-hidden="true" />
        </Popover.Trigger>
      </Tooltip>
      <Popover.Portal container={portalContainer}>
        <Popover.Positioner className="z-100" positionMethod="fixed" side="bottom" align="end" sideOffset={6} collisionPadding={12}>
          <Popover.Popup aria-label={m.chat_filter_tags()} className="w-64 max-w-[calc(100vw-2rem)] max-h-(--available-height) overflow-y-auto rounded-lg border border-border bg-background p-2 shadow-dropdown outline-none">
            <div className={`${SEGMENTED_CLASS_NAME} mb-2 w-full [&_button]:whitespace-nowrap`} role="group" aria-label={m.chat_filter_tags()}>
              <button className={!value.hideTags ? "active flex-1" : "flex-1"} aria-pressed={!value.hideTags} onClick={() => onChange({ ...value, hideTags: false })}>{m.chat_tags_show()}</button>
              <button className={value.hideTags ? "active flex-1" : "flex-1"} aria-pressed={value.hideTags} onClick={() => onChange({ ...value, hideTags: true })}>{m.chat_tags_hide()}</button>
            </div>
            {CHAT_TAGS.map((tag) => <MenuItem key={tag} size="compact" className="min-h-8 justify-start gap-2" aria-pressed={value.tags.includes(tag)}
              onClick={() => onChange({ ...value, tags: value.tags.includes(tag) ? value.tags.filter((color) => color !== tag) : CHAT_TAGS.filter((color) => color === tag || value.tags.includes(color)) })}>
              <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${chatTagClass[tag]}`} />
              <span className="flex-1">{chatTagLabel(tag)}</span>
              {value.tags.includes(tag) && <Check size={14} aria-hidden="true" />}
            </MenuItem>)}
            <Button variant="ghost" size="small" className="mt-2 w-full" disabled={!value.tags.length} onClick={() => onChange(ALL_CHAT_TAGS)}>{m.chat_tags_show_all()}</Button>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </DirectionProvider>;
}
