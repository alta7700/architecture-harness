import { useEffect, useState } from 'react';

export function SessionNote() {
  const [note, setNote] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/desk/session-note', { signal: controller.signal })
      .then((response) => response.ok ? response.text() : '')
      .then(setNote)
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return note ? <p>{note}</p> : null;
}
