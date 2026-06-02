import { promises as fs } from "fs";
import path from "path";
import { normalizeProvider } from "./ai";
import type {
  ActionItem,
  BrainState,
  ChatImport,
  CheckIn,
  EmotionType,
  Interpretation,
  JarvisData,
  LeverageScore,
  LifeRead,
  Memory,
  MemoryConsolidation
} from "./types";

const dataDir = path.join(process.cwd(), "data");
const dataFile = path.join(dataDir, "jarvis-data.json");

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export const emptyInterpretation: Interpretation = {
  whatHappened: "",
  whatJamesWants: "",
  whatChanged: "",
  likelyRealMeaning: "",
  hiddenThemes: [],
  tasks: [],
  worries: [],
  ideas: [],
  decisions: [],
  peopleMentioned: [],
  projectsMentioned: [],
  moneyPressure: "unknown",
  energyLevel: "unknown",
  urgency: "unknown",
  priority: "medium",
  emotionalIntensity: "low",
  emotionTypes: [],
  stressors: [],
  opportunities: [],
  suggestedNextActions: []
};

export const emptyMemory: Memory = {
  projects: ["JJ University", "Jarvis"],
  goals: ["Build a private AI operating model", "Protect focus and momentum"],
  recurringProblems: ["Overbuilding before the core loop is useful"],
  people: ["James Johnson"],
  bills: [],
  habits: [],
  preferences: ["Local-first", "Ask before risky actions", "Dark clean futuristic interfaces"],
  activeTasks: ["Build Jarvis thought metabolism"],
  dailySummaries: [],
  projectMemories: {},
  peopleMemories: {},
  personalPatterns: ["James thinks best through natural thought dumps, not rigid task forms."],
  longTermRules: ["Optimize for highest leverage with lowest chaos."]
};

export const emptyLifeRead: LifeRead = {
  currentRead: "No bulk import has been analyzed yet.",
  whatIsGoingOn: [],
  whatJamesWants: [],
  topProjects: [],
  recurringProblems: [],
  emotionalPatterns: [],
  people: [],
  longTermRules: [],
  ignoreOrDowngrade: [],
  highestLeverageMoves: []
};

export function normalizeScores(scores: Partial<LeverageScore> | undefined): LeverageScore {
  const clean = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.min(10, n)) : fallback;
  };
  const leverage = clean(scores?.leverage, 5);
  const chaosCost = clean(scores?.chaosCost, 3);
  const emotionalImportance = clean(scores?.emotionalImportance, 3);
  const projectImportance = clean(scores?.projectImportance, 5);
  const urgency = clean(scores?.urgency, 4);
  const confidence = clean(scores?.confidence, 6);
  const overall = clean(scores?.overall, Math.max(0, leverage + emotionalImportance + projectImportance + urgency + confidence - chaosCost) / 5);
  return { leverage, chaosCost, emotionalImportance, projectImportance, urgency, confidence, overall };
}

export function makeAction(input: Omit<ActionItem, "id" | "createdAt" | "status"> & Partial<Pick<ActionItem, "status">>): ActionItem {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    status: input.status ?? "queued",
    title: input.title,
    tool: input.tool,
    args: input.args,
    project: input.project,
    priority: input.priority,
    riskLevel: input.riskLevel,
    scores: normalizeScores(input.scores),
    estimatedCostUsd: input.estimatedCostUsd,
    approvalRequired: input.approvalRequired,
    policyReason: input.policyReason
  };
}

function initialBrainState(): BrainState {
  return {
    currentState: "Jarvis is online. Feed it thoughts or import a chat log.",
    likelyNextProblem: "Not enough recent signal has been metabolized yet.",
    bestNextMove: "Paste a raw thought dump or import a recent ChatGPT log.",
    highestLeverageTask: "Build memory before adding hands.",
    whatJarvisThinksThisMeans: "The system needs data before it can develop a useful read.",
    recentPatterns: [],
    emotionalSignals: [],
    leverageSummary: "Highest leverage / lowest chaos is not scored yet.",
    doNotDoRightNow: "Do not give Jarvis direct PC control yet.",
    preparedActions: [],
    questionsForJames: ["What changed today that Jarvis should know?"],
    warnings: ["All tool execution must pass through policy."],
    updatedAt: new Date().toISOString()
  };
}

function initialData(): JarvisData {
  return {
    memory: emptyMemory,
    checkIns: [],
    imports: [],
    consolidations: [],
    brainState: initialBrainState(),
    actionQueue: [],
    rejectedActions: [],
    dailyApiSpend: { date: todayKey(), usedUsd: 0 },
    logs: ["Jarvis initialized."],
    settings: { provider: normalizeProvider(process.env.JARVIS_AI_PROVIDER) }
  };
}

function normalizeMemory(memory: Partial<Memory> | undefined): Memory {
  return {
    ...emptyMemory,
    ...memory,
    projects: memory?.projects ?? emptyMemory.projects,
    goals: memory?.goals ?? emptyMemory.goals,
    recurringProblems: memory?.recurringProblems ?? emptyMemory.recurringProblems,
    people: memory?.people ?? emptyMemory.people,
    bills: memory?.bills ?? [],
    habits: memory?.habits ?? [],
    preferences: memory?.preferences ?? emptyMemory.preferences,
    activeTasks: memory?.activeTasks ?? emptyMemory.activeTasks,
    dailySummaries: memory?.dailySummaries ?? [],
    projectMemories: memory?.projectMemories ?? {},
    peopleMemories: memory?.peopleMemories ?? {},
    personalPatterns: memory?.personalPatterns ?? emptyMemory.personalPatterns,
    longTermRules: memory?.longTermRules ?? emptyMemory.longTermRules
  };
}

export function normalizeInterpretation(input: Partial<Interpretation>): Interpretation {
  const valid: EmotionType[] = ["excitement", "fear", "shame", "anger", "insecurity", "attraction", "money stress", "momentum", "fatigue", "confidence"];
  return {
    ...emptyInterpretation,
    ...input,
    priority: input.priority === "high" || input.priority === "low" ? input.priority : "medium",
    emotionalIntensity: input.emotionalIntensity === "critical" || input.emotionalIntensity === "high" || input.emotionalIntensity === "medium" ? input.emotionalIntensity : "low",
    emotionTypes: Array.isArray(input.emotionTypes) ? input.emotionTypes.filter((e): e is EmotionType => valid.includes(e as EmotionType)) : [],
    hiddenThemes: input.hiddenThemes ?? [],
    tasks: input.tasks ?? [],
    worries: input.worries ?? [],
    ideas: input.ideas ?? [],
    decisions: input.decisions ?? [],
    peopleMentioned: input.peopleMentioned ?? [],
    projectsMentioned: input.projectsMentioned ?? [],
    stressors: input.stressors ?? [],
    opportunities: input.opportunities ?? [],
    suggestedNextActions: input.suggestedNextActions ?? []
  };
}

function normalizeAction(action: Partial<ActionItem>): ActionItem {
  return {
    id: action.id ?? crypto.randomUUID(),
    createdAt: action.createdAt ?? new Date().toISOString(),
    status: action.status ?? "queued",
    title: action.title ?? "Untitled action",
    tool: action.tool ?? "unknownTool",
    args: action.args ?? {},
    project: action.project ?? "General",
    priority: action.priority ?? "medium",
    riskLevel: action.riskLevel ?? "low",
    scores: normalizeScores(action.scores),
    estimatedCostUsd: action.estimatedCostUsd ?? 0,
    approvalRequired: action.approvalRequired ?? true,
    policyReason: action.policyReason ?? "Imported from older data; approval required until rechecked."
  };
}

function normalizeCheckIn(checkIn: Partial<CheckIn>): CheckIn {
  return {
    id: checkIn.id ?? crypto.randomUUID(),
    text: checkIn.text ?? "",
    createdAt: checkIn.createdAt ?? new Date().toISOString(),
    interpretation: checkIn.interpretation ? normalizeInterpretation(checkIn.interpretation) : undefined
  };
}

