import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, "..", "..");
const packsDir = path.join(projectRoot, "data", "packs");

function normalizePack(rawPack) {
  const topics = rawPack.subjects.flatMap((subject) =>
    subject.topics.map((topic) => ({
      ...topic,
      subjectId: subject.id,
      subjectTitle: subject.title
    }))
  );

  const topicMap = Object.fromEntries(topics.map((topic) => [topic.id, topic]));

  return {
    ...rawPack,
    topics,
    topicMap
  };
}

export function listPacks() {
  return readdirSync(packsDir)
    .filter((entry) => entry.endsWith(".json"))
    .map((entry) => {
      const raw = JSON.parse(readFileSync(path.join(packsDir, entry), "utf8"));
      return {
        id: raw.id,
        title: raw.title,
        description: raw.description,
        domainId: raw.domainId ?? "general",
        domainTitle: raw.domainTitle ?? "General",
        level: raw.level ?? "module",
        order: raw.order ?? 999,
        subjectCount: raw.subjects.length,
        topicCount: raw.subjects.reduce((total, subject) => total + subject.topics.length, 0),
        defaultGoalMinutes: raw.defaultGoalMinutes
      };
    })
    .sort((a, b) => a.domainTitle.localeCompare(b.domainTitle) || a.order - b.order || a.title.localeCompare(b.title));
}

export function loadPack(packId) {
  const packPath = path.join(packsDir, `${packId}.json`);
  const raw = JSON.parse(readFileSync(packPath, "utf8"));
  return normalizePack(raw);
}

export function validatePackShape(rawPack) {
  const requiredTopLevel = ["id", "title", "description", "domainId", "domainTitle", "subjects"];
  for (const key of requiredTopLevel) {
    if (!rawPack[key]) {
      throw new Error(`Module is missing required field: ${key}`);
    }
  }

  if (!Array.isArray(rawPack.subjects) || rawPack.subjects.length === 0) {
    throw new Error("Module must contain at least one subject.");
  }

  for (const subject of rawPack.subjects) {
    if (!subject.id || !subject.title || !Array.isArray(subject.topics)) {
      throw new Error("Each subject must have id, title, and topics.");
    }

    for (const topic of subject.topics) {
      const requiredTopicFields = ["id", "title", "summary", "durationMinutes", "difficulty", "prerequisites", "retrievalPrompts", "exercisePrompt", "resources"];
      for (const key of requiredTopicFields) {
        if (topic[key] === undefined) {
          throw new Error(`Topic ${topic.id ?? "(unknown)"} is missing required field: ${key}`);
        }
      }
    }
  }

  return rawPack;
}

export async function readPackSource(source) {
  if (/^https?:\/\//i.test(source)) {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`Could not download module (${response.status}): ${source}`);
    }
    return response.text();
  }

  return readFileSync(path.resolve(source), "utf8");
}

export async function installPack(source) {
  const rawText = await readPackSource(source);
  const rawPack = validatePackShape(JSON.parse(rawText));
  const destination = path.join(packsDir, `${rawPack.id}.json`);
  writeFileSync(destination, `${JSON.stringify(rawPack, null, 2)}\n`);
  return {
    id: rawPack.id,
    title: rawPack.title,
    destination
  };
}

export function getProjectRoot() {
  return projectRoot;
}
