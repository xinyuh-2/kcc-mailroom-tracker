import { useState } from 'react';

export function usePdfQuantity(total: number) {
  const [value, setValue] = useState('all');
  const requested = value === 'all' ? total : Number(value);
  const valid = Number.isInteger(requested) && requested >= 1 && requested <= total;
  const count = valid ? requested : 0;
  const control = (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label>PDF records{' '}
        <select className="rounded border bg-white p-2" value={value === 'all' ? 'all' : 'first'}
          disabled={!total} onChange={e => setValue(e.target.value === 'all' ? 'all' : '1')}>
          <option value="all">All ({total})</option>
          <option value="first">First</option>
        </select>
      </label>
      {value !== 'all' && <>
        <input className="w-20 rounded border p-2" type="number" min={1} max={total} step={1}
          aria-label="Number of records to export" aria-invalid={!valid} disabled={!total}
          value={value} onChange={e => setValue(e.target.value)}/>
        <span>of {total}</span>
        {!!total && !valid && <span role="alert" className="text-red-700">Enter a whole number from 1 to {total}.</span>}
      </>}
    </div>
  );
  return { count, control };
}
