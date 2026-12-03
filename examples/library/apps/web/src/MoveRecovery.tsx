import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { client } from './api';
import type { MoveAttempt } from './MoveCopy';

const key = 'library:pending-moves';
type Pending = MoveAttempt & { inFlight: boolean };

function restore(): Pending[] {
  try {
    const saved: MoveAttempt[] = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    return saved.map(({ copyId, source, destination }) => ({ copyId, source, destination, inFlight: false }));
  } catch {
    return [];
  }
}

export function usePendingMoves() {
  const [entries, setEntries] = useState(restore);
  const latest = useRef(entries);
  function replace(next: Pending[]) {
    sessionStorage.setItem(
      key,
      JSON.stringify(next.map(({ copyId, source, destination }) => ({ copyId, source, destination })))
    );
    latest.current = next;
    setEntries(next);
  }
  function uncertain(id: string) {
    const next = latest.current.map((item) =>
      item.copyId === id && item.inFlight ? { ...item, inFlight: false } : item
    );
    latest.current = next;
    setEntries(next);
  }
  return {
    entries,
    begin(attempt: MoveAttempt) {
      if (latest.current.some((item) => item.copyId === attempt.copyId)) return false;
      try {
        replace([...latest.current, { ...attempt, inFlight: true }]);
        return true;
      } catch {
        return false;
      }
    },
    finish(id: string) {
      try {
        replace(latest.current.filter((item) => item.copyId !== id));
      } catch {
        // A stale marker on disk will be reconciled again on reload.
        latest.current = latest.current.filter((item) => item.copyId !== id);
        setEntries(latest.current);
      }
    },
    uncertain
  };
}

export async function freshShelf(id: string, signal?: AbortSignal) {
  const { data } = await client.GET('/v1/shelves/{shelfId}', { params: { path: { shelfId: id } }, signal });
  if (!data || data.shelfId !== id) throw Error('Shelf read failed');
  return data;
}

export function MoveRecovery({
  attempt,
  selectedShelf,
  located
}: {
  attempt: MoveAttempt;
  selectedShelf: string;
  located: (shelfId: string) => void;
}) {
  const [revision, retry] = useState(0);
  const [detail, report] = useState('Сверяем содержимое полок…');
  const found = useEffectEvent(located);
  useEffect(() => {
    const abort = new AbortController();
    async function reconcile() {
      try {
        const { source, destination, copyId } = attempt;
        const ids = [...new Set([source, destination, selectedShelf])];
        const views = await Promise.all(ids.map((id) => freshShelf(id, abort.signal)));
        if (abort.signal.aborted) return;
        const matches = views.filter((shelf) => shelf.copies.some((copy) => copy.copyId === copyId));
        if (matches.length === 1) found(matches[0].shelfId);
        else
          report('Положение экземпляра неоднозначно. Обновите полки или найдите экземпляр на другой полке.');
      } catch {
        if (!abort.signal.aborted) report('Не удалось сверить полки. Повторите чтение.');
      }
    }
    void reconcile();
    return () => abort.abort();
  }, [attempt, selectedShelf, revision]);
  return (
    <div className="notice" role="status">
      <p>
        Перенос {attempt.copyId} с {attempt.source} на {attempt.destination} не подтверждён. {detail}
      </p>
      <button type="button" className="text-action" onClick={() => retry((value) => value + 1)}>
        Обновить полки
      </button>
    </div>
  );
}
