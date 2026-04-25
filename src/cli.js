#!/usr/bin/env node

import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { installPack, loadPack, listPacks, readPackSource, validatePackShape } from "./lib/packs.js";
import { initState, loadState, saveState, getStateFilePath } from "./lib/store.js";
import { applyOutcome, buildPlan, getDashboard } from "./lib/scheduler.js";
import { runTui } from "./tui.js";

function parseArgs(argv) {
  const args = [];
  const flags = {};

  for (const part of argv) {
    if (part.startsWith("--")) {
      const [key, value] = part.slice(2).split("=");
      flags[key] = value ?? true;
      continue;
    }

    args.push(part);
  }

  return { args, flags };
}

function printPackList() {
  const packs = listPacks();
  console.log("Available curriculum packs:\n");

  for (const pack of packs) {
    console.log(`- ${pack.id}`);
    console.log(`  ${pack.domainTitle} / ${pack.title} [${pack.level}]`);
    console.log(`  ${pack.description}`);
    console.log(`  ${pack.subjectCount} subjects, ${pack.topicCount} topics, default goal ${pack.defaultGoalMinutes}m\n`);
  }
}

function formatResources(resources) {
  return resources
    .map((resource) => `    - ${resource.title} (${resource.type})\n      ${resource.url}\n      ${resource.why}`)
    .join("\n");
}

function printPlan(plan) {
  if (plan.tasks.length === 0) {
    console.log("No tasks available. You may have completed this pack or need to add more topics.");
    return;
  }

  console.log(`Today's plan: ${plan.tasks.length} tasks for about ${plan.goalMinutes} minutes.\n`);

  plan.tasks.forEach((task, index) => {
    console.log(`${index + 1}. ${task.title} [${task.mode.toUpperCase()}]`);
    console.log(`   Subject: ${task.subjectTitle}`);
    console.log(`   Time: ${task.durationMinutes}m`);
    console.log(`   Why: ${task.why}`);
    console.log(`   Focus: ${task.topic.summary}`);
    console.log(`   Retrieval prompts:`);
    for (const prompt of task.topic.retrievalPrompts) {
      console.log(`   - ${prompt}`);
    }
    console.log(`   Exercise: ${task.topic.exercisePrompt}`);
    console.log(`   Resources:\n${formatResources(task.topic.resources)}\n`);
  });
}

function printStatus(pack, state) {
  const dashboard = getDashboard(pack, state);
  console.log(`${dashboard.packTitle}`);
  console.log(`State file: ${getStateFilePath()}`);
  console.log(`Daily goal: ${dashboard.goalMinutes} minutes`);
  console.log(`Progress: ${dashboard.mastered}/${dashboard.topicCount} topics at mastery threshold`);
  console.log(`Started: ${dashboard.started}`);
  console.log(`Due reviews: ${dashboard.due}\n`);

  if (dashboard.nextTopics.length > 0) {
    console.log("Next unlocked topics:");
    for (const topic of dashboard.nextTopics) {
      console.log(`- ${topic.title} (${topic.subjectTitle})`);
    }
    console.log("");
  }

  if (dashboard.recent.length > 0) {
    console.log("Recent work:");
    for (const entry of dashboard.recent) {
      const result =
        entry.kind === "practice"
          ? `practice ${entry.correct === true ? "correct" : entry.correct === false ? "missed" : "checked"}`
          : `score ${entry.score}`;
      console.log(`- ${entry.title} | ${result} | ${entry.at}`);
    }
  }
}

async function runSession(pack, state) {
  const plan = buildPlan(pack, state);
  if (plan.tasks.length === 0) {
    console.log("No session tasks available.");
    return;
  }

  const rl = readline.createInterface({ input, output });

  console.log("Session rules:");
  console.log("- try retrieval before looking");
  console.log("- work on paper if possible");
  console.log("- use the score honestly: 0 failed, 4 fluent\n");

  for (const [index, task] of plan.tasks.entries()) {
    console.log(`${index + 1}. ${task.title} [${task.mode}]`);
    console.log(`Subject: ${task.subjectTitle}`);
    console.log(`Why: ${task.why}`);
    console.log(`Summary: ${task.topic.summary}`);
    console.log("Retrieval prompts:");
    for (const prompt of task.topic.retrievalPrompts) {
      console.log(`- ${prompt}`);
    }
    console.log(`Exercise: ${task.topic.exercisePrompt}`);
    console.log("Resources:");
    for (const resource of task.topic.resources) {
      console.log(`- ${resource.title}: ${resource.url}`);
    }

    let score;
    while (score === undefined) {
      const answer = await rl.question("Score yourself 0-4: ");
      const parsed = Number.parseInt(answer, 10);
      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 4) {
        score = parsed;
      } else {
        console.log("Enter an integer from 0 to 4.");
      }
    }

    applyOutcome(pack, state, task.topicId, score, new Date());
    console.log("");
  }

  rl.close();
  saveState(state);
  console.log("Session saved.");
}

async function main() {
  const { args, flags } = parseArgs(process.argv.slice(2));
  const command = args[0] ?? "app";

  if (command === "app") {
    let state = null;
    let pack = null;

    try {
      state = loadState();
      pack = loadPack(state.packId);
    } catch {
      state = null;
      pack = null;
    }

    await runTui(pack, state);
    return;
  }

  if (command === "help") {
    console.log("Commands: app | list-packs | install-module <file-or-url> | validate-module <file-or-url> | init <pack-id> [--goal=minutes] | status | plan | session | complete <topic-id> <0-4>");
    return;
  }

  if (command === "list-packs") {
    printPackList();
    return;
  }

  if (command === "validate-module") {
    const source = args[1];
    if (!source) {
      throw new Error("Usage: validate-module <file-or-url>");
    }

    const rawText = await readPackSource(source);
    const moduleInfo = validatePackShape(JSON.parse(rawText));
    console.log(`Valid module: ${moduleInfo.domainTitle} / ${moduleInfo.title} (${moduleInfo.id})`);
    return;
  }

  if (command === "install-module") {
    const source = args[1];
    if (!source) {
      throw new Error("Usage: install-module <file-or-url>");
    }

    const installed = await installPack(source);
    console.log(`Installed ${installed.title} (${installed.id})`);
    console.log(`Path: ${installed.destination}`);
    return;
  }

  if (command === "init") {
    const packId = args[1];
    if (!packId) {
      throw new Error("Usage: init <pack-id> [--goal=minutes]");
    }

    const pack = loadPack(packId);
    const goalMinutes = flags.goal ? Number.parseInt(String(flags.goal), 10) : undefined;
    const state = initState(pack, goalMinutes, new Date());
    console.log(`Initialized ${pack.title}.`);
    console.log(`State file: ${getStateFilePath()}`);
    console.log(`Daily goal: ${state.goalMinutes} minutes`);
    return;
  }

  const state = loadState();
  const pack = loadPack(state.packId);

  if (command === "status") {
    printStatus(pack, state);
    return;
  }

  if (command === "plan") {
    const plan = buildPlan(pack, state);
    printPlan(plan);
    return;
  }

  if (command === "complete") {
    const topicId = args[1];
    const score = Number.parseInt(args[2], 10);
    if (!topicId || Number.isNaN(score)) {
      throw new Error("Usage: complete <topic-id> <0-4>");
    }

    applyOutcome(pack, state, topicId, score, new Date());
    saveState(state);
    console.log(`Recorded ${topicId} with score ${score}.`);
    return;
  }

  if (command === "session") {
    await runSession(pack, state);
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
