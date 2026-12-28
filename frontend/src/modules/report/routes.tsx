// External libraries
import React, { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';

// Components
import { ReportPage } from './pages/ReportPage';
const ReportDetailsPage = lazy(() => import('./pages/ReportDetailsPage'));

export const ReportRoutes: React.FC = () => {
  return (
    <Suspense fallback={<p role="status">Loading report...</p>}>
    <Routes>
      <Route index element={<ReportPage />} />
      <Route path=':reportId' element={<ReportDetailsPage />} />
      <Route path='*' element={<ReportPage />} />
    </Routes>
    </Suspense>
  );
};

export default ReportRoutes;
