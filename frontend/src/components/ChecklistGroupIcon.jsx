import React from 'react';
import {
  Activity, Camera, Cog, Flame, FlaskConical, Gauge, HardDrive, HardHat, ListChecks, Package, Plug, ShieldCheck, Warehouse, Wrench, Zap,
} from 'lucide-react';

// Icon of a checklist group. The four original groups keep distinct theme colours;
// other icons use the app's accent colour.
const ICONS = {
  'list-checks': [ListChecks, 'text-primary'],
  warehouse: [Warehouse, 'text-muted-foreground'],
  'hard-hat': [HardHat, 'text-warning'],
  cog: [Cog, 'text-info'],
  activity: [Activity, 'text-destructive'],
  flame: [Flame, 'text-primary'],
  gauge: [Gauge, 'text-primary'],
  shield: [ShieldCheck, 'text-primary'],
  // Equipment & Setup groups
  plug: [Plug, 'text-primary'],
  camera: [Camera, 'text-primary'],
  flask: [FlaskConical, 'text-primary'],
  zap: [Zap, 'text-primary'],
  wrench: [Wrench, 'text-primary'],
  'hard-drive': [HardDrive, 'text-primary'],
  package: [Package, 'text-primary'],
};

const ChecklistGroupIcon = ({ name, size = 24 }) => {
  const [Icon, colour] = ICONS[name] || ICONS['list-checks'];
  return <Icon size={size} className={`shrink-0 ${colour}`} />;
};

export default ChecklistGroupIcon;
