function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeAnswer(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function ensureProblemAttempts(topicState) {
  topicState.problemAttempts ??= {};
  return topicState.problemAttempts;
}

export function getProblems(topic) {
  return topic.problems ?? [];
}

export function getProblemProgress(topic, topicState) {
  const attempts = ensureProblemAttempts(topicState);
  const problems = getProblems(topic);
  const solved = problems.filter((problem) => attempts[problem.id]?.solved).length;

  return {
    solved,
    total: problems.length,
    problems: problems.map((problem) => ({
      ...problem,
      attempt: attempts[problem.id] ?? null
    }))
  };
}

export function validateAnswer(problem, answer) {
  const validator = problem.validator ?? { type: "self" };
  const normalized = normalizeAnswer(answer);

  if (validator.type === "number") {
    const actual = Number.parseFloat(normalized);
    const expected = Number(validator.value);
    const tolerance = validator.tolerance ?? 0;
    const correct = Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
    return {
      correct,
      message: correct ? problem.explanation : validator.feedback ?? `Expected ${expected}.`
    };
  }

  if (validator.type === "exact") {
    const accepted = (validator.values ?? []).map(normalizeAnswer);
    const correct = accepted.includes(normalized);
    return {
      correct,
      message: correct ? problem.explanation : validator.feedback ?? "That does not match the expected answer."
    };
  }

  if (validator.type === "keywords") {
    const required = validator.all ?? [];
    const missing = required.filter((keyword) => !normalized.includes(normalizeAnswer(keyword)));
    const correct = missing.length === 0;
    return {
      correct,
      message: correct ? problem.explanation : validator.feedback ?? `Missing: ${missing.join(", ")}`
    };
  }

  if (validator.type === "regex") {
    const pattern = new RegExp(validator.pattern, validator.flags ?? "i");
    const correct = pattern.test(String(answer));
    return {
      correct,
      message: correct ? problem.explanation : validator.feedback ?? "The answer did not match the expected pattern."
    };
  }

  return {
    correct: null,
    message: problem.explanation ?? "Self-check this answer against your reasoning."
  };
}

export function recordProblemAttempt(pack, state, topicId, problemId, answer, result, now = new Date()) {
  const topic = pack.topicMap[topicId];
  if (!topic) {
    throw new Error(`Unknown topic: ${topicId}`);
  }

  const problem = getProblems(topic).find((candidate) => candidate.id === problemId);
  if (!problem) {
    throw new Error(`Unknown problem: ${problemId}`);
  }

  const topicState = state.topicStates[topicId];
  const attempts = ensureProblemAttempts(topicState);
  const previousAttempt = attempts[problemId] ?? { attempts: 0, solved: false };
  const correct = result.correct === true;

  attempts[problemId] = {
    attempts: previousAttempt.attempts + 1,
    solved: previousAttempt.solved || correct,
    lastAnswer: answer,
    lastCorrect: result.correct,
    updatedAt: now.toISOString()
  };

  const difficultyFactor = 1 / (1 + Math.max(0, topic.difficulty - 1) * 0.18);
  const delta = correct ? 0.16 * difficultyFactor : -0.035;
  topicState.mastery = clamp((topicState.mastery ?? 0) + delta, 0.02, 1);
  topicState.exposures = Math.max(topicState.exposures ?? 0, 1);
  topicState.lastScore = correct ? 3 : 1;
  topicState.lastStudiedAt = now.toISOString();
  topicState.correctStreak = correct ? (topicState.correctStreak ?? 0) + 1 : 0;
  topicState.stabilityHours = correct ? Math.max(topicState.stabilityHours ?? 0, 48) : 12;
  topicState.nextReviewAt = new Date(now.getTime() + topicState.stabilityHours * 60 * 60 * 1000).toISOString();

  state.history.push({
    at: now.toISOString(),
    kind: "practice",
    topicId: topic.id,
    title: topic.title,
    subjectId: topic.subjectId,
    problemId,
    correct: result.correct
  });

  return state;
}
