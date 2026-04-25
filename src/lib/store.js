import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getProjectRoot } from "./packs.js";

const stateDir = path.join(getProjectRoot(), "state");
const stateFile = path.join(stateDir, "learner.json");

function nowIso(now = new Date()) {
  return now.toISOString();
}

function buildEmptyTopicStates(pack) {
  return Object.fromEntries(
    pack.topics.map((topic) => [
      topic.id,
      {
        mastery: 0,
        stabilityHours: 0,
        exposures: 0,
        correctStreak: 0,
        lastScore: null,
        lastStudiedAt: null,
        nextReviewAt: null,
        problemAttempts: {}
      }
    ])
  );
}

function makeEnrollment(pack, goalMinutes, now = new Date()) {
  return {
    packId: pack.id,
    goalMinutes: goalMinutes ?? pack.defaultGoalMinutes,
    startedAt: nowIso(now),
    updatedAt: nowIso(now),
    history: [],
    topicStates: buildEmptyTopicStates(pack)
  };
}

function normalizeEnrollment(enrollment) {
  enrollment.history ??= [];
  enrollment.topicStates ??= {};
  for (const topicState of Object.values(enrollment.topicStates)) {
    topicState.problemAttempts ??= {};
  }

  return enrollment;
}

function normalizeWorkspace(rawState) {
  if (rawState.enrollments) {
    for (const enrollment of Object.values(rawState.enrollments)) {
      normalizeEnrollment(enrollment);
    }

    rawState.version = 2;
    rawState.activePackId ??= Object.keys(rawState.enrollments)[0] ?? null;
    rawState.updatedAt ??= nowIso();
    return rawState;
  }

  const enrollment = normalizeEnrollment({
    packId: rawState.packId,
    goalMinutes: rawState.goalMinutes,
    startedAt: rawState.startedAt,
    updatedAt: rawState.updatedAt,
    history: rawState.history ?? [],
    topicStates: rawState.topicStates ?? {}
  });

  return {
    version: 2,
    activePackId: rawState.packId,
    startedAt: rawState.startedAt ?? nowIso(),
    updatedAt: rawState.updatedAt ?? nowIso(),
    enrollments: {
      [rawState.packId]: enrollment
    }
  };
}

function writeWorkspaceState(workspace, now = new Date()) {
  if (!existsSync(stateDir)) {
    mkdirSync(stateDir, { recursive: true });
  }

  const nextWorkspace = {
    ...workspace,
    updatedAt: nowIso(now)
  };

  writeFileSync(stateFile, JSON.stringify(nextWorkspace, null, 2));
  return nextWorkspace;
}

export function loadWorkspaceState() {
  if (!existsSync(stateFile)) {
    throw new Error("No learner state found. Run `npm start -- init <pack-id>` first.");
  }

  return normalizeWorkspace(JSON.parse(readFileSync(stateFile, "utf8")));
}

export function initState(pack, goalMinutes, now = new Date()) {
  let workspace;

  if (existsSync(stateFile)) {
    workspace = loadWorkspaceState();
  } else {
    workspace = {
      version: 2,
      activePackId: pack.id,
      startedAt: nowIso(now),
      updatedAt: nowIso(now),
      enrollments: {}
    };
  }

  const enrollment = makeEnrollment(pack, goalMinutes, now);
  workspace.enrollments[pack.id] = enrollment;
  workspace.activePackId = pack.id;
  writeWorkspaceState(workspace, now);
  return enrollment;
}

export function enrollPack(pack, goalMinutes, now = new Date()) {
  return initState(pack, goalMinutes, now);
}

export function activatePack(packId, now = new Date()) {
  const workspace = loadWorkspaceState();
  if (!workspace.enrollments[packId]) {
    throw new Error(`Not enrolled in module: ${packId}`);
  }

  workspace.activePackId = packId;
  writeWorkspaceState(workspace, now);
  return workspace.enrollments[packId];
}

export function getActiveEnrollment(workspace) {
  if (!workspace.activePackId) {
    return null;
  }

  return workspace.enrollments[workspace.activePackId] ?? null;
}

export function listEnrollments(workspace) {
  return Object.values(workspace.enrollments ?? {});
}

export function loadState() {
  return getActiveEnrollment(loadWorkspaceState());
}

export function saveState(state, now = new Date()) {
  let workspace;

  if (existsSync(stateFile)) {
    workspace = loadWorkspaceState();
  } else {
    workspace = {
      version: 2,
      activePackId: state.packId,
      startedAt: nowIso(now),
      updatedAt: nowIso(now),
      enrollments: {}
    };
  }

  const nextState = normalizeEnrollment({
    ...state,
    updatedAt: nowIso(now)
  });

  workspace.enrollments[nextState.packId] = nextState;
  workspace.activePackId = nextState.packId;
  writeWorkspaceState(workspace, now);
  return nextState;
}

export function getStateFilePath() {
  return stateFile;
}
