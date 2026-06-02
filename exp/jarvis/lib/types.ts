export type ApiProvider = "openai" | "anthropic";
export type RiskLevel = "low" | "medium" | "high";
export type Priority = "low" | "medium" | "high";
export type EmotionalIntensity = "low" | "medium" | "high" | "critical";
export type EmotionType =
  | "excitement"
  | "fear"
  | "shame"
  | "anger"
  | "insecurity"
  | "attraction"
  | "money stress"
  | "momentum"
  | "fatigue"
  | "confidence";

export type Interpretation = {
  whatHappened: string;
  whatJamesWants: string;
  whatChanged: string;
  likelyRealMeaning: string;
  hiddenThemes: string[];
  tasks: string[];
  worries: string[];
  ideas: string[];
  decisions: string[];
  peopleMentioned: string[];
  projectsMentioned: string[];
  moneyPressure: "low" | "medium" | "medium-high" | "high" | "unknown";
  energyLevel: "low" | "medium" | "high" | "unknown";
  urgency: "low" | "medium" | "high" | "unknown";
  priority: Priority;
  emotionalIntensity: EmotionalIntensity;
  emotionTypes: EmotionType[];
  stressors: string[];
  opportunities: string[];
  suggestedNextActions: string[];
};

export type CheckIn = {
  id: string;
  text: string;
  createdAt: string;
  interpretation?: Interpretation;
};

export type Memory = {
  projects: string[];
  goals: string[];
  recurringProblems: string[];
  people: string[];
  bills: string[];
  habits: string[];
  preferences: string[];
  activeTasks: string[];
  dailySummaries: string[];
  projectMemories: Record<string, string[]>;
  peopleMemories: Record<string, string[]>;
  personalPatterns: string[];
  longTermRules: string[];
};

export type LeverageScore = {
  leverage: number;
  chaosCost: number;
  emotionalImportance: number;
  projectImportance: number;
  urgency: number;
  confidence: number;
  overall: number;
};

export type ActionItem = {
  id: string;
  title: string;
  tool: string;
  args: Record<string, unknown>;
  project: string;
  priority: Priority;
  riskLevel: RiskLevel;
  scores: LeverageScore;
  estimatedCostUsd: number;
  approvalRequired: boolean;
  policyReason: string;
  status: "queued" | "auto-approved" | "approved" | "rejected" | "denied" | "done";
  createdAt: string;
};

export type ProposedAction = {
  title?: string;
  tool: string;
  args?: Record<string, unknown>;
  project: string;
  risk: RiskLevel;
  priority?: Priority;
  scores?: Partial<LeverageScore>;
  estimatedCostUsd: number;
};

export type PolicyDecision = {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
};

export type JarvisPolicy = {
  autoApprovedTools: string[];
  approvalRequiredTools: string[];
  deniedTools: string[];
  dailyApiBudgetUsd: number;
  projectPriorities: Record<string, number>;
  behaviorRules: string[];
  riskRules: {
    unknownToolsRequireApproval: boolean;
    highRiskRequiresApproval: boolean;
    mediumRiskUnknownToolsRequireApproval: boolean;
    denyWhenDailyBudgetExceeded: boolean;
  };
};

export type RejectedAction = {
  id: string;
  action: ProposedAction;
  decision: PolicyDecision;
  createdAt: string;
};

export type MemoryConsolidation = {
  id: string;
  createdAt: string;
  sourceCheckInIds: string[];
  dailySummary: string;
  whatMatters: string[];
  whatChanged: string[];
  repeatingPatterns: string[];
  whatJamesSeemsToWant: string[];
  remember: string[];
  downgradeOrForget: string[];
  projectMemoryUpdates: Record<string, string[]>;
  peopleMemoryUpdates: Record<string, string[]>;
  personalPatternUpdates: string[];
  longTermRuleUpdates: string[];
};

export type ChatImport = {
  id: string;
  title: string;
  source: string;
  dateRange: string;
  rawText: string;
  createdAt: string;
  wordCount: number;
  chunkCount: number;
  chunkSummaries: string[];
  synthesis: LifeRead;
};

export type LifeRead = {
  currentRead: string;
  whatIsGoingOn: string[];
  whatJamesWants: string[];
  topProjects: string[];
  recurringProblems: string[];
  emotionalPatterns: string[];
  people: string[];
  longTermRules: string[];
  ignoreOrDowngrade: string[];
  highestLeverageMoves: string[];
};

export type DailyApiSpend = {
  date: string;
  usedUsd: number;
};

export type BrainState = {
  currentState: string;
  likelyNextProblem: string;
  bestNextMove: string;
  highestLeverageTask: string;
  whatJarvisThinksThisMeans: string;
  recentPatterns: string[];
  emotionalSignals: string[];
  leverageSummary: string;
  doNotDoRightNow: string;
  preparedActions: ActionItem[];
  questionsForJames: string[];
  warnings: string[];
  updatedAt: string;
};

export type JarvisData = {
  memory: Memory;
  checkIns: CheckIn[];
  imports: ChatImport[];
  consolidations: MemoryConsolidation[];
  brainState: BrainState;
  actionQueue: ActionItem[];
  rejectedActions: RejectedAction[];
  dailyApiSpend: DailyApiSpend;
  logs: string[];
  settings: {
    provider: ApiProvider;
  };
};
