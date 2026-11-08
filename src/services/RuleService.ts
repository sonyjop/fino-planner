import {
  latestVersion,
  planContext,
  planCreate,
  planDelete,
  planPause,
  planResume,
  planRevision,
  planStop,
  ruleStatus,
  RuleValidationError,
  type CreateRuleInput,
  type PlanContext,
  type ReviseRuleInput,
} from '../domain/rules';
import type { RuleChangeSet, RuleGroup, RuleSnapshot, RuleSummary, RuleVersion } from '../models/RecurringRule';
import { ruleRepository, transactionRepository } from '../repositories';
import { todayDateString } from '../utils/date';
import { domainEvents } from './domainEvents';
import { MetadataService } from './MetadataService';

export type { CreateRuleInput, ReviseRuleInput };

export type RevisionOutcome =
  | { kind: 'unchanged' }
  | { kind: 'refused'; reason: string; earliestStart?: string }
  | { kind: 'saved'; version: RuleVersion };

/** Plans are checked against what Master Data holds, archived entries included (V8). */
async function context(): Promise<PlanContext> {
  const known = new Set((await MetadataService.list()).flatMap((group) => group.items.map((item) => item.id)));
  return planContext((id) => known.has(id));
}

// Master Data is stamped first: if the commit is then refused, an entry is merely marked used
// (archived rather than deleted later) — never a saved rule pointing at a deletable entry.
async function commit(change: RuleChangeSet, usedIds: (string | undefined)[] = []): Promise<void> {
  await MetadataService.markUsed(usedIds);
  await ruleRepository.commit(change);
  await domainEvents.emit({ type: 'rulesChanged' });
}

/**
 * Loads rules, asks src/domain/rules.ts what a save means, and commits the result. Holds no
 * rule logic of its own (architecture.md §2.4).
 */
export const RuleService = {
  /** One summary per rule: the group, its latest version and its status. Read-only. */
  async list(): Promise<RuleSummary[]> {
    const [groups, versions] = await Promise.all([ruleRepository.getGroups(), ruleRepository.getAllVersions()]);
    const today = todayDateString();
    return groups
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((group) => ({
        group,
        latest: latestVersion(versions.filter((v) => v.ruleGroupId === group.id)),
        status: ruleStatus(group, today),
      }));
  },

  /** One rule with its versions and recorded months — what the rule sheet and every save work from. */
  async get(ruleGroupId: string): Promise<RuleSnapshot> {
    const [group, versions, recorded] = await Promise.all([
      ruleRepository.getGroup(ruleGroupId),
      ruleRepository.getVersions(ruleGroupId),
      transactionRepository.getByRuleGroupId(ruleGroupId),
    ]);
    if (!group) throw new Error(`No rule found for group ${ruleGroupId}`);
    const recordedMonths = [...new Set(recorded.flatMap((tx) => (tx.occurrenceMonthKey ? [tx.occurrenceMonthKey] : [])))].sort();
    return { group, versions, recordedMonths };
  },

  async getGroup(ruleGroupId: string): Promise<RuleGroup | undefined> {
    return ruleRepository.getGroup(ruleGroupId);
  },

  /** One exact version by id — what a recorded month was recorded under. */
  async getVersion(ruleId: string): Promise<RuleVersion | undefined> {
    return ruleRepository.getVersion(ruleId);
  },

  /** Throws RuleValidationError for invalid input. */
  async create(input: CreateRuleInput): Promise<RuleGroup> {
    const change = planCreate(input, await context());
    await commit(change, [input.subCategoryId, input.instrumentId]);
    return change.group!;
  },

  async revise(ruleGroupId: string, input: ReviseRuleInput): Promise<RevisionOutcome> {
    const plan = planRevision(await this.get(ruleGroupId), input, await context());
    if (plan.kind !== 'saved') return plan;
    await commit(plan.change, [plan.version.instrumentId]);
    return { kind: 'saved', version: plan.version };
  },

  async pause(ruleGroupId: string): Promise<void> {
    await commit(planPause(await this.get(ruleGroupId)));
  },

  async resume(ruleGroupId: string): Promise<void> {
    await commit(planResume(await this.get(ruleGroupId)));
  },

  async stop(ruleGroupId: string): Promise<void> {
    await commit(planStop(await this.get(ruleGroupId)));
  },

  /** Only while nothing is recorded (G4); throws RuleValidationError otherwise. */
  async delete(ruleGroupId: string): Promise<void> {
    await commit(planDelete(await this.get(ruleGroupId)));
  },
};

export { RuleValidationError };
