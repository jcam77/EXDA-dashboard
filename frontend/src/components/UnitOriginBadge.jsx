import React from 'react';
import { AlertTriangle } from 'lucide-react';

// Small badge next to a channel unit that was not stated in the file (F19):
// "unit assumed" / "no unit in file" in the warning colour, "unit set by you"
// muted. Nothing for a unit read from the file. The reason is in the tooltip.
const UnitOriginBadge = ({ origin, className = '' }) => {
  if (!origin || origin.kind === 'file' || !origin.label) return null;
  const warn = origin.kind === 'assumed' || origin.kind === 'unknown';
  return (
    <span
      title={origin.title}
      aria-label={`${origin.label}: ${origin.title}`}
      data-unit-origin={origin.kind}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-px text-[11px] font-semibold ${
        warn ? 'border-warning/40 bg-warning/10 text-warning' : 'border-border bg-muted/40 text-muted-foreground'
      } ${className}`}
    >
      {warn && <AlertTriangle size={11} />}
      {origin.label}
    </span>
  );
};

export default UnitOriginBadge;
