import { useEffect, useRef, useState } from 'react';
import { client, type ShelfSummary } from './api';

export interface MoveAttempt {
  copyId: string;
  source: string;
  destination: string;
}

const refusals = {
  COPY_MOVED: 'Экземпляр уже перемещён. Проверьте его текущую полку.',
  SHELF_FULL: 'На выбранной полке нет свободных мест. Экземпляр остался на исходной полке.',
  COPY_UNKNOWN: 'Экземпляр не найден.',
  SHELF_UNKNOWN: 'Полка назначения не найдена.',
  INVALID_REQUEST: 'Проверьте исходную полку и полку назначения.'
};

export function MoveCopy({
  copyId,
  source,
  shelves,
  begin,
  finish,
  uncertain,
  close
}: {
  copyId: string;
  source: string;
  shelves: ShelfSummary[];
  begin: (attempt: MoveAttempt) => boolean;
  finish: (attempt: MoveAttempt, notice: string, shelfId: string) => void;
  uncertain: (attempt: MoveAttempt) => void;
  close: () => void;
}) {
  const destinations = shelves.filter((shelf) => shelf.shelfId !== source);
  const [destination, select] = useState(destinations[0]?.shelfId ?? '');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!destination || sending.current) return;
    const attempt = { copyId, source, destination };
    if (!begin(attempt)) {
      setError('Перенос не отправлен. Не удалось сохранить состояние в этой вкладке.');
      return;
    }
    sending.current = true;
    setBusy(true);
    try {
      const result = await client.POST('/v1/copies/{copyId}/move', {
        params: { path: { copyId } },
        body: { expectedSourceShelfId: source, destinationShelfId: destination }
      });
      if (
        result.response.status === 200 &&
        result.data?.copyId === copyId &&
        result.data.shelfId === destination
      ) {
        finish(attempt, 'Экземпляр ' + copyId + ' перенесён на полку ' + destination + '.', destination);
      } else if (
        result.error &&
        result.response.status < 500 &&
        result.error.code !== 'SERVICE_UNAVAILABLE' &&
        Object.hasOwn(refusals, result.error.code)
      ) {
        finish(attempt, refusals[result.error.code], source);
      } else uncertain(attempt);
    } catch {
      uncertain(attempt);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="move-title"
      onCancel={(event) => {
        if (busy) event.preventDefault();
        else close();
      }}
    >
      <form onSubmit={submit}>
        <div className="dialog-heading">
          <h2 id="move-title">Перенос экземпляра</h2>
          <button type="button" className="close" aria-label="Закрыть" disabled={busy} onClick={close}>
            ×
          </button>
        </div>
        <p>
          Экземпляр <strong>{copyId}</strong> на полке <strong>{source}</strong>
        </p>
        <label>
          Куда перенести
          <select value={destination} onChange={(event) => select(event.target.value)} disabled={busy}>
            {destinations.map((shelf) => (
              <option key={shelf.shelfId} value={shelf.shelfId}>
                {shelf.shelfId} · {shelf.name}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy || !destination}>
          {busy ? 'Переносим…' : 'Подтвердить перенос'}
        </button>
      </form>
    </dialog>
  );
}
