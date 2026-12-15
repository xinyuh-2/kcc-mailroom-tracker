export type IntakeRule = {
  filter_key: string | null;
  match_value: string | null;
  label_key: string | null;
};

// Mirrors the queue trigger. This preview has no network or storage side effects.
export function previewIntake(rule: IntakeRule, values: Record<string,unknown>) {
  const value = rule.filter_key ? values[rule.filter_key] : null;
  const matches = !rule.filter_key || (
    (typeof value === 'string' || typeof value === 'boolean') &&
    !!rule.match_value?.trim() &&
    String(value).trim().toLowerCase() === rule.match_value.trim().toLowerCase()
  );
  const label = rule.label_key ? values[rule.label_key] : null;
  return {
    matches,
    label: matches && typeof label === 'string' ? Array.from(label).slice(0,100).join('') : '',
  };
}
