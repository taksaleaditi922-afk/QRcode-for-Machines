import { Navigate, Route, Routes } from 'react-router-dom';
import { hrPages } from './hr-pages.js';
import HrPlaceholder from './HrPlaceholder.jsx';

export default function HrRoutes({ role }) {
  if (role !== 'admin') return <Navigate to="/admin" replace />;
  return <Routes>
    <Route index element={<Navigate to="/hr/overview" replace />} />
    {hrPages.map(page => <Route key={page.slug} path={page.slug} element={<HrPlaceholder page={page} />} />)}
    <Route path="*" element={<Navigate to="/hr/overview" replace />} />
  </Routes>;
}
