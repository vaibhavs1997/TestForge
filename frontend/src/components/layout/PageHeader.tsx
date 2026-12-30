import React from 'react';
import { cn } from '../../utils/cn';
import { Breadcrumb, BreadcrumbItem } from './Breadcrumb';

export interface PageHeaderProps {
  title: string;
  tools?: React.ReactNode;
  description?: string;
  /** Optional breadcrumb trail rendered above the title */
  breadcrumb?: BreadcrumbItem[];
  /** Primary and secondary actions */
  children?: React.ReactNode;
  className?: string;
}

export const PageHeader = ({ title, tools, description, breadcrumb, children, className }: PageHeaderProps) => {
  return (
    <div className={cn('mb-6', className)}>
      {breadcrumb && breadcrumb.length > 0 && (
        <Breadcrumb items={breadcrumb} className="mb-3" />
      )}
      <div className='flex flex-wrap items-center justify-between gap-4'>
        <div>
          <h1 className='text-2xl font-bold text-text'>{title}</h1>
          {description && <p className='mt-1 text-sm text-text-secondary'>{description}</p>}
        </div>
        {children && <div className='flex flex-wrap items-center gap-2'>{children}</div>}
      </div>
      {tools && <div className="mt-4 flex flex-wrap items-center gap-3">{tools}</div>}
    </div>
  );
};

export default PageHeader;