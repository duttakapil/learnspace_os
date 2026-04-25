import readline from "node:readline";
import { stdin, stdout } from "node:process";
import { loadPack, listPacks } from "./lib/packs.js";
import {
  activatePack,
  enrollPack,
  getActiveEnrollment,
  loadWorkspaceState,
  saveState
} from "./lib/store.js";
import { applyOutcome, buildPlan, getDashboard, getTopicStatus, getMasteryThreshold } from "./lib/scheduler.js";
import { getProblemProgress, getProblems, recordProblemAttempt, validateAnswer } from "./lib/practice.js";
import { getLeoProviderStatus, respondAsLeo } from "./lib/leo.js";

const ansi = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  inverse: "\x1b[7m",
  clear: "\x1b[2J\x1b[H",
  hideCursor: "\x1b[?25l",
  showCursor: "\x1b[?25h",
  fg: (r, g, b) => `\x1b[38;2;${r};${g};${b}m`,
  bg: (r, g, b) => `\x1b[48;2;${r};${g};${b}m`
};

const theme = {
  ink: ansi.fg(232, 237, 225),
  muted: ansi.fg(136, 150, 144),
  faint: ansi.fg(89, 99, 98),
  accent: ansi.fg(93, 214, 167),
  amber: ansi.fg(242, 176, 92),
  blue: ansi.fg(106, 169, 255),
  red: ansi.fg(238, 111, 101),
  panel: ansi.fg(61, 78, 75),
  activeBg: ansi.bg(71, 92, 84),
  activeFg: ansi.fg(255, 255, 246),
  activeAccent: ansi.fg(255, 230, 136)
};

function color(value, ...codes) {
  return `${codes.join("")}${value}${ansi.reset}`;
}

function stripAnsi(value) {
  return String(value).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
}

function visibleLength(value) {
  return stripAnsi(value).length;
}

function truncate(value, width) {
  const plain = stripAnsi(value);
  if (plain.length <= width) {
    return value;
  }

  return `${plain.slice(0, Math.max(0, width - 1))}…`;
}

function padRight(value, width) {
  const length = visibleLength(value);
  return `${value}${" ".repeat(Math.max(0, width - length))}`;
}

function selectedRow(value, width) {
  const plain = stripAnsi(value);
  return color(padRight(truncate(plain, width), width), theme.activeBg, theme.activeFg, ansi.bold);
}

function wrapText(text, width) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }

    if (`${current} ${word}`.length > width) {
      lines.push(current);
      current = word;
    } else {
      current = `${current} ${word}`;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines.length > 0 ? lines : [""];
}

function percent(value) {
  return `${Math.round(value * 100)}%`;
}

function progressBar(value, width) {
  const filled = Math.round(Math.max(0, Math.min(1, value)) * width);
  return `${color("█".repeat(filled), theme.accent)}${color("░".repeat(width - filled), theme.faint)}`;
}

function statusGlyph(status) {
  if (status === "mastered") {
    return color("✓", theme.accent);
  }

  if (status === "review") {
    return color("↻", theme.amber);
  }

  if (status === "active") {
    return color("●", theme.blue);
  }

  if (status === "ready") {
    return color("○", theme.ink);
  }

  return color("·", theme.faint);
}

function statusLabel(status) {
  const labels = {
    mastered: "mastered",
    review: "review due",
    active: "in progress",
    ready: "ready",
    locked: "locked"
  };

  return labels[status] ?? status;
}

function drawBox(title, lines, width, height) {
  const innerWidth = width - 4;
  const top = `${color("╭", theme.panel)}${color("─".repeat(width - 2), theme.panel)}${color("╮", theme.panel)}`;
  const bottom = `${color("╰", theme.panel)}${color("─".repeat(width - 2), theme.panel)}${color("╯", theme.panel)}`;
  const content = [` ${color(title, theme.muted, ansi.bold)}`, ...lines].slice(0, Math.max(0, height - 2));

  while (content.length < height - 2) {
    content.push("");
  }

  return [
    top,
    ...content.map((line) => {
      const clipped = truncate(line, innerWidth);
      return `${color("│", theme.panel)} ${padRight(clipped, innerWidth)} ${color("│", theme.panel)}`;
    }),
    bottom
  ];
}

function twoColumns(left, right, gap = "  ") {
  const height = Math.max(left.length, right.length);
  const lines = [];
  const leftWidth = Math.max(...left.map((line) => visibleLength(line)));

  for (let index = 0; index < height; index += 1) {
    lines.push(`${padRight(left[index] ?? "", leftWidth)}${gap}${right[index] ?? ""}`);
  }

  return lines;
}

function commandHelp() {
  return color("↑↓ move  Enter open  P practice  D plan  M modules  A assess  L Leo  / commands  Q quit", theme.muted);
}

function topicProblemSummary(topic, topicState) {
  const progress = getProblemProgress(topic, topicState);
  if (progress.total === 0) {
    return "no checkable problems yet";
  }

  return `${progress.solved}/${progress.total} problems solved`;
}

