import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { SessionNote } from './session-note';

export function AdminRoutes() {
  return (
    <>
      <nav aria-label="Staff pages">
        <NavLink to="/loans">Loans</NavLink>
        <NavLink to="/returns">Returns</NavLink>
      </nav>
      <main>
        <Routes>
          <Route index element={<Navigate to="/loans" replace />} />
          <Route path="loans" element={<h1>Loan desk</h1>} />
          <Route path="returns" element={<h1>Return desk</h1>} />
        </Routes>
        <SessionNote />
      </main>
    </>
  );
}
