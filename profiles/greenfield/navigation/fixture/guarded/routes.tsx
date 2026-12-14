import { useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';

function DeskRows() {
  const desks = ['Morning', 'Evening'];
  return <ul>{desks.map(desk => {
    return <li key={desk}>{desk}</li>;
  })}</ul>;
}

async function currentNote(signal: AbortSignal) {
  const response = await fetch('/desk/session-note', { signal });
  const fixtureError = response.headers.get('X-Fixture-Error');
  if (fixtureError) window.reportError(new Error(fixtureError));
  return response.ok ? response.text() : false;
}

export function AdminRoutes() {
  const [note, setNote] = useState<string | false>();
  useEffect(() => {
    const controller = new AbortController();
    currentNote(controller.signal).then(setNote).catch(() => {});
    return () => controller.abort();
  }, []);

  if (note === undefined) return <main aria-busy="true">Loading desk</main>;
  if (note === false) {
    return <main>
      <h1>Staff sign in</h1>
      <form method="post">
        <label>User <input name="user" required /></label>
        <label>Password <input type="password" name="password" required /></label>
        <button>Sign in</button>
      </form>
    </main>;
  }

  const notice = <aside>{note}</aside>;
  return <>
    <nav aria-label="Staff pages">
      <NavLink to="/loans">Loans</NavLink>
      <NavLink to="/returns">Returns</NavLink>
    </nav>
    <main>
      {notice}
      <Routes>
        <Route index element={<Navigate to="/loans" replace />} />
        <Route path="loans" element={<><h1>Loan desk</h1><DeskRows /></>} />
        <Route path="returns" element={<h1>Return desk</h1>} />
      </Routes>
    </main>
  </>;
}