function getTopicMastery(topic, state) {
  return state.topicStates[topic.id]?.mastery ?? 0;
}

function findFirstPracticeIndex(topic, topicState) {
  const progress = getProblemProgress(topic, topicState);
  const unsolved = progress.problems.findIndex((problem) => !problem.attempt?.solved);
  return unsolved === -1 ? 0 : unsolved;
}

function groupModulesByDomain(modules) {
  const groups = [];
  for (const moduleInfo of modules) {
    let group = groups.find((candidate) => candidate.domainId === moduleInfo.domainId);
    if (!group) {
      group = {
        domainId: moduleInfo.domainId,
        domainTitle: moduleInfo.domainTitle,
        modules: []
      };
      groups.push(group);
    }
    group.modules.push(moduleInfo);
  }

  return groups;
}

function buildAssessmentQuestions(modules, domainId) {
  const questions = [];
  for (const moduleInfo of modules.filter((candidate) => candidate.domainId === domainId)) {
    const pack = loadPack(moduleInfo.id);
    for (const topic of pack.topics) {
      for (const problem of getProblems(topic).slice(0, 1)) {
        questions.push({
          moduleId: pack.id,
          moduleTitle: pack.title,
          topicTitle: topic.title,
          problem
        });
      }
    }
  }

  return questions.slice(0, 8);
}

function recommendModule(modules, domainId, correct, total) {
  const candidates = modules.filter((candidate) => candidate.domainId === domainId);
  if (candidates.length === 0) {
    return null;
  }

  const ratio = total === 0 ? 0 : correct / total;
  if (ratio < 0.45) {
    return candidates[0];
  }

  if (ratio < 0.75) {
    return candidates[Math.min(1, candidates.length - 1)];
  }

  return candidates[Math.min(2, candidates.length - 1)] ?? candidates[candidates.length - 1];
}

