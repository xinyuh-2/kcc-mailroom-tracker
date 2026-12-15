import { submissionSections } from '@/lib/submissionSections';
import { attachmentPaths, formatValue, mediaTypes } from '@/lib/recordFields';
import { SavedAttachment } from './DynamicRecordViewer';
import type { RecordRow } from './CustomRecords';

export function SubmissionDetails({ row }: { row: RecordRow }) {
  return <>
    <h3 className="font-bold">{row.configuration_snapshot?.form_name || row.form_key} · v{row.configuration_version}</h3>
    {submissionSections(row).map((section, index) => (
      <section key={index} className="space-y-2 border-t pt-3">
        <h4 className="font-bold text-blue-900">{section.title}</h4>
        {section.fields.map(field => {
          const value = row.field_values[field.field_key];
          return <div key={field.field_key}>
            <p className="font-semibold">{field.field_label}</p>
            {mediaTypes.has(field.field_type)
              ? attachmentPaths(value).map((path, i) => <SavedAttachment key={i} path={path} type={field.field_type} label={field.field_label}/>)
              : <p className="whitespace-pre-wrap break-words">{formatValue(value)}</p>}
          </div>;
        })}
      </section>
    ))}
  </>;
}
