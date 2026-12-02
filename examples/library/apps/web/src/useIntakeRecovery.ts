import { useRef, useState } from 'react';
import type { ShelfSummary } from './api';

const key = 'library:unconfirmed';
interface PendingIntake {
  inFlight: boolean;
}

function restore(shelves: ShelfSummary[]): Map<string, PendingIntake> {
  let ids: string[];
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    if (!Array.isArray(saved) || !saved.every((id) => typeof id === 'string'))
      throw Error('Invalid destinations');
    ids = saved;
  } catch {
    ids = shelves.map((s) => s.shelfId);
  }
  return new Map(ids.map((id) => [id, { inFlight: false }]));
}

export function useIntakeRecovery(shelves: ShelfSummary[]) {
  const [pending, setPending] = useState(() => restore(shelves));
  const latest = useRef(pending);

  function update(id: string, entry?: PendingIntake) {
    const next = new Map(latest.current);
    if (entry) next.set(id, entry);
    else next.delete(id);
    try {
      sessionStorage.setItem(key, JSON.stringify([...next.keys()]));
    } catch {
      // Only dispatch a new POST if the destination can survive a reload.
      if (entry?.inFlight) return false;
    }
    latest.current = next;
    setPending(next);
    return true;
  }
  return {
    isPending: (id: string) => pending.has(id),
    begin: (id: string) => !latest.current.has(id) && update(id, { inFlight: true }),
    confirm: (id: string) => update(id),
    uncertain: (id: string) => update(id, { inFlight: false }),
    beforeRead(id: string) {
      // Only a read started after this attempt became uncertain can reconcile it.
      const attempt = latest.current.get(id);
      return () => {
        if (attempt && !attempt.inFlight && latest.current.get(id) === attempt) update(id);
      };
    }
  };
}
