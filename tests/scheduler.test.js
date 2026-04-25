import test from "node:test";
import assert from "node:assert/strict";
import { loadPack } from "../src/lib/packs.js";
import { buildPlan, applyOutcome, getDashboard } from "../src/lib/scheduler.js";
import { getProblemProgress, recordProblemAttempt, validateAnswer } from "../src/lib/practice.js";
import { respondAsLocalLeo } from "../src/lib/leo.js";

function createState(pack) {
  return {
    packId: pack.id,
    goalMinutes: pack.defaultGoalMinutes,
    history: [],
    topicStates: Object.fromEntries(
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
    )
  };
}

test("fresh plan starts with root topics", () => {
  const pack = loadPack("math-foundations");
  const state = createState(pack);

  const plan = buildPlan(pack, state, new Date("2026-04-24T08:00:00.000Z"));
  const topicIds = plan.tasks.map((task) => task.topicId);

  assert.ok(topicIds.includes("algebraic-manipulation"));
  assert.ok(topicIds.includes("proof-and-discrete-thinking"));
});

test("successful completion unlocks downstream topics", () => {
  const pack = loadPack("math-foundations");
  const state = createState(pack);
  const now = new Date("2026-04-24T08:00:00.000Z");

  applyOutcome(pack, state, "algebraic-manipulation", 4, now);
  applyOutcome(pack, state, "algebraic-manipulation", 4, new Date("2026-04-27T08:00:00.000Z"));

  const dashboard = getDashboard(pack, state, new Date("2026-04-28T08:00:00.000Z"));
  const unlockedIds = dashboard.nextTopics.map((topic) => topic.id);

  assert.ok(unlockedIds.includes("functions-and-notation"));
});

test("due reviews are prioritized ahead of new work", () => {
  const pack = loadPack("math-foundations");
  const state = createState(pack);
  const now = new Date("2026-04-24T08:00:00.000Z");

  applyOutcome(pack, state, "algebraic-manipulation", 2, now);

  const plan = buildPlan(pack, state, new Date("2026-04-26T20:00:00.000Z"));

  assert.equal(plan.tasks[0].topicId, "algebraic-manipulation");
  assert.equal(plan.tasks[0].mode, "review");
});

test("practice answers are validated and tracked per problem", () => {
  const pack = loadPack("math-foundations");
  const state = createState(pack);
  const topic = pack.topicMap["algebraic-manipulation"];
  const problem = topic.problems[0];
  const result = validateAnswer(problem, "5");

  assert.equal(result.correct, true);

  recordProblemAttempt(pack, state, topic.id, problem.id, "5", result, new Date("2026-04-24T08:00:00.000Z"));

  const progress = getProblemProgress(topic, state.topicStates[topic.id]);
  assert.equal(progress.solved, 1);
  assert.equal(progress.total, 2);
  assert.ok(state.topicStates[topic.id].mastery > 0);
});

test("Leo local mentor mode hints instead of dumping solutions", () => {
  const pack = loadPack("math-foundations");
  const topic = pack.topicMap["algebraic-manipulation"];

  const reply = respondAsLocalLeo({
    input: "give me the answer",
    topic,
    problemIndex: 0
  });

  assert.match(reply, /will not dump/i);
  assert.match(reply, /hint/i);
});
