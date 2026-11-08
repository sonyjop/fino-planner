import { create } from 'zustand';
import type { RuleSummary } from '../models/RecurringRule';
import { RuleService, type CreateRuleInput, type ReviseRuleInput, type RevisionOutcome } from '../services/RuleService';

interface RuleState {
  rules: RuleSummary[];
  loading: boolean;
  load: () => Promise<void>;
  create: (input: CreateRuleInput) => Promise<void>;
  revise: (ruleGroupId: string, input: ReviseRuleInput) => Promise<RevisionOutcome>;
  pause: (ruleGroupId: string) => Promise<void>;
  resume: (ruleGroupId: string) => Promise<void>;
  stop: (ruleGroupId: string) => Promise<void>;
  remove: (ruleGroupId: string) => Promise<void>;
}

export const useRuleStore = create<RuleState>((set, get) => ({
  rules: [],
  loading: false,

  load: async () => {
    set({ loading: true });
    const rules = await RuleService.list();
    set({ rules, loading: false });
  },

  create: async (input) => {
    await RuleService.create(input);
    await get().load();
  },

  revise: async (ruleGroupId, input) => {
    const outcome = await RuleService.revise(ruleGroupId, input);
    if (outcome.kind === 'saved') await get().load();
    return outcome;
  },

  pause: async (ruleGroupId) => {
    await RuleService.pause(ruleGroupId);
    await get().load();
  },

  resume: async (ruleGroupId) => {
    await RuleService.resume(ruleGroupId);
    await get().load();
  },

  stop: async (ruleGroupId) => {
    await RuleService.stop(ruleGroupId);
    await get().load();
  },

  remove: async (ruleGroupId) => {
    await RuleService.delete(ruleGroupId);
    await get().load();
  },
}));
