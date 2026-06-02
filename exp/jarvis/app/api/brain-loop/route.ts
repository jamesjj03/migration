import { NextResponse } from "next/server";
import { runJarvisAi } from "@/lib/ai";
import { makeAction, normalizeScores, readJarvisData, safeJsonFromText, writeJarvisData } from "@/lib/jarvis-store";
import { checkAction, loadJarvisPolicy } from "@/lib/policy/checkAction";
import type { ActionItem, Priority, ProposedAction, RejectedAction, RiskLevel } from "@/lib/types";

export async function POST() {
  const data = await readJarvisData();
  const policy = await loadJarvisPolicy();
  const schema = {
    currentState: "snapshot",
    likelyNextProblem: "problem",
    bestNextMove: "move",
    highestLeverageTask: "task",
    whatJarvisThinksThisMeans: "meaning",
    recentPatterns: ["pattern"],
    emotionalSignals: ["signal"],
    leverageSummary: "why highest leverage lowest chaos",
    doNotDoRightNow: "avoid",
    preparedActions: [
      {
        title: "action title",
        tool: "generateCodexPrompt",
        args: {},
        project: "Jarvis",
        priority: "medium",
        risk: "low",
        scores: { leverage: 5, chaosCost: 2, emotionalImportance: 4, projectImportance: 5, urgency: 4, confidence: 7, overall: 6 },
        estimatedCostUsd: 0
      }
    ],
    questionsForJames: ["question"],
    warnings: ["warning"]
  };
  const aiText = await runJarvisAi({
    provider: data.settings.provider,
    system: "You are Jarvis Brain Loop. Recommend only. Never execute. Return strict JSON only.",
    prompt: JSON.stringify({
      schema,
      rule: "Optimize for highest leverage with lowest chaos. Every proposed action must pass policy.",
      policy,
      memory: data.memory,
      recentCheckIns: data.checkIns.slice(0, 10),
      recentImports: data.imports.slice(0, 3).map((i) => i.synthesis),
      existingActions: data.actionQueue
    })
  });
  const parsed = safeJsonFromText(aiText ?? "", schema);
  const preparedActions: ActionItem[] = [];
  const rejectedActions: RejectedAction[] = [];
  const rawActions = Array.isArray(parsed.preparedActions) ? (parsed.preparedActions as Array<Record<string, unknown>>) : [];
  const proposed: ProposedAction[] = rawActions.slice(0, 8).map((a) => {
    const riskValue = a.risk ?? a.riskLevel;
    const risk: RiskLevel = riskValue === "high" || riskValue === "medium" ? riskValue : "low";
    const priority: Priority = a.priority === "high" || a.priority === "low" ? a.priority : "medium";
    return {
      title: String(a.title ?? "Untitled action"),
      tool: String(a.tool ?? "unknownTool"),
      args: typeof a.args === "object" && a.args !== null ? (a.args as Record<string, unknown>) : {},
      project: String(a.project ?? "General"),
      risk,
      priority,
      scores: typeof a.scores === "object" && a.scores !== null ? normalizeScores(a.scores) : normalizeScores(undefined),
      estimatedCostUsd: Number.isFinite(Number(a.estimatedCostUsd)) ? Number(a.estimatedCostUsd) : 0
    };
  });

  for (const action of proposed) {
    const decision = await checkAction(action, { dailyApiSpendUsd: data.dailyApiSpend.usedUsd });
    if (decision.allowed || decision.requiresApproval) {
      preparedActions.push(
        makeAction({
          title: action.title ?? action.tool,
          tool: action.tool,
          args: action.args ?? {},
          project: action.project,
          priority: action.priority ?? "medium",
          riskLevel: action.risk,
          scores: normalizeScores(action.scores),
          estimatedCostUsd: action.estimatedCostUsd,
          approvalRequired: decision.requiresApproval,
          policyReason: decision.reason,
          status: decision.allowed ? "auto-approved" : "queued"
        })
      );
    } else {
      rejectedActions.push({ id: crypto.randomUUID(), action, decision, createdAt: new Date().toISOString() });
    }
  }

  data.brainState = {
    currentState: String(parsed.currentState ?? data.brainState.currentState),
    likelyNextProblem: String(parsed.likelyNextProblem ?? data.brainState.likelyNextProblem),
    bestNextMove: String(parsed.bestNextMove ?? data.brainState.bestNextMove),
    highestLeverageTask: String(parsed.highestLeverageTask ?? data.brainState.highestLeverageTask),
    whatJarvisThinksThisMeans: String(parsed.whatJarvisThinksThisMeans ?? data.brainState.whatJarvisThinksThisMeans),
    recentPatterns: Array.isArray(parsed.recentPatterns) ? parsed.recentPatterns.map(String).slice(0, 8) : data.brainState.recentPatterns,
    emotionalSignals: Array.isArray(parsed.emotionalSignals) ? parsed.emotionalSignals.map(String).slice(0, 8) : data.brainState.emotionalSignals,
    leverageSummary: String(parsed.leverageSummary ?? data.brainState.leverageSummary),
    doNotDoRightNow: String(parsed.doNotDoRightNow ?? data.brainState.doNotDoRightNow),
    preparedActions,
    questionsForJames: Array.isArray(parsed.questionsForJames) ? parsed.questionsForJames.map(String).slice(0, 6) : [],
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String).slice(0, 6) : [],
    updatedAt: new Date().toISOString()
  };
  data.actionQueue = [...preparedActions, ...data.actionQueue].slice(0, 60);
  data.rejectedActions = [...rejectedActions, ...data.rejectedActions].slice(0, 60);
  data.logs.unshift("Brain loop completed through policy.");
  await writeJarvisData(data);
  return NextResponse.json({ ok: true });
}
