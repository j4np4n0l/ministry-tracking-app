import { ageRanges } from "@/lib/age-range";

export default function AgeRangeSelect({ value, onChange, className, id }: {
  value: string;
  onChange: (value: string) => void;
  className: string;
  id: string;
}) {
  return (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={className}>
      <option value="">Not Recorded</option>
      {value && !ageRanges.some((range) => range === value) && <option value={value}>{value} (Original Range)</option>}
      {ageRanges.map((range) => <option key={range} value={range}>{range}</option>)}
    </select>
  );
}
