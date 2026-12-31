import React from 'react';
import { Link } from 'react-router-dom';
import { RightDrawer } from '../../../layouts/RightDrawer';
import { projectModulePath } from '../../../routes/paths';

interface Props {
  projectId: string;
  name: string;
  description: string;
  environment?: string;
  method: string;
  fields: number;
  useTestData: boolean;
  tests: { passed: boolean }[];
  close: () => void;
}

export function RequestDetails({ projectId, name, description, environment, method, fields, useTestData, tests, close }: Props) {
  const facts = [
    ['Method', method],
    ['Environment', environment || 'No environment'],
    ['Request fields', fields],
    ['Use Test Data', useTestData ? 'On' : 'Off'],
    ['Response tests', tests.length ? tests.filter(t => t.passed).length + ' of ' + tests.length + ' passed' : 'No results'],
  ];
  return (
    <RightDrawer title="Request details" onClose={close}>
      <h3 className="break-words">{name}</h3>
      {description && description !== name && <p className="mt-2 whitespace-pre-wrap break-words text-text-secondary">{description}</p>}
      <dl className="my-5 divide-y border-y">
        {facts.map(([key, value]) => (
          <div key={key} className="flex justify-between gap-4 py-3">
            <dt className="shrink-0 text-text-secondary">{key}</dt>
            <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <h3>Project resources</h3>
      <div className="mt-3 flex flex-wrap gap-4 text-primary">
        <Link className="hover:underline" to={projectModulePath(projectId, 'testdata')}>Test data</Link>
        <Link className="hover:underline" to={projectModulePath(projectId, 'knowledge')}>Knowledge</Link>
      </div>
    </RightDrawer>
  );
}
