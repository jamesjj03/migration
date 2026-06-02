import { promises as fs } from "fs";
import path from "path";
import type { JarvisPolicy, PolicyDecision, ProposedAction } from "@/lib/types";

export async function loadJarvisPolicy(): Promise<JarvisPolicy> {
  const raw = await fs.readFile(path.join(process.cwd(), "config", "jarvis-policy.json"), "utf8");
  return JSON.parse(raw) as JarvisPolicy;
}

export async function checkAction(action: ProposedAction, context: { dailyApiSpendUsd?: number } = {}): Promise<PolicyDecision> {
  const policy = await loadJarvisPolicy();
  const tool = action.tool?.trim();
  const cost = Number.isFinite(action.estimatedCostUsd) ? action.estimatedCostUsd : 0;
  if (!tool) return { allowed: false, requiresApproval: false, reason: "Action is missing a tool name" };
  if (policy.deniedTools.includes(tool)) return { allowed: false, requiresApproval: false, reason: `${tool} is denied by policy` };
  if (policy.riskRules.denyWhenDailyBudgetExceeded && (context.dailyApiSpendUsd ?? 0) + cost > policy.dailyApiBudgetUsd) {
    return { allowed: false, requiresApproval: false, reason: `${tool} would exceed the daily API budget` };
  }
  if (policy.approvalRequiredTools.includes(tool)) return { allowed: false, requiresApproval: true, reason: `${tool} requires explicit approval` };
  if (action.risk === "high" && policy.riskRules.highRiskRequiresApproval) return { allowed: false, requiresApproval: true, reason: `${tool} is high risk and requires approval` };
  if (!policy.autoApprovedTools.includes(tool) && policy.riskRules.unknownToolsRequireApproval) {
    return { allowed: false, requiresApproval: true, reason: `${tool} is not in the auto-approved tool list` };
  }
  return { allowed: true, requiresApproval: false, reason: `${tool} is auto-approved and ${action.risk} risk` };
}
