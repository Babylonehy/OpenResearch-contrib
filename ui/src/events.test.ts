/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ChatSession, LocalExperiment, ProjectView, WireMessage } from "./api.gen.ts";
import {
  createEventStreamHandlers,
  createProjectActivityMessageGate,
} from "./eventHandlers.ts";
import type { ChatEvent } from "./events.ts";

function makeMessage(id: string, createdAt: number, text = "chunk"): WireMessage {
  return {
    id,
    role: "assistant",
    parts: [{ id: "p0", type: "text", text }],
    createdAt,
  };
}

function createHarness(gateOptions?: { maxSessions?: number; maxMessagesPerSession?: number }) {
  let activityCount = 0;
  let reconnectCount = 0;
  const chatEvents: ChatEvent[] = [];
  const activityGate = createProjectActivityMessageGate(gateOptions);

  const handlers = createEventStreamHandlers({
    getHandlers: () => ({
      onRun: () => {},
      onReconnect: () => {
        reconnectCount += 1;
      },
    }),
    activityGate,
    emitProjectActivityEvent: () => {
      activityCount += 1;
    },
    emitChat: (ev) => {
      chatEvents.push(ev);
    },
    emitRunLog: () => {},
    emitEntityRunLog: () => {},
    emitHost: () => {},
    emitHarnessAuth: () => {},
    emitHarnessCatalog: () => {},
    emitDataDirMove: () => {},
    emitOverleaf: () => {},
    emitUpdateStatus: () => {},
  });

  return {
    handlers,
    activityGate,
    getActivityCount: () => activityCount,
    getReconnectCount: () => reconnectCount,
    chatEvents,
  };
}

void describe("project activity chat.message SSE gating", () => {
  void it("emits project activity at most once for repeated in-place streaming updates while delivering every chat frame", () => {
    const { handlers, getActivityCount, chatEvents } = createHarness();

    for (let i = 0; i < 20; i += 1) {
      handlers["chat.message"]({
        sessionId: "sess-1",
        message: makeMessage("msg-1", 1_000, `chunk-${i}`),
      });
    }

    assert.equal(getActivityCount(), 1);
    assert.equal(chatEvents.length, 20);
    assert.equal(chatEvents[0]?.type, "message");
    assert.equal(chatEvents[19]?.type, "message");
  });

  void it("emits project activity on a new message id or newer createdAt timestamp", () => {
    const { handlers, getActivityCount } = createHarness();

    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-1", 1_000) });
    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-1", 1_000) });
    assert.equal(getActivityCount(), 1);

    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-2", 1_000) });
    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-2", 1_000) });
    assert.equal(getActivityCount(), 2);

    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-1", 1_000) });
    assert.equal(getActivityCount(), 2);

    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-2", 2_000) });
    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-2", 2_000) });
    assert.equal(getActivityCount(), 3);
  });

  void it("still emits project activity for chat.busy, chat.session, chat.session.deleted, swarm, run, experiment, project, and resync.required", () => {
    const { handlers, getActivityCount, getReconnectCount } = createHarness();

    handlers["chat.busy"]({ sessionId: "sess-1", busy: true });
    handlers["chat.busy"]({ sessionId: "sess-1", busy: false });
    handlers["chat.session"]({ session: { id: "sess-1" } as ChatSession });
    handlers["chat.session.deleted"]({ sessionId: "sess-1" });
    handlers["swarm.updated"]({ swarmId: "sw-1", sessionId: "sess-1", projectId: "proj-1", status: "running" });
    handlers["run.updated"]({ run: {} as never });
    handlers["experiment.updated"]({ experiment: {} as LocalExperiment });
    handlers["project.updated"]({ project: {} as ProjectView });
    handlers["resync.required"]({});

    assert.equal(getActivityCount(), 9);
    assert.equal(getReconnectCount(), 1);
  });

  void it("clears per-session tracking on chat.session.deleted without clearing other sessions", () => {
    const { handlers, getActivityCount } = createHarness();

    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-1", 1_000) });
    handlers["chat.message"]({ sessionId: "sess-2", message: makeMessage("msg-a", 1_000) });
    assert.equal(getActivityCount(), 2);

    handlers["chat.session.deleted"]({ sessionId: "sess-1" });
    assert.equal(getActivityCount(), 3);

    handlers["chat.message"]({ sessionId: "sess-2", message: makeMessage("msg-a", 1_000) });
    assert.equal(getActivityCount(), 3);

    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-1", 1_000) });
    assert.equal(getActivityCount(), 4);
  });

  void it("clears all tracked sessions on resync.required", () => {
    const { handlers, getActivityCount, activityGate } = createHarness();

    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-1", 1_000) });
    handlers["chat.message"]({ sessionId: "sess-2", message: makeMessage("msg-2", 1_000) });
    assert.equal(getActivityCount(), 2);
    assert.equal(activityGate.size(), 2);

    handlers["resync.required"]({});
    assert.equal(getActivityCount(), 3);
    assert.equal(activityGate.size(), 0);

    handlers["chat.message"]({ sessionId: "sess-1", message: makeMessage("msg-1", 1_000) });
    handlers["chat.message"]({ sessionId: "sess-2", message: makeMessage("msg-2", 1_000) });
    assert.equal(getActivityCount(), 5);
  });

  void it("keeps per-session and per-message tracking bounded with LRU eviction", () => {
    const gate = createProjectActivityMessageGate({ maxSessions: 2, maxMessagesPerSession: 2 });

    assert.equal(gate.shouldEmit("s1", { id: "m1", createdAt: 100 }), true);
    assert.equal(gate.shouldEmit("s2", { id: "m1", createdAt: 100 }), true);
    assert.equal(gate.shouldEmit("s1", { id: "m1", createdAt: 100 }), false);
    assert.equal(gate.shouldEmit("s3", { id: "m1", createdAt: 100 }), true);
    assert.equal(gate.size(), 2);

    assert.equal(gate.shouldEmit("s1", { id: "m1", createdAt: 100 }), false);
    assert.equal(gate.shouldEmit("s2", { id: "m1", createdAt: 100 }), true);

    assert.equal(gate.shouldEmit("s2", { id: "m2", createdAt: 100 }), true);
    assert.equal(gate.shouldEmit("s2", { id: "m3", createdAt: 100 }), true);
    assert.equal(gate.shouldEmit("s2", { id: "m2", createdAt: 100 }), false);
    assert.equal(gate.shouldEmit("s2", { id: "m1", createdAt: 100 }), true);
  });
});
