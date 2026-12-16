import { Plus } from 'lucide-react';
import { StateChip } from '@/components/common/state-chip';

type MismatchTagProps = {
  /** Counted − expected; null while nothing is counted. */
  mismatch: number | null;
  /** The words of that mismatch ("Faltan 2", "Sobran S/ 4.00", "Cuadra"). */
  label: string;
};

/**
 * How a count stands against what was expected (PLAN 5.5): it squares, something is missing or
 * something is over. System state colours with glyph and text, never the brand's. "Over" keeps
 * the amber of `paused` but not its two bars, which read as a pause: a plus says "more".
 */
export function MismatchTag({ mismatch, label }: MismatchTagProps) {
  if (mismatch === null) return null;
  if (mismatch === 0) return <StateChip state="free">{label}</StateChip>;
  if (mismatch < 0) return <StateChip state="danger">{label}</StateChip>;
  return (
    <StateChip state="paused" icon={Plus}>
      {label}
    </StateChip>
  );
}