export async function readJarvisData(): Promise<JarvisData> {
  try {
    const raw = await fs.readFile(dataFile, "utf8");
    const parsed = JSON.parse(raw) as Partial<JarvisData>;
    const base = initialData();
    return {
      ...base,
      ...parsed,
      memory: normalizeMemory(parsed.memory),
      checkIns: Array.isArray(parsed.checkIns) ? parsed.checkIns.map(normalizeCheckIn) : [],
      imports: Array.isArray(parsed.imports) ? parsed.imports : [],
      consolidations: Array.isArray(parsed.consolidations) ? parsed.consolidations : [],
      brainState: { ...base.brainState, ...parsed.brainState, preparedActions: parsed.brainState?.preparedActions?.map(normalizeAction) ?? [] },
      actionQueue: Array.isArray(parsed.actionQueue) ? parsed.actionQueue.map(normalizeAction) : [],
      rejectedActions: Array.isArray(parsed.rejectedActions) ? parsed.rejectedActions : [],
      dailyApiSpend: parsed.dailyApiSpend?.date === todayKey() ? parsed.dailyApiSpend : { date: todayKey(), usedUsd: 0 },
      settings: { provider: normalizeProvider(parsed.settings?.provider ?? process.env.JARVIS_AI_PROVIDER) }
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const fresh = initialData();
    await writeJarvisData(fresh);
    return fresh;
  }
}

export async function writeJarvisData(data: JarvisData): Promise<void> {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(dataFile, JSON.stringify(data, null, 2), "utf8");
}

export function safeJsonFromText<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text.replace(/^```json/i, "").replace(/^```/, "").replace(/```$/g, "").trim()) as T;
  } catch {
    return fallback;
  }
}

const merge = (existing: string[], incoming: string[], limit = 120) =>
  Array.from(new Set([...existing, ...incoming.map((item) => item.trim()).filter(Boolean)])).slice(0, limit);

export function mergeMemory(memory: Memory, checkIn: CheckIn): Memory {
  const i = checkIn.interpretation;
  if (!i) return memory;
  return {
    ...memory,
    projects: merge(memory.projects, i.projectsMentioned),
    people: merge(memory.people, i.peopleMentioned),
    recurringProblems: merge(memory.recurringProblems, [...i.worries, ...i.stressors]),
    activeTasks: merge(memory.activeTasks, i.tasks)
  };
}

export function applyLifeRead(memory: Memory, lifeRead: LifeRead): Memory {
  return {
    ...memory,
    projects: merge(memory.projects, lifeRead.topProjects),
    people: merge(memory.people, lifeRead.people),
    recurringProblems: merge(memory.recurringProblems, lifeRead.recurringProblems),
    goals: merge(memory.goals, lifeRead.whatJamesWants),
    activeTasks: merge(memory.activeTasks, lifeRead.highestLeverageMoves),
    personalPatterns: merge(memory.personalPatterns, lifeRead.emotionalPatterns),
    longTermRules: merge(memory.longTermRules, lifeRead.longTermRules),
    dailySummaries: merge(memory.dailySummaries, [lifeRead.currentRead], 30)
  };
}

export function applyConsolidation(memory: Memory, c: MemoryConsolidation): Memory {
  const mergeRecord = (existing: Record<string, string[]>, incoming: Record<string, string[]>) => {
    const next = { ...existing };
    for (const [key, values] of Object.entries(incoming)) next[key] = merge(next[key] ?? [], values);
    return next;
  };
  return {
    ...memory,
    dailySummaries: merge(memory.dailySummaries, [c.dailySummary], 30),
    projectMemories: mergeRecord(memory.projectMemories, c.projectMemoryUpdates),
    peopleMemories: mergeRecord(memory.peopleMemories, c.peopleMemoryUpdates),
    personalPatterns: merge(memory.personalPatterns, c.personalPatternUpdates),
    longTermRules: merge(memory.longTermRules, c.longTermRuleUpdates),
    recurringProblems: merge(memory.recurringProblems, c.repeatingPatterns),
    preferences: merge(memory.preferences, c.remember)
  };
}

export function localLifeRead(text: string): LifeRead {
  const lower = text.toLowerCase();
  const projects = ["Jarvis", "JJ University", "Nexus"].filter((p) => lower.includes(p.toLowerCase()) || lower.includes(p === "JJ University" ? "jju" : p.toLowerCase()));
  const emotionalPatterns = [];
  if (/(insecure|chubby|body|shame)/.test(lower)) emotionalPatterns.push("Self-image and insecurity carry emotional weight and should be handled without panic.");
  if (/(money|bill|cash|broke|payment)/.test(lower)) emotionalPatterns.push("Money pressure is a recurring stress signal.");
  if (/(build|ship|momentum|coding|codex)/.test(lower)) emotionalPatterns.push("Building momentum is a major stabilizer.");
  if (/(overbuild|new app|another project)/.test(lower)) emotionalPatterns.push("Risk of overbuilding appears when energy is high.");
  return {
    currentRead: "Imported logs suggest Jarvis should turn raw thought dumps into durable memory and choose high-leverage, low-chaos moves.",
    whatIsGoingOn: ["James is feeding Jarvis enough context to build a practical operating model."],
    whatJamesWants: ["A private assistant that understands patterns, projects, emotions, and next moves."],
    topProjects: projects.length ? projects : ["Jarvis"],
    recurringProblems: lower.includes("overbuild") ? ["Risk of overbuilding before the core loop is useful."] : [],
    emotionalPatterns,
    people: ["James Johnson"],
    longTermRules: ["Optimize for highest leverage with lowest chaos.", "High emotion is signal, not an automatic command."],
    ignoreOrDowngrade: ["One-off tangents that do not repeat across the import."],
    highestLeverageMoves: ["Bulk import recent ChatGPT logs.", "Consolidate memory after import.", "Run Brain Loop after consolidation."]
  };
}
