import { ContentSpec, FieldSpec } from '../types';

const num = (key: string, label: string, min: number, max: number): FieldSpec => ({ key, label, kind: 'number', required: true, min, max });

/** config/rules: read by the renew and reminder code on the server. Bounds mirror backend RULE_BOUNDS. */
export const loanRulesSpec: ContentSpec = {
  type: 'loanRules', label: 'Loan rules', collection: 'config', titleKey: 'loanDays', naturalKey: 'rules',
  fields: [
    num('loanDays', 'Loan period (days)', 1, 60),
    num('renewalDays', 'Days added by a renewal', 1, 30),
    num('maxRenewals', 'Renewals allowed per loan', 0, 3),
    num('reminderLeadDays', 'Remind this many days before the due date', 0, 7),
    num('overdueRepeatDays', 'Repeat overdue notice every (days)', 1, 30),
    num('overdueMaxNotices', 'Most overdue notices per loan', 0, 10)
  ]
};

export const DEFAULT_LOAN_RULES: Record<string, number> = {
  loanDays: 14, renewalDays: 14, maxRenewals: 1, reminderLeadDays: 1, overdueRepeatDays: 3, overdueMaxNotices: 5
};
