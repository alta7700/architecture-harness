import { useState, useRef, useEffect } from 'react';
import { client } from './api';
import type { Directories } from './api';
const intakeErrors = {
  SHELF_FULL: 'На полке нет свободных мест. Выберите другую полку.',
  BOOK_UNKNOWN: 'Книга не найдена в каталоге.',
  SHELF_UNKNOWN: 'Полка не найдена.',
  INVALID_REQUEST: 'Проверьте выбранную книгу и полку.'
};

export function Intake({
  books,
  shelves,
  recovery,
  shelfId,
  onClose,
  onFinished
}: Directories & {
  recovery: { isPending(id: string): boolean; begin(id: string): boolean; confirm(id: string): void };
  shelfId: string;
  onClose: () => void;
  onFinished: (id: string, copyId?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [book, setBook] = useState(books[0].bookId);
  const [shelf, setShelf] = useState(shelfId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current || recovery.isPending(shelf)) return;
    if (!recovery.begin(shelf)) {
      setError(
        'Не удалось сохранить состояние приёма в этой вкладке. Разрешите браузеру сохранять данные и повторите.'
      );
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const { data, error } = await client.POST('/v1/copies', { body: { bookId: book, shelfId: shelf } });
      if (data) {
        onFinished(data.shelfId, data.copyId);
        return;
      }
      if (error && Object.hasOwn(intakeErrors, error.code) && error.code !== 'SERVICE_UNAVAILABLE') {
        recovery.confirm(shelf);
        setError(intakeErrors[error.code]);
      } else {
        onFinished(shelf);
      }
    } catch {
      onFinished(shelf);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="intake-title"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else onClose();
      }}
    >
      <form onSubmit={submit}>
        <div className="dialog-heading">
          <h2 id="intake-title">Приём экземпляра</h2>
          <button type="button" className="close" aria-label="Закрыть" onClick={onClose} disabled={busy}>
            ×
          </button>
        </div>
        <label>
          <span id="intake-book">Книга</span>
          <select
            aria-labelledby="intake-book"
            value={book}
            onChange={(e) => setBook(e.target.value)}
            disabled={busy}
          >
            {books.map((b) => (
              <option key={b.bookId} value={b.bookId}>
                {b.title} · {b.author}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span id="intake-shelf">Полка</span>
          <select
            aria-labelledby="intake-shelf"
            value={shelf}
            onChange={(e) => setShelf(e.target.value)}
            disabled={busy}
          >
            {shelves.map((s) => (
              <option key={s.shelfId} value={s.shelfId}>
                {s.shelfId} · {s.name}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {!busy && recovery.isPending(shelf) && (
          <p role="status">Для нового приёма откройте полку и дождитесь сверки её содержимого.</p>
        )}
        <button type="submit" className="primary" disabled={busy || recovery.isPending(shelf)}>
          {busy ? 'Принимаем…' : 'Принять'}
        </button>
      </form>
    </dialog>
  );
}
