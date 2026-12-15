import type { RecordRow } from '@/components/records/CustomRecords';

type Field = { field_key: string; field_label: string; field_type: string };

// Read the version the employee submitted, even if the manager renamed or removed a field.
export function submissionSections(row: RecordRow) {
  const values = row.field_values ?? {};
  const seen = new Set<string>();
  const sections: { title: string; fields: Field[] }[] = [];
  for (const section of row.configuration_snapshot?.sections ?? []) {
    const fields: Field[] = [];
    for (const field of section.fields ?? []) {
      const key = field.field_key;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!Object.hasOwn(values, key) || ['divider', 'instructions'].includes(field.field_type)) continue;
      fields.push(field);
    }
    if (fields.length) sections.push({ title: section.section_name || 'Form details', fields });
  }
  const extra = Object.keys(values).filter(key => !seen.has(key));
  if (extra.length) sections.push({
    title: 'Additional saved fields',
    fields: extra.map(key => ({ field_key: key, field_label: key, field_type: 'text' })),
  });
  return sections;
}
