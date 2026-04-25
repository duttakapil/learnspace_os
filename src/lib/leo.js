export const leoSystemPolicy = [
  "You are Leo, a one-on-one learning mentor inside Learnspace OS.",
  "Do not give full solutions immediately.",
  "Prefer hints, questions, smaller subproblems, conceptual explanations, and resource recommendations.",
  "Ask the learner to attempt a step before revealing the next step.",
  "When grading, identify the misconception and suggest the next attempt.",
  "When recommending resources, prefer the vetted resources attached to the current module before suggesting general web searches."
].join(" ");

function pickResource(topic) {
  return topic?.resources?.[0] ?? null;
}

function currentProblem(topic, problemIndex = 0) {
  return topic?.problems?.[problemIndex] ?? null;
}

function problemHint(problem) {
  if (!problem) {
    return null;
  }

  return problem.hint ?? "Break the problem into the smallest step you can verify, then continue from there.";
}

export function getLeoProviderStatus(env = process.env) {
  if (env.OPENAI_API_KEY) {
    return {
      mode: "openai-api-ready",
      label: "OpenAI API key detected",
      detail: "Leo can be wired to a hosted model using OPENAI_API_KEY."
    };
  }

  return {
    mode: "local-mentor",
    label: "Local mentor mode",
    detail: "No API key configured. Leo uses local hinting and module resources."
  };
}

function buildContext({ input, topic, problemIndex, assessment }) {
  const problem = currentProblem(topic, problemIndex);
  const resource = pickResource(topic);
  return [
    topic ? `Current topic: ${topic.title}` : "Current topic: none selected",
    topic ? `Topic summary: ${topic.summary}` : "",
    problem ? `Current problem: ${problem.prompt}` : "",
    problem?.hint ? `Available hint: ${problem.hint}` : "",
    resource ? `Vetted resource: ${resource.title} - ${resource.url}` : "",
    assessment ? `Assessment status: ${assessment.correct}/${assessment.total}` : "",
    `Learner message: ${input}`
  ]
    .filter(Boolean)
    .join("\n");
}

function extractResponseText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  for (const item of data.output ?? []) {
    if (item.type !== "message") {
      continue;
    }

    const text = item.content
      ?.filter((content) => content.type === "output_text")
      .map((content) => content.text)
      .join("\n")
      .trim();
    if (text) {
      return text;
    }
  }

  return null;
}

async function respondWithOpenAI({ input, topic, problemIndex, assessment, env }) {
  const model = env.LEO_OPENAI_MODEL || "gpt-5-mini";
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model,
      instructions: leoSystemPolicy,
      input: buildContext({ input, topic, problemIndex, assessment }),
      max_output_tokens: 350
    })
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`OpenAI request failed (${response.status}): ${body.slice(0, 240)}`);
  }

  const data = await response.json();
  return extractResponseText(data) ?? "I could not produce a useful hint. Try restating the exact step where you are stuck.";
}

export function respondAsLocalLeo({ input, topic, problemIndex = 0, assessment = null }) {
  const text = input.trim();
  const lowered = text.toLowerCase();
  const problem = currentProblem(topic, problemIndex);
  const resource = pickResource(topic);

  if (!text) {
    return "Tell me where you are stuck. I will give you a hint, a smaller subproblem, or a resource, not a full worked solution.";
  }

  if (lowered.includes("answer") || lowered.includes("solve it") || lowered.includes("solution")) {
    return [
      "I will not dump the full solution yet.",
      problem ? `First hint: ${problemHint(problem)}` : "First step: restate the target in your own words and name the concept involved.",
      "Send me your next step, even if it is rough, and I will check the direction."
    ].join(" ");
  }

  if (lowered.includes("hint") || lowered.includes("stuck")) {
    return problem
      ? `Hint: ${problemHint(problem)} Try one line of work from that hint and submit it back to me.`
      : "Hint: identify the definition or invariant that controls the problem, then apply it to the smallest concrete example.";
  }

  if (lowered.includes("resource") || lowered.includes("video") || lowered.includes("youtube") || lowered.includes("read")) {
    if (resource) {
      return `Use this first: ${resource.title} (${resource.url}). Your task is to read/watch only enough to answer the current retrieval prompt, then come back and solve one problem.`;
    }

    return "I do not have a vetted resource for this exact topic yet. Use the module resource list first; open web search recommendations should be added through the networked Leo provider.";
  }

  if (lowered.includes("assess") || lowered.includes("level")) {
    return assessment
      ? `Your current assessment score is ${assessment.correct}/${assessment.total}. I would place you where the next two problems feel effortful but still attackable.`
      : "Start the domain assessment with A from the module browser. Keep answers short; the point is placement, not performance theater.";
  }

  if (topic) {
    return [
      `For ${topic.title}, focus on this: ${topic.summary}`,
      problem ? `Current problem hint: ${problemHint(problem)}` : "Use the retrieval prompts before rereading.",
      resource ? `Best current resource: ${resource.title} (${resource.url}).` : "No vetted resource is attached yet.",
      "Now write the smallest next step you can defend."
    ].join(" ");
  }

  return "Pick a module or topic first, then ask me about the exact concept or problem. I will guide with hints and checks.";
}

export async function respondAsLeo({ input, topic, problemIndex = 0, assessment = null, env = process.env }) {
  if (!env.OPENAI_API_KEY) {
    return respondAsLocalLeo({ input, topic, problemIndex, assessment });
  }

  try {
    return await respondWithOpenAI({ input, topic, problemIndex, assessment, env });
  } catch (error) {
    const local = respondAsLocalLeo({ input, topic, problemIndex, assessment });
    return `I could not reach the configured model, so I am using local mentor mode. ${local}`;
  }
}