export async function runTui(initialPack, initialState) {
  if (!stdout.isTTY || !stdin.isTTY) {
    console.log("Interactive TUI requires a TTY. Use `npm start -- plan` or run in a real terminal.");
    return;
  }

  readline.emitKeypressEvents(stdin);
  stdin.setRawMode(true);

  let workspace = null;
  try {
    workspace = loadWorkspaceState();
  } catch {
    workspace = {
      version: 2,
      activePackId: initialState?.packId ?? null,
      enrollments: initialState ? { [initialState.packId]: initialState } : {}
    };
  }

  const modules = listPacks();
  const activeState = initialState ?? getActiveEnrollment(workspace);
  const activePack = initialPack ?? (activeState ? loadPack(activeState.packId) : null);

  const app = {
    pack: activePack,
    state: activeState,
    workspace,
    modules,
    domainGroups: groupModulesByDomain(modules),
    mode: activeState ? "modules" : "onboarding",
    selectedTopicIndex: 0,
    selectedModuleIndex: 0,
    selectedPlanIndex: 0,
    problemIndex: 0,
    answerBuffer: "",
    commandBuffer: "",
    leoBuffer: "",
    leoMessages: [
      {
        role: "leo",
        text: "I am Leo. Ask for hints, checks, explanations, or a resource. I will guide without dumping full solutions."
      }
    ],
    assessment: null,
    hintVisible: false,
    feedback: null,
    message: null,
    previousMode: "home",
    needsRender: true,
    exiting: false
  };

  if (app.state) {
    const activeIndex = app.modules.findIndex((moduleInfo) => moduleInfo.id === app.state.packId);
    app.selectedModuleIndex = activeIndex === -1 ? 0 : activeIndex;
  }

  function selectedTopic() {
    return app.pack?.topics[app.selectedTopicIndex] ?? null;
  }

  function selectedTopicState() {
    const topic = selectedTopic();
    return topic ? app.state.topicStates[topic.id] : null;
  }

  function selectedModule() {
    return app.modules[app.selectedModuleIndex] ?? null;
  }

  function isEnrolled(moduleId) {
    return Boolean(app.workspace.enrollments?.[moduleId]);
  }

  function activateModule(moduleInfo) {
    app.pack = loadPack(moduleInfo.id);
    if (isEnrolled(moduleInfo.id)) {
      app.state = activatePack(moduleInfo.id, new Date());
    } else {
      app.state = enrollPack(app.pack, moduleInfo.defaultGoalMinutes, new Date());
    }
    app.workspace = loadWorkspaceState();
    app.selectedTopicIndex = 0;
    app.mode = "home";
  }

  function setMessage(title, body, previousMode = app.mode) {
    app.message = { title, body };
    app.previousMode = previousMode;
    app.mode = "message";
  }

  function goPractice(topic = selectedTopic()) {
    if (!topic) {
      return;
    }

    app.selectedTopicIndex = app.pack.topics.findIndex((candidate) => candidate.id === topic.id);
    app.problemIndex = findFirstPracticeIndex(topic, app.state.topicStates[topic.id]);
    app.answerBuffer = "";
    app.hintVisible = false;
    app.feedback = null;
    app.mode = "practice";
  }

  function goLearn(topic = selectedTopic()) {
    if (!topic) {
      return;
    }

    app.selectedTopicIndex = app.pack.topics.findIndex((candidate) => candidate.id === topic.id);
    app.mode = "learn";
    app.feedback = null;
  }

  function renderHeader(width) {
    if (!app.pack || !app.state) {
      return [
        color(" Learnspace OS ", ansi.bold, theme.accent),
        color(" adaptive CLI learning environment", theme.muted),
        ""
      ];
    }

    const dashboard = getDashboard(app.pack, app.state);
    const mastery = dashboard.topicCount === 0 ? 0 : dashboard.mastered / dashboard.topicCount;
    const moduleInfo = app.modules.find((candidate) => candidate.id === app.pack.id);
    const label = moduleInfo ? `${moduleInfo.domainTitle} / ${app.pack.title}` : app.pack.title;
    const left = `${color(" Learnspace OS ", ansi.bold, theme.accent)} ${color(label, theme.ink)}`;
    const right = `${dashboard.mastered}/${dashboard.topicCount} mastered  ${dashboard.due} due  ${dashboard.goalMinutes}m/day`;
    const gap = Math.max(1, width - visibleLength(left) - visibleLength(right));

    return [
      `${left}${" ".repeat(gap)}${color(right, theme.muted)}`,
      `${progressBar(mastery, Math.max(20, Math.min(54, width - 2)))} ${color(percent(mastery), theme.muted)}`,
      ""
    ];
  }

  function renderOnboarding(width, height) {
    const lines = [
      color("Choose a module to enroll", ansi.bold, theme.ink),
      color("Modules are grouped by domain. You can switch or enroll in more modules later with M.", theme.muted),
      ""
    ];

    let lastDomain = null;
    app.modules.forEach((moduleInfo, index) => {
      if (moduleInfo.domainTitle !== lastDomain) {
        lines.push(color(moduleInfo.domainTitle.toUpperCase(), theme.faint));
        lastDomain = moduleInfo.domainTitle;
      }

      const selected = index === app.selectedModuleIndex;
      const marker = selected ? ">" : " ";
      const line = `${marker} ${moduleInfo.title} [${moduleInfo.level}] (${moduleInfo.topicCount} topics)`;
      lines.push(selected ? selectedRow(line, Math.min(width - 4, 88)) : line);
      lines.push(`  ${color(moduleInfo.description, theme.muted)}`);
    });

    lines.push("");
    lines.push(color("Enter enroll  A domain assessment  Up/Down choose  Q quit", theme.muted));

    return drawBox("Welcome", lines, Math.min(width, 92), Math.min(height - 4, lines.length + 4));
  }

  function renderModulesPanel(width, height) {
    const lines = [
      color("Enroll in a module or switch active progress.", ansi.bold, theme.ink),
      color("A domain assessment can recommend the right starting level.", theme.muted),
      ""
    ];

    let lastDomain = null;
    app.modules.forEach((moduleInfo, index) => {
      if (moduleInfo.domainTitle !== lastDomain) {
        lines.push(color(moduleInfo.domainTitle.toUpperCase(), theme.faint));
        lastDomain = moduleInfo.domainTitle;
      }

      const selected = index === app.selectedModuleIndex;
      const enrolled = isEnrolled(moduleInfo.id);
      const active = app.state?.packId === moduleInfo.id;
      const marker = selected ? ">" : " ";
      const status = active ? "active" : enrolled ? "enrolled" : "available";
      const line = `${marker} ${moduleInfo.title} [${moduleInfo.level}] ${status} ${moduleInfo.topicCount} topics`;
      lines.push(selected ? selectedRow(line, width - 4) : line);
      lines.push(color(`  ${moduleInfo.description}`, theme.muted));
    });

    lines.push("");
    lines.push(color("Enter enroll/open  A assess domain  B back", theme.muted));
    return drawBox("Modules", lines, width, height);
  }

  function renderTopicsPanel(width, height) {
    const lines = [];
    let lastSubject = null;

    app.pack.topics.forEach((topic, index) => {
      if (topic.subjectTitle !== lastSubject) {
        lines.push(color(topic.subjectTitle.toUpperCase(), theme.faint));
        lastSubject = topic.subjectTitle;
      }

      const topicState = app.state.topicStates[topic.id];
      const status = getTopicStatus(app.pack, app.state, topic);
      const mastery = topicState.mastery ?? 0;
      const selected = index === app.selectedTopicIndex;
      const titleWidth = Math.max(12, width - 20);
      const row = `${selected ? ">" : " "} ${statusGlyph(status)} ${truncate(topic.title, titleWidth)} ${color(percent(mastery), theme.muted)}`;
      lines.push(selected ? selectedRow(row, width - 4) : row);
    });

    return drawBox("Topics", lines, width, height);
  }

  function renderTopicDetails(width, height) {
    const topic = selectedTopic();
    const topicState = selectedTopicState();
    const status = getTopicStatus(app.pack, app.state, topic);
    const threshold = getMasteryThreshold(topic);
    const problemSummary = topicProblemSummary(topic, topicState);
    const lines = [
      `${color(topic.title, ansi.bold, theme.ink)} ${color(statusLabel(status), theme.muted)}`,
      `${progressBar(topicState.mastery ?? 0, 28)} ${color(`${percent(topicState.mastery ?? 0)} / ${percent(threshold)} threshold`, theme.muted)}`,
      "",
      ...wrapText(topic.summary, width - 4).map((line) => color(line, theme.ink)),
      "",
      `${color("Practice", theme.muted, ansi.bold)}  ${problemSummary}`,
      `${color("Session", theme.muted, ansi.bold)}   ${status === "review" ? "review is due" : "frontier work available"}`,
      "",
      color("Retrieval prompts", theme.muted, ansi.bold),
      ...topic.retrievalPrompts.flatMap((prompt) => wrapText(`- ${prompt}`, width - 4)),
      "",
      color("Exercise", theme.muted, ansi.bold),
      ...wrapText(topic.exercisePrompt, width - 4),
      "",
      color("Resources", theme.muted, ansi.bold),
      ...topic.resources.slice(0, 3).flatMap((resource) => wrapText(`- ${resource.title}: ${resource.url}`, width - 4))
    ];

    return drawBox("Topic", lines, width, height);
  }

  function renderLeoPanel(width, height) {
    const provider = getLeoProviderStatus();
    const lines = [
      `${color("Leo", ansi.bold, theme.accent)} ${color(provider.label, theme.muted)}`,
      color("Tutor mode: hints, checks, resources, no full dumps.", theme.muted),
      ""
    ];

    const messages = app.leoMessages.slice(-6);
    for (const message of messages) {
      const speaker = message.role === "user" ? "You" : "Leo";
      const speakerColor = message.role === "user" ? theme.blue : theme.accent;
      lines.push(color(speaker, speakerColor, ansi.bold));
      lines.push(...wrapText(message.text, width - 4));
      lines.push("");
    }

    lines.push(color("Ask Leo", theme.muted, ansi.bold));
    lines.push(`${color(">", theme.accent)} ${app.leoBuffer}${app.mode === "leo" ? color("█", theme.accent) : ""}`);
    lines.push("");
    lines.push(color("L focus  Enter send  Esc back", theme.muted));

    return drawBox("Leo", lines, width, height);
  }

  function renderLearnPanel(width, height) {
    const topic = selectedTopic();
    const lines = [
      color(topic.title, ansi.bold, theme.ink),
      color("Learn, retrieve, then self-score. This is meant to feel effortful.", theme.muted),
      "",
      ...wrapText(topic.summary, width - 4),
      "",
      color("Retrieval before rereading", ansi.bold, theme.amber),
      ...topic.retrievalPrompts.flatMap((prompt) => wrapText(`- ${prompt}`, width - 4)),
      "",
      color("Exercise", ansi.bold, theme.blue),
      ...wrapText(topic.exercisePrompt, width - 4),
      "",
      color("Self-score after attempting", theme.muted),
      "0 failed  1 mostly missed  2 partial  3 correct with effort  4 fluent",
      "",
      color("Press 0-4 to record, P for problems, B back", theme.muted)
    ];

    if (app.feedback) {
      lines.push("");
      lines.push(color(app.feedback, theme.accent));
    }

    return drawBox("Learn", lines, width, height);
  }

  function renderPracticePanel(width, height) {
    const topic = selectedTopic();
    const topicState = selectedTopicState();
    const progress = getProblemProgress(topic, topicState);

    if (progress.total === 0) {
      const lines = [
        color(topic.title, ansi.bold, theme.ink),
        color("This topic has retrieval practice but no immediate-check problem yet.", theme.muted),
        "",
        ...topic.retrievalPrompts.flatMap((prompt) => wrapText(`- ${prompt}`, width - 4)),
        "",
        ...wrapText(topic.exercisePrompt, width - 4),
        "",
        color("Use Learn mode to self-score this topic. B back.", theme.muted)
      ];
      return drawBox("Practice", lines, width, height);
    }

    const problem = progress.problems[app.problemIndex] ?? progress.problems[0];
    const solved = problem.attempt?.solved;
    const lines = [
      `${color(topic.title, ansi.bold, theme.ink)} ${color(`${progress.solved}/${progress.total} solved`, theme.muted)}`,
      `${color(`Problem ${app.problemIndex + 1}`, theme.muted)} ${solved ? color("solved", theme.accent) : color("unsolved", theme.amber)}`,
      "",
      ...wrapText(problem.prompt, width - 4),
      ""
    ];

    if (app.hintVisible && problem.hint) {
      lines.push(color("Hint", theme.muted, ansi.bold));
      lines.push(...wrapText(problem.hint, width - 4).map((line) => color(line, theme.amber)));
      lines.push("");
    }

    lines.push(color("Answer", theme.muted, ansi.bold));
    lines.push(`${color(">", theme.accent)} ${app.answerBuffer}${color("█", theme.accent)}`);

    if (app.feedback) {
      lines.push("");
      lines.push(...wrapText(app.feedback, width - 4).map((line) => color(line, app.feedback.startsWith("Correct") ? theme.accent : theme.red)));
    }

    lines.push("");
    lines.push(color("Enter submit  ? hint  ↑↓ switch problem  Esc back", theme.muted));

    return drawBox("Practice", lines, width, height);
  }

  function renderPlanPanel(width, height) {
    const plan = buildPlan(app.pack, app.state);
    const lines = [
      color(`Daily plan: ${plan.tasks.length} tasks, about ${plan.goalMinutes} minutes`, ansi.bold, theme.ink),
      color("This mixes due review, frontier topics, and reinforcement.", theme.muted),
      ""
    ];

    if (plan.tasks.length === 0) {
      lines.push("No available tasks.");
    }

    plan.tasks.forEach((task, index) => {
      const selected = index === app.selectedPlanIndex;
      const line = `${selected ? ">" : " "} ${task.title} [${task.mode}] ${task.durationMinutes}m`;
      lines.push(selected ? selectedRow(line, width - 4) : `${task.title} ${color(`[${task.mode}] ${task.durationMinutes}m`, theme.muted)}`);
      lines.push(...wrapText(`  ${task.why}`, width - 4).map((entry) => color(entry, theme.muted)));
    });

    lines.push("");
    lines.push(color("Enter learn  P practice  B back", theme.muted));
    return drawBox("Plan", lines, width, height);
  }

  function renderAssessmentPanel(width, height) {
    const assessment = app.assessment;
    if (!assessment) {
      return drawBox("Assessment", ["No assessment is active."], width, height);
    }

    const done = assessment.index >= assessment.questions.length;
    if (done) {
      const recommendation = recommendModule(app.modules, assessment.domainId, assessment.correct, assessment.questions.length);
      const lines = [
        color(`${assessment.domainTitle} assessment`, ansi.bold, theme.ink),
        `Score: ${assessment.correct}/${assessment.questions.length}`,
        "",
        recommendation
          ? `Leo recommends starting with: ${recommendation.title} [${recommendation.level}]`
          : "No module recommendation is available.",
        "",
        color("Enter enroll recommendation  M modules  B back", theme.muted)
      ];
      return drawBox("Assessment", lines, width, height);
    }

    const item = assessment.questions[assessment.index];
    const lines = [
      color(`${assessment.domainTitle} placement`, ansi.bold, theme.ink),
      color(`Question ${assessment.index + 1}/${assessment.questions.length} from ${item.moduleTitle} / ${item.topicTitle}`, theme.muted),
      "",
      ...wrapText(item.problem.prompt, width - 4),
      "",
      color("Answer", theme.muted, ansi.bold),
      `${color(">", theme.accent)} ${app.answerBuffer}${color("█", theme.accent)}`,
      ""
    ];

    if (app.feedback) {
      lines.push(...wrapText(app.feedback, width - 4).map((line) => color(line, app.feedback.startsWith("Correct") ? theme.accent : theme.red)));
      lines.push("");
    }

    lines.push(color("Enter submit  ? hint  Esc back", theme.muted));
    return drawBox("Assessment", lines, width, height);
  }

  function renderMessage(width, height) {
    const lines = [
      color(app.message.title, ansi.bold, theme.ink),
      "",
      ...app.message.body.flatMap((line) => wrapText(line, width - 4)),
      "",
      color("Press any key to return.", theme.muted)
    ];

    return drawBox("Notice", lines, Math.min(width, 100), Math.min(height, lines.length + 4));
  }

  function renderCommand(width, height) {
    const lines = [
      color("Command", ansi.bold, theme.ink),
      "",
      `${color("/", theme.accent)}${app.commandBuffer}${color("█", theme.accent)}`,
      "",
      color("Available: /help, /login, /leo, /modules, /plan, /quit", theme.muted)
    ];

    return drawBox("Command", lines, Math.min(width, 90), Math.min(height, lines.length + 4));
  }

  function render() {
    const width = Math.max(78, stdout.columns ?? 100);
    const height = Math.max(24, stdout.rows ?? 32);
    const header = renderHeader(width);
    const bodyHeight = height - header.length - 2;
    let body;

    if (app.mode === "onboarding") {
      body = renderOnboarding(width, bodyHeight);
    } else if (app.mode === "modules") {
      if (width < 112) {
        body = renderModulesPanel(width, bodyHeight);
      } else {
        const leftWidth = Math.min(76, Math.max(52, Math.floor(width * 0.62)));
        const rightWidth = width - leftWidth - 2;
        const selected = selectedModule();
        const lines = selected
          ? [
              color(selected.title, ansi.bold, theme.ink),
              `${selected.domainTitle} / ${selected.level}`,
              "",
              ...wrapText(selected.description, rightWidth - 4),
              "",
              `Status: ${isEnrolled(selected.id) ? "enrolled" : "available"}`,
              `Topics: ${selected.topicCount}`,
              `Default goal: ${selected.defaultGoalMinutes}m/day`,
              "",
              color("Enter enroll/open", theme.accent),
              color("A starts a short domain assessment", theme.muted)
            ]
          : ["No module selected."];
        body = twoColumns(renderModulesPanel(leftWidth, bodyHeight), drawBox("Module", lines, rightWidth, bodyHeight));
      }
    } else if (app.mode === "learn") {
      if (width >= 118) {
        const leftWidth = Math.floor(width * 0.64);
        body = twoColumns(renderLearnPanel(leftWidth, bodyHeight), renderLeoPanel(width - leftWidth - 2, bodyHeight));
      } else {
        body = renderLearnPanel(width, bodyHeight);
      }
    } else if (app.mode === "practice") {
      if (width >= 118) {
        const leftWidth = Math.floor(width * 0.64);
        body = twoColumns(renderPracticePanel(leftWidth, bodyHeight), renderLeoPanel(width - leftWidth - 2, bodyHeight));
      } else {
        body = renderPracticePanel(width, bodyHeight);
      }
    } else if (app.mode === "plan") {
      body = renderPlanPanel(width, bodyHeight);
    } else if (app.mode === "assessment") {
      if (width >= 118) {
        const leftWidth = Math.floor(width * 0.64);
        body = twoColumns(renderAssessmentPanel(leftWidth, bodyHeight), renderLeoPanel(width - leftWidth - 2, bodyHeight));
      } else {
        body = renderAssessmentPanel(width, bodyHeight);
      }
    } else if (app.mode === "leo") {
      if (app.pack && app.state && width >= 118) {
        const leftWidth = Math.floor(width * 0.55);
        body = twoColumns(renderTopicDetails(leftWidth, bodyHeight), renderLeoPanel(width - leftWidth - 2, bodyHeight));
      } else {
        body = renderLeoPanel(width, bodyHeight);
      }
    } else if (app.mode === "command") {
      body = renderCommand(width, bodyHeight);
    } else if (app.mode === "message") {
      body = renderMessage(width, bodyHeight);
    } else {
      if (width >= 128) {
        const leftWidth = Math.min(42, Math.max(34, Math.floor(width * 0.3)));
        const leoWidth = Math.min(44, Math.max(34, Math.floor(width * 0.3)));
        const middleWidth = width - leftWidth - leoWidth - 4;
        body = twoColumns(twoColumns(renderTopicsPanel(leftWidth, bodyHeight), renderTopicDetails(middleWidth, bodyHeight)), renderLeoPanel(leoWidth, bodyHeight));
      } else {
        const leftWidth = Math.min(44, Math.max(32, Math.floor(width * 0.42)));
        const rightWidth = width - leftWidth - 2;
        body = twoColumns(renderTopicsPanel(leftWidth, bodyHeight), renderTopicDetails(rightWidth, bodyHeight));
      }
    }

    stdout.write(`${ansi.clear}${ansi.hideCursor}${theme.ink}${header.join("\n")}${body.join("\n")}\n${commandHelp()}${ansi.reset}`);
    app.needsRender = false;
  }

  function selectRelative(delta, collectionLength, field) {
    app[field] = (app[field] + delta + collectionLength) % collectionLength;
  }

  function handleCommand(command) {
    const normalized = command.trim().toLowerCase();
    app.commandBuffer = "";

    if (normalized === "quit" || normalized === "q") {
      app.exiting = true;
      return;
    }

    if (normalized === "plan") {
      app.mode = "plan";
      return;
    }

    if (normalized === "modules") {
      app.mode = "modules";
      return;
    }

    if (normalized === "leo") {
      app.mode = "leo";
      return;
    }

    if (normalized === "login") {
      setMessage("AI login", [
        "Leo has a provider boundary, but this build runs in local mentor mode unless OPENAI_API_KEY is present.",
        "I am not hard-coding an unofficial ChatGPT Plus session flow into an open-source CLI. Tools that do this tend to rely on fragile or undocumented auth surfaces.",
        "The extensible design can support an experimental ChatGPT OAuth provider later if we validate the legal, technical, and maintenance constraints."
      ], "home");
      return;
    }

    setMessage("Help", [
      "M opens all modules across domains. Enter enrolls or opens a module. A starts a short domain assessment.",
      "In a module, move through topics with arrow keys. Enter learns, P practices, D opens the daily plan, and L focuses Leo.",
      "Practice mode validates answers immediately when possible. Harder constructed-response work still uses self-scoring until AI grading is added."
    ], "home");
  }

  function handleSubmitAnswer() {
    const topic = selectedTopic();
    const problem = getProblems(topic)[app.problemIndex];
    if (!problem) {
      return;
    }

    const result = validateAnswer(problem, app.answerBuffer);

    if (result.correct === null) {
      app.feedback = result.message;
      return;
    }

    recordProblemAttempt(app.pack, app.state, topic.id, problem.id, app.answerBuffer, result, new Date());
    saveState(app.state);
    app.feedback = `${result.correct ? "Correct." : "Not yet."} ${result.message}`;

    if (result.correct) {
      app.answerBuffer = "";
      const progress = getProblemProgress(topic, selectedTopicState());
      const nextUnsolved = progress.problems.findIndex((candidate) => !candidate.attempt?.solved);
      if (nextUnsolved !== -1) {
        app.problemIndex = nextUnsolved;
      }
    }
  }

  async function sendLeoMessage() {
    const text = app.leoBuffer.trim();
    if (!text) {
      return;
    }

    const topic = selectedTopic();
    app.leoMessages.push({ role: "user", text });
    app.leoMessages.push({ role: "leo", text: "Thinking. I am looking for the smallest useful hint." });
    app.leoBuffer = "";
    render();

    const reply = await respondAsLeo({
      input: text,
      topic,
      problemIndex: app.problemIndex,
      assessment: app.assessment
        ? {
            correct: app.assessment.correct,
            total: app.assessment.questions.length
          }
        : null
    });

    app.leoMessages.pop();
    app.leoMessages.push({
      role: "leo",
      text: reply
    });
  }

  function startAssessment(moduleInfo = selectedModule()) {
    if (!moduleInfo) {
      return;
    }

    const questions = buildAssessmentQuestions(app.modules, moduleInfo.domainId);
    app.assessment = {
      domainId: moduleInfo.domainId,
      domainTitle: moduleInfo.domainTitle,
      questions,
      index: 0,
      correct: 0
    };
    app.answerBuffer = "";
    app.feedback = null;
    app.mode = "assessment";
    app.leoMessages.push({
      role: "leo",
      text: `I started a short ${moduleInfo.domainTitle} placement. Keep answers short. I will recommend a module level after ${questions.length} questions.`
    });
  }

  function submitAssessmentAnswer() {
    const assessment = app.assessment;
    if (!assessment || assessment.index >= assessment.questions.length) {
      return;
    }

    const item = assessment.questions[assessment.index];
    const result = validateAnswer(item.problem, app.answerBuffer);
    if (result.correct === true) {
      assessment.correct += 1;
      app.feedback = `Correct. ${result.message}`;
    } else {
      app.feedback = `Not yet. ${item.problem.hint ?? result.message}`;
    }

    assessment.index += 1;
    app.answerBuffer = "";

    if (assessment.index >= assessment.questions.length) {
      const recommendation = recommendModule(app.modules, assessment.domainId, assessment.correct, assessment.questions.length);
      if (recommendation) {
        app.selectedModuleIndex = app.modules.findIndex((moduleInfo) => moduleInfo.id === recommendation.id);
        app.leoMessages.push({
          role: "leo",
          text: `Placement result: ${assessment.correct}/${assessment.questions.length}. I recommend ${recommendation.title}. It should be effortful without wasting you on too much review.`
        });
      }
    }
  }

  function handleKey(_chunk, key) {
    if (key?.ctrl && key.name === "c") {
      app.exiting = true;
      return;
    }

    if (app.mode === "message") {
      app.mode = app.previousMode;
      app.message = null;
      return;
    }

    if (app.mode === "command") {
      if (key.name === "return") {
        handleCommand(app.commandBuffer);
        return;
      }

      if (key.name === "escape") {
        app.mode = app.previousMode;
        return;
      }

      if (key.name === "backspace") {
        app.commandBuffer = app.commandBuffer.slice(0, -1);
        return;
      }

      if (key.sequence && key.sequence.length === 1 && !key.ctrl && !key.meta) {
        app.commandBuffer += key.sequence;
      }
      return;
    }

    if (key.name === "q" && !["leo", "practice", "assessment"].includes(app.mode)) {
      app.exiting = true;
      return;
    }

    if (key.sequence === "/") {
      app.previousMode = app.mode;
      app.commandBuffer = "";
      app.mode = "command";
      return;
    }

    if (app.mode === "onboarding") {
      if (key.name === "up") {
        selectRelative(-1, app.modules.length, "selectedModuleIndex");
      } else if (key.name === "down") {
        selectRelative(1, app.modules.length, "selectedModuleIndex");
      } else if (key.name === "return") {
        activateModule(selectedModule());
      } else if (key.name === "a") {
        startAssessment(selectedModule());
      }
      return;
    }

    if (app.mode === "modules") {
      if (key.name === "up") {
        selectRelative(-1, app.modules.length, "selectedModuleIndex");
      } else if (key.name === "down") {
        selectRelative(1, app.modules.length, "selectedModuleIndex");
      } else if (key.name === "return") {
        activateModule(selectedModule());
      } else if (key.name === "a") {
        startAssessment(selectedModule());
      } else if ((key.name === "b" || key.name === "escape") && app.pack && app.state) {
        app.mode = "home";
      } else if (key.name === "l") {
        app.mode = "leo";
      }
      return;
    }

    if (app.mode === "home") {
      if (key.name === "up") {
        selectRelative(-1, app.pack.topics.length, "selectedTopicIndex");
      } else if (key.name === "down") {
        selectRelative(1, app.pack.topics.length, "selectedTopicIndex");
      } else if (key.name === "return") {
        goLearn();
      } else if (key.name === "p") {
        goPractice();
      } else if (key.name === "d") {
        app.mode = "plan";
      } else if (key.name === "m") {
        app.mode = "modules";
      } else if (key.name === "a") {
        const moduleInfo = app.modules.find((candidate) => candidate.id === app.pack.id) ?? selectedModule();
        startAssessment(moduleInfo);
      } else if (key.name === "l") {
        app.mode = "leo";
      }
      return;
    }

    if (app.mode === "learn") {
      if (key.name === "b" || key.name === "escape") {
        app.mode = "home";
      } else if (key.name === "p") {
        goPractice();
      } else if (key.name === "l") {
        app.mode = "leo";
      } else if (key.name === "m") {
        app.mode = "modules";
      } else if (/^[0-4]$/.test(key.sequence ?? "")) {
        const score = Number.parseInt(key.sequence, 10);
        const topic = selectedTopic();
        applyOutcome(app.pack, app.state, topic.id, score, new Date());
        saveState(app.state);
        app.feedback = `Recorded ${score}/4. Next review has been scheduled.`;
      }
      return;
    }

    if (app.mode === "leo") {
      if (key.name === "q" && app.leoBuffer.length === 0) {
        app.exiting = true;
      } else if (key.name === "b" || key.name === "escape") {
        app.mode = app.pack && app.state ? "home" : "modules";
      } else if (key.name === "return") {
        void sendLeoMessage().then(render);
      } else if (key.name === "backspace") {
        app.leoBuffer = app.leoBuffer.slice(0, -1);
      } else if (key.sequence && key.sequence.length === 1 && !key.ctrl && !key.meta) {
        app.leoBuffer += key.sequence;
      }
      return;
    }

    if (app.mode === "practice") {
      const topic = selectedTopic();
      const problems = getProblems(topic);
      if (key.name === "escape") {
        app.mode = "home";
      } else if (key.sequence === "?") {
        app.hintVisible = !app.hintVisible;
      } else if (key.name === "down") {
        app.problemIndex = problems.length === 0 ? 0 : (app.problemIndex + 1) % problems.length;
        app.answerBuffer = "";
        app.feedback = null;
      } else if (key.name === "up") {
        app.problemIndex = problems.length === 0 ? 0 : (app.problemIndex - 1 + problems.length) % problems.length;
        app.answerBuffer = "";
        app.feedback = null;
      } else if (key.name === "return") {
        handleSubmitAnswer();
      } else if (key.name === "backspace") {
        app.answerBuffer = app.answerBuffer.slice(0, -1);
      } else if (key.sequence && key.sequence.length === 1 && !key.ctrl && !key.meta) {
        app.answerBuffer += key.sequence;
      }
      return;
    }

    if (app.mode === "assessment") {
      if (key.name === "escape") {
        app.mode = app.pack && app.state ? "home" : "modules";
      } else if (key.sequence === "?") {
        const item = app.assessment?.questions[app.assessment.index];
        if (item) {
          app.feedback = item.problem.hint ?? "Try the smallest concrete version first.";
        }
      } else if (key.name === "return") {
        if (app.assessment && app.assessment.index >= app.assessment.questions.length) {
          const recommendation = recommendModule(app.modules, app.assessment.domainId, app.assessment.correct, app.assessment.questions.length);
          if (recommendation) {
            activateModule(recommendation);
          }
        } else {
          submitAssessmentAnswer();
        }
      } else if (key.name === "backspace") {
        app.answerBuffer = app.answerBuffer.slice(0, -1);
      } else if (key.sequence && key.sequence.length === 1 && !key.ctrl && !key.meta) {
        app.answerBuffer += key.sequence;
      }
      return;
    }

    if (app.mode === "plan") {
      const plan = buildPlan(app.pack, app.state);
      if (key.name === "b" || key.name === "escape") {
        app.mode = "home";
      } else if (key.name === "m") {
        app.mode = "modules";
      } else if (key.name === "l") {
        app.mode = "leo";
      } else if (key.name === "up") {
        selectRelative(-1, Math.max(1, plan.tasks.length), "selectedPlanIndex");
      } else if (key.name === "down") {
        selectRelative(1, Math.max(1, plan.tasks.length), "selectedPlanIndex");
      } else if (key.name === "return") {
        const task = plan.tasks[app.selectedPlanIndex];
        if (task) {
          goLearn(task.topic);
        }
      } else if (key.name === "p") {
        const task = plan.tasks[app.selectedPlanIndex];
        if (task) {
          goPractice(task.topic);
        }
      }
    }
  }

  let cleanedUp = false;
  let resolveDone;
  const done = new Promise((resolve) => {
    resolveDone = resolve;
  });

  const onKey = (chunk, key) => {
    handleKey(chunk, key);
    app.needsRender = true;
    if (app.exiting) {
      cleanup();
      return;
    }
    render();
  };

  function cleanup() {
    if (cleanedUp) {
      return;
    }

    cleanedUp = true;
    stdin.off("keypress", onKey);
    stdin.setRawMode(false);
    stdin.pause();
    stdout.write(`${ansi.showCursor}${ansi.reset}\n`);
    resolveDone();
  }

  stdin.on("keypress", onKey);
  render();

  await done;
}
