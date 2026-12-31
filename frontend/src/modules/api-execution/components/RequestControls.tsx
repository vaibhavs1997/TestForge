import React from 'react';
import { CheckCircle2, Code2, Settings2 } from 'lucide-react';
import { ActionMenu } from '../../../components/ui/ActionMenu';

const primary = ['params', 'headers', 'authorization', 'body'] as const;
const advanced = [
  { key: 'scripts', label: 'Scripts', icon: Code2 },
  { key: 'tests', label: 'Tests', icon: CheckCircle2 },
  { key: 'settings', label: 'Settings', icon: Settings2 },
] as const;
export type RequestTab = typeof primary[number] | typeof advanced[number]['key'];

interface Props {
  selected?: RequestTab;
  select: (tab: RequestTab) => void;
  useTestData: boolean;
  setUseTestData: (on: boolean) => void;
}

export function RequestControls({ selected, select, useTestData, setUseTestData }: Props) {
  const current = advanced.find(item => item.key === selected);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b pb-2" role="group" aria-label="Request editor">
      {primary.map(tab => (
        <button type="button" key={tab} aria-pressed={selected === tab} onClick={() => select(tab)}
          className="rounded-md px-2 py-2 text-support font-medium capitalize text-text-secondary hover:bg-surface-secondary aria-pressed:bg-selected aria-pressed:text-primary">
          {tab}
        </button>
      ))}
      <ActionMenu align="auto" label="More request options" actions={advanced.map(({ key, icon, label }) => ({
        icon, label, onSelect: () => select(key),
      }))}>
        <span className={current ? 'text-primary' : 'text-text-secondary'}>{current?.label ?? 'More'}</span>
        <Settings2 size={15} />
      </ActionMenu>
      <label className="flex items-center gap-2 py-2 text-text-secondary sm:ml-auto"
        title={useTestData ? 'Configured Test Data rules will replace matching request values for this execution.' : 'Use the values currently in the editor.'}>
        <input type="checkbox" checked={useTestData} onChange={event => setUseTestData(event.target.checked)}
          aria-label="Use Test Data for this request" className="h-4 w-4 accent-primary" />
        <span className="text-support">Use Test Data</span>
      </label>
    </div>
  );
}
