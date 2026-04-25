function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function hoursFromNow(now, hours) {
  return new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString();
}

function getTopicState(state, topicId) {
  return state.topicStates[topicId];
}

export function getMasteryThreshold(topic) {
  return topic.difficulty >= 3 ? 0.72 : 0.65;
}

export function prerequisitesSatisfied(pack, state, topic) {
  return topic.prerequisites.every((prereqId) => {
    const prereqTopic = pack.topicMap[prereqId];
    const prereqState = getTopicState(state, prereqId);
    return prereqState.mastery >= getMasteryThreshold(prereqTopic);
  });
}

export function getTopicStatus(pack, state, topic, now = new Date()) {
  const topicState = getTopicState(state, topic.id);
  const mastered = topicState.mastery >= getMasteryThreshold(topic);
  const due = topicState.nextReviewAt && new Date(topicState.nextReviewAt) <= now;
  const unlocked = prerequisitesSatisfied(pack, state, topic);

  if (mastered && due) {
    return "review";
  }

  if (mastered) {
    return "mastered";
  }

  if (topicState.exposures > 0 && due) {
    return "review";
  }

  if (topicState.exposures > 0) {
    return "active";
  }

  if (unlocked) {
    return "ready";
  }

  return "locked";
}

function getHistorySubjects(state, limit = 6) {
  return state.history
    .slice(-limit)
    .map((entry) => entry.subjectId)
    .filter(Boolean);
}

function subjectPenalty(subjectId, recentSubjects) {
  const distance = recentSubjects.findIndex((recent) => recent === subjectId);
  if (distance === -1) {
    return 0;
  }

  return recentSubjects.length - distance;
}

function scoreDueReview(now, topic, topicState, recentSubjects) {
  const dueAt = topicState.nextReviewAt ? new Date(topicState.nextReviewAt) : now;
  const overdueHours = Math.max(0, (now.getTime() - dueAt.getTime()) / (60 * 60 * 1000));
  return overdueHours * 2 + (1 - topicState.mastery) * 10 - subjectPenalty(topic.subjectId, recentSubjects);
}

function scoreNewTopic(topic, recentSubjects) {
  return 20 - topic.difficulty * 2 - subjectPenalty(topic.subjectId, recentSubjects);
}

function scoreReinforcement(topic, topicState, recentSubjects) {
  return (1 - topicState.mastery) * 12 + topicState.exposures - subjectPenalty(topic.subjectId, recentSubjects);
}

function pickBySubjectSpread(items, scoreFn) {
  return [...items].sort((a, b) => scoreFn(b) - scoreFn(a));
}

export function buildPlan(pack, state, now = new Date()) {
  const recentSubjects = getHistorySubjects(state);
  const dueReviews = [];
  const newTopics = [];
  const reinforcementTopics = [];

  for (const topic of pack.topics) {
    const topicState = getTopicState(state, topic.id);
    const started = topicState.exposures > 0;
    const due = topicState.nextReviewAt && new Date(topicState.nextReviewAt) <= now;

    if (started && due) {
      dueReviews.push(topic);
      continue;
    }

    if (!started && prerequisitesSatisfied(pack, state, topic)) {
      newTopics.push(topic);
      continue;
    }

    if (started && topicState.mastery < getMasteryThreshold(topic)) {
      reinforcementTopics.push(topic);
    }
  }

  const rankedDue = pickBySubjectSpread(dueReviews, (topic) =>
    scoreDueReview(now, topic, getTopicState(state, topic.id), recentSubjects)
  );
  const rankedNew = pickBySubjectSpread(newTopics, (topic) => scoreNewTopic(topic, recentSubjects));
  const rankedReinforcement = pickBySubjectSpread(reinforcementTopics, (topic) =>
    scoreReinforcement(topic, getTopicState(state, topic.id), recentSubjects)
  );

  const selected = [];
  const selectedTopicIds = new Set();
  const selectedSubjects = new Set();
  let remainingMinutes = state.goalMinutes ?? pack.defaultGoalMinutes;

  function addTask(topic, mode, why) {
    if (!topic || selectedTopicIds.has(topic.id)) {
      return false;
    }

    const duration = topic.durationMinutes ?? 30;
    if (selected.length >= 4) {
      return false;
    }

    if (selected.length > 0 && remainingMinutes <= 0) {
      return false;
    }

    selected.push({
      topicId: topic.id,
      title: topic.title,
      subjectId: topic.subjectId,
      subjectTitle: topic.subjectTitle,
      mode,
      why,
      durationMinutes: duration
    });
    selectedTopicIds.add(topic.id);
    selectedSubjects.add(topic.subjectId);
    remainingMinutes -= duration;
    return true;
  }

  for (const topic of rankedDue.slice(0, 2)) {
    addTask(topic, "review", "Review is due now. This is a spacing-first task.");
  }

  const firstNew = rankedNew.find((topic) => !selectedSubjects.has(topic.subjectId)) ?? rankedNew[0];
  if (firstNew) {
    addTask(firstNew, "new", "Prerequisites look ready, so this is at your frontier.");
  }

  const reinforceCandidate =
    rankedReinforcement.find((topic) => !selectedSubjects.has(topic.subjectId)) ?? rankedReinforcement[0];
  if (reinforceCandidate) {
    addTask(reinforceCandidate, "reinforce", "This topic has been seen before but is not yet stable.");
  }

  const secondNew = rankedNew.find((topic) => !selectedTopicIds.has(topic.id));
  if (secondNew) {
    addTask(secondNew, "new", "A second unlocked topic keeps the plan moving forward.");
  }

  if (selected.length === 0) {
    const fallback = rankedNew[0] ?? rankedReinforcement[0] ?? rankedDue[0];
    if (fallback) {
      addTask(fallback, "new", "This is the highest-value available task.");
    }
  }

  return {
    generatedAt: now.toISOString(),
    goalMinutes: state.goalMinutes ?? pack.defaultGoalMinutes,
    tasks: selected.map((task) => ({
      ...task,
      topic: pack.topicMap[task.topicId]
    }))
  };
}

