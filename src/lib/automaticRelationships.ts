export const PACKAGE_MATCH_FIELD = 'internal_tracking_number';
type PackageIdentity = { id: string; internal_tracking_number?: string | null };
type Submission = { submission_id: string; form_id: string; field_values: Record<string, unknown> };
type Binding = { form_id: string; source_field_key: string; target_field_key: string };
export function resolvePackageRelationships(packages: PackageIdentity[], rows: Submission[], bindings: Binding[], legacy: Record<string,string> = {}) {
  const index = new Map<string, Set<string>>();
  const active = new Set(packages.map(p => p.id));
  for (const p of packages) {
    const key = p.internal_tracking_number?.trim();
    if (!key) continue;
    const ids = index.get(key) ?? new Set<string>(); ids.add(p.id); index.set(key, ids);
  }
  const rules = new Map(bindings.filter(b => b.target_field_key === PACKAGE_MATCH_FIELD).map(b => [b.form_id,b.source_field_key]));
  const links: Record<string,string> = Object.create(null);
  const status: Record<string,string> = Object.create(null);
  for (const row of rows) {
    const old = legacy[row.submission_id];
    if (old && active.has(old)) {
      links[row.submission_id] = old;
      status[row.submission_id] = 'Existing saved relationship';
      continue;
    }
    const field = rules.get(row.form_id);
    if (!field) {
      status[row.submission_id] = 'No automatic relationship configured';
      continue;
    }
    const value = row.field_values?.[field];
    const key = typeof value === 'string' ? value.trim() : '';
    const ids = key ? index.get(key) : undefined;
    if (ids?.size === 1) { links[row.submission_id] = [...ids][0]; status[row.submission_id] = 'Automatically connected'; }
    else status[row.submission_id] = !key ? 'Missing tracking number' : ids && ids.size > 1 ? 'Ambiguous tracking number' : 'No active matching package';
  }
  return {links,status};
}

// Forms can share an internal tracking number before the intake package exists.
export function indexConnectedForms<T extends {
  row: Submission;
  values: Record<string, unknown>;
}>(records: T[], links: Record<string, string>, status: Record<string, string>) {
  const groups = new Map<string, T[]>();
  const keys = new Map<string, string>();
  for (const record of records) {
    const id = record.row.submission_id;
    const value = record.values[PACKAGE_MATCH_FIELD];
    const tracking = typeof value === 'string' ? value.trim() : '';
    if (status[id] === 'Ambiguous tracking number') continue;
    const key = links[id] ? 'package:' + links[id] : tracking ? 'tracking:' + tracking : '';
    if (!key) continue;
    keys.set(id, key);
    const group = groups.get(key) ?? [];
    group.push(record);
    groups.set(key, group);
  }
  return (row: Submission) => {
    const group = groups.get(keys.get(row.submission_id) ?? '') ?? [];
    return group.filter(item => item.row.form_id !== row.form_id);
  };
}
