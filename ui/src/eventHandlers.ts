import type { ChatMessage, ChatSession, Project, Run, SidebarCard } from "./api";
import type { ContextUsage, HostView, UpdateStatus } from "./api.gen";
import type { EventFeed } from "./eventSocket";
import type {
  ChatEvent,
  DataDirMoveEvent,
  HarnessAuthEvent,
  OrxEventHandlers,
  OverleafEvent,
  RunLogEvent,
} from "./events";
import type { RunMonitorEvent } from "./runMonitor/types";

const DEFAULT_MAX_SESSIONS = 256;
const DEFAULT_MAX_MESSAGES_PER_SESSION = 64;

interface SessionMessageState {
  seenIds: Set<string>;
  latestCreatedAt: number;
}

export interface ProjectActivityMessageGate {
  shouldEmit(sessionId: string, message: { id: string; createdAt: number }): boolean;
  deleteSession(sessionId: string): void;
  reset(): void;
  size(): number;
}

export function createProjectActivityMessageGate(options?: {
  maxSessions?: number;
  maxMessagesPerSession?: number;
}): ProjectActivityMessageGate {
  const maxSessions = Math.max(1, options?.maxSessions ?? DEFAULT_MAX_SESSIONS);
  const maxMessagesPerSession = Math.max(1, options?.maxMessagesPerSession ?? DEFAULT_MAX_MESSAGES_PER_SESSION);
  const sessions = new Map<string, SessionMessageState>();

  function shouldEmit(sessionId: string, message: { id: string; createdAt: number }): boolean {
    const existing = sessions.get(sessionId);
    if (!existing) {
      sessions.set(sessionId, {
        seenIds: new Set([message.id]),
        latestCreatedAt: message.createdAt,
      });
      if (sessions.size > maxSessions) {
        const oldestSession = sessions.keys().next().value;
        if (oldestSession !== undefined) sessions.delete(oldestSession);
      }
      return true;
    }

    const isNewMessage = !existing.seenIds.has(message.id);
    const hasNewerTimestamp = message.createdAt > existing.latestCreatedAt;

    sessions.delete(sessionId);
    sessions.set(sessionId, existing);

    existing.seenIds.delete(message.id);
    existing.seenIds.add(message.id);
    if (existing.seenIds.size > maxMessagesPerSession) {
      const oldestMessage = existing.seenIds.values().next().value;
      if (oldestMessage !== undefined) existing.seenIds.delete(oldestMessage);
    }

    if (hasNewerTimestamp) existing.latestCreatedAt = message.createdAt;

    return isNewMessage || hasNewerTimestamp;
  }

  function deleteSession(sessionId: string) {
    sessions.delete(sessionId);
  }

  function reset() {
    sessions.clear();
  }

  function size() {
    return sessions.size;
  }

  return {
    shouldEmit,
    deleteSession,
    reset,
    size,
  };
}

export interface EventStreamHandlerDeps {
  getHandlers: () => OrxEventHandlers;
  activityGate: ProjectActivityMessageGate;
  emitProjectActivityEvent: () => void;
  emitChat: (ev: ChatEvent) => void;
  emitRunLog: (ev: RunLogEvent) => void;
  emitEntityRunLog: (ev: RunLogEvent) => void;
  emitHost: (host: HostView) => void;
  emitHarnessAuth: (ev: HarnessAuthEvent) => void;
  emitHarnessCatalog: () => void;
  emitDataDirMove: (ev: DataDirMoveEvent) => void;
  emitOverleaf: (ev: OverleafEvent) => void;
  emitUpdateStatus: (status: UpdateStatus) => void;
}

export function createEventStreamHandlers(deps: EventStreamHandlerDeps): EventFeed["handlers"] {
  const {
    getHandlers,
    activityGate,
    emitProjectActivityEvent,
    emitChat,
    emitRunLog,
    emitEntityRunLog,
    emitHost,
    emitHarnessAuth,
    emitHarnessCatalog,
    emitDataDirMove,
    emitOverleaf,
    emitUpdateStatus,
  } = deps;

  return {
    "resync.required": () => {
      activityGate.reset();
      getHandlers().onReconnect?.();
      emitChat({ type: "reconnected" });
      emitProjectActivityEvent();
    },
    "run.updated": (d) => {
      emitProjectActivityEvent();
      getHandlers().onRun(d.run as Run);
    },
    "run.monitor": (d) => {
      const event = d as RunMonitorEvent;
      if (event.runId) getHandlers().onRunMonitor?.(event);
    },
    "experiment.updated": (d) => {
      emitProjectActivityEvent();
      getHandlers().onExperiment?.(d.experiment);
    },
    "project.updated": (d) => {
      emitProjectActivityEvent();
      getHandlers().onProject?.(d.project as Project);
    },
    "files.updated": (d) => getHandlers().onArtifacts?.(d.projectId),
    "run.log": (d) => {
      const event: RunLogEvent = { ...d, generation: d.generation ?? undefined };
      emitRunLog(event);
      emitEntityRunLog(event);
    },
    "host.updated": (host) => {
      if (host.alias) emitHost(host);
    },
    "chat.runs": () => emitChat({ type: "runsChanged" }),
    "chat.session": (d) => {
      emitProjectActivityEvent();
      emitChat({ type: "session", session: d.session as ChatSession });
    },
    "chat.sidebar": (d) => emitChat({ type: "sidebar", cards: d.cards as SidebarCard[], totals: d.totals }),
    "chat.session.deleted": (d) => {
      activityGate.deleteSession(d.sessionId);
      emitProjectActivityEvent();
      emitChat({ type: "sessionDeleted", sessionId: d.sessionId });
    },
    "chat.message": (d) => {
      if (activityGate.shouldEmit(d.sessionId, d.message)) {
        emitProjectActivityEvent();
      }
      emitChat({ type: "message", sessionId: d.sessionId, message: d.message as ChatMessage });
    },
    "chat.busy": (d) => {
      emitProjectActivityEvent();
      emitChat({ type: "busy", sessionId: d.sessionId, busy: d.busy });
    },
    "chat.background": (d) => emitChat({ type: "background", sessionId: d.sessionId }),
    "chat.usage": (d) => emitChat({ type: "usage", sessionId: d.sessionId, usage: d.usage as ContextUsage | null }),
    "chat.queued": (d) => emitChat({ type: "queued", sessionId: d.sessionId, items: d.items }),
    "chat.branch": (d) => emitChat({ type: "branch", sessionId: d.sessionId, activeLeafId: d.activeLeafId ?? null }),
    "swarm.updated": (d) => {
      emitProjectActivityEvent();
      emitChat({ type: "swarmUpdated", ...d });
    },
    "harness.auth": (d) => emitHarnessAuth({ harness: d.harness, authState: d.authState }),
    "harness.catalog": () => emitHarnessCatalog(),
    "usage.changed": () => getHandlers().onUsageChanged?.(),
    "datadir.move.progress": (d) => emitDataDirMove({ type: "progress", ...d }),
    "datadir.move.done": (d) => emitDataDirMove({ type: "done", path: d.path, oldPathLeft: d.oldPathLeft ?? undefined }),
    "datadir.move.error": (d) => emitDataDirMove({ type: "error", error: d.error }),
    "update.status": emitUpdateStatus,
    "overleaf.live": (d) => emitOverleaf({ type: "live", key: d.key, status: d.status }),
    "overleaf.pulled": (d) => emitOverleaf({ type: "pulled", key: d.key, paths: d.paths }),
  };
}