function nextReviewHours(score, oldStabilityHours, mastery) {
  if (score <= 0) {
    return 6;
  }

  if (score === 1) {
    return 18;
  }

  if (score === 2) {
    return 30;
  }

  const baseline = Math.max(48, oldStabilityHours || 48);
  const multiplier = score === 4 ? 1.8 : 1.35;
  return clamp(Math.round(baseline * multiplier + mastery * 72), 48, 24 * 45);
}

function applyPrerequisiteLift(pack, state, topic, score) {
  if (score < 3) {
    return;
  }

  for (const prereqId of topic.prerequisites) {
    const prereqState = getTopicState(state, prereqId);
    prereqState.mastery = clamp(prereqState.mastery + 0.03 * (score - 2), 0, 1);
  }
}

export function applyOutcome(pack, state, topicId, score, now = new Date()) {
  if (!Number.isInteger(score) || score < 0 || score > 4) {
    throw new Error("Score must be an integer from 0 to 4.");
  }

  const topic = pack.topicMap[topicId];
  if (!topic) {
    throw new Error(`Unknown topic: ${topicId}`);
  }

  const topicState = getTopicState(state, topicId);
  const difficultyFactor = 1 / (1 + Math.max(0, topic.difficulty - 1) * 0.18);
  const oldMastery = topicState.mastery;
  const oldStabilityHours = topicState.stabilityHours;

  let masteryDelta = 0;
  if (score === 4) {
    masteryDelta = 0.32 * difficultyFactor + topicState.correctStreak * 0.03;
  } else if (score === 3) {
    masteryDelta = 0.22 * difficultyFactor + topicState.correctStreak * 0.02;
  } else if (score === 2) {
    masteryDelta = 0.08 * difficultyFactor;
  } else if (score === 1) {
    masteryDelta = -0.04;
  } else {
    masteryDelta = -0.08;
  }

  topicState.mastery = clamp(oldMastery + masteryDelta, 0.05, 1);
  topicState.exposures += 1;
  topicState.lastScore = score;
  topicState.lastStudiedAt = now.toISOString();
  topicState.correctStreak = score >= 3 ? topicState.correctStreak + 1 : 0;
  topicState.stabilityHours = nextReviewHours(score, oldStabilityHours, topicState.mastery);
  topicState.nextReviewAt = hoursFromNow(now, topicState.stabilityHours);

  applyPrerequisiteLift(pack, state, topic, score);

  state.history.push({
    at: now.toISOString(),
    topicId: topic.id,
    title: topic.title,
    subjectId: topic.subjectId,
    score
  });

  return state;
}

export function getDashboard(pack, state, now = new Date()) {
  let started = 0;
  let mastered = 0;
  let due = 0;

  for (const topic of pack.topics) {
    const topicState = getTopicState(state, topic.id);
    if (topicState.exposures > 0) {
      started += 1;
    }

    if (topicState.mastery >= getMasteryThreshold(topic)) {
      mastered += 1;
    }

    if (topicState.nextReviewAt && new Date(topicState.nextReviewAt) <= now) {
      due += 1;
    }
  }

  const nextTopics = pack.topics
    .filter((topic) => {
      const topicState = getTopicState(state, topic.id);
      return topicState.exposures === 0 && prerequisitesSatisfied(pack, state, topic);
    })
    .slice(0, 4);

  const recent = state.history.slice(-5).reverse();

  return {
    packTitle: pack.title,
    goalMinutes: state.goalMinutes ?? pack.defaultGoalMinutes,
    topicCount: pack.topics.length,
    started,
    mastered,
    due,
    nextTopics,
    recent
  };
}
