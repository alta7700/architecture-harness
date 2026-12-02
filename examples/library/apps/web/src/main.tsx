import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import createClient from 'openapi-fetch';
import collection from '../../../db/collection.json';
import type { operations, paths } from './api.generated';
import '@fontsource/pt-serif/latin-400.css';
import '@fontsource/pt-serif/cyrillic-400.css';
import '@fontsource-variable/inter/wght.css';
import './style.css';

const client = createClient<paths>({ baseUrl: window.location.origin });
type Shelf = operations['readShelf']['responses'][200]['content']['application/json'];
type Copy = Shelf['copies'][number];
const shelves = collection.shelves;
const books = new Map(collection.books.map((book) => [book.bookId, book]));
const intakeErrors = {
  SHELF_FULL: 'На полке нет свободных мест. Выберите другую полку.',
  BOOK_UNKNOWN: 'Книга не найдена в каталоге.',
  SHELF_UNKNOWN: 'Полка не найдена.',
  INVALID_REQUEST: 'Проверьте выбранную книгу и полку.'
};

function CopyCard({ copy }: { copy: Copy }) {
  const book = books.get(copy.bookId);
  return (
    <li className="card">
      <div className={'cover jacket-' + copy.bookId} aria-hidden="true">
        <span className="cover-author">{book?.author}</span>
        <span className="cover-art" />
        <span className="cover-title">{book?.title ?? copy.bookId}</span>
      </div>
      <div className="card-info">
        <span className="copy-id">{copy.copyId}</span>
        <h3>{book?.title ?? copy.bookId}</h3>
        <span>{book?.author}</span>
      </div>
    </li>
  );
}

function Intake({
  shelfId,
  onClose,
  onFinished
}: {
  shelfId: string;
  onClose: () => void;
  onFinished: (id: string, copyId?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [book, setBook] = useState(collection.books[0].bookId);
  const [shelf, setShelf] = useState(shelfId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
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
          Книга
          <select value={book} onChange={(e) => setBook(e.target.value)} disabled={busy}>
            {collection.books.map((b) => (
              <option key={b.bookId} value={b.bookId}>
                {b.title} · {b.author}
              </option>
            ))}
          </select>
        </label>
        <label>
          Полка
          <select value={shelf} onChange={(e) => setShelf(e.target.value)} disabled={busy}>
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
        <button className="primary" disabled={busy}>
          {busy ? 'Принимаем…' : 'Принять'}
        </button>
      </form>
    </dialog>
  );
}

function Library() {
  const [shelfId, select] = useState(() => {
    const id = new URL(location.href).searchParams.get('shelf');
    return shelves.find((s) => s.shelfId === id)?.shelfId ?? shelves[0].shelfId;
  });
  const [revision, reload] = useState(0);
  const [view, setView] = useState<{ id: string; data?: Shelf; error?: boolean }>();
  const [notice, setNotice] = useState('');
  const [intake, openIntake] = useState(false);
  const intakeButton = useRef<HTMLButtonElement>(null);
  function closeIntake() {
    openIntake(false);
    intakeButton.current?.focus();
  }
  function showShelf(id: string) {
    select(id);
    setNotice('');
    const url = new URL(location.href);
    url.searchParams.set('shelf', id);
    history.replaceState(null, '', url);
  }
  useEffect(() => {
    const abort = new AbortController();
    async function read() {
      try {
        const { data } = await client.GET('/v1/shelves/{shelfId}', {
          params: { path: { shelfId } },
          signal: abort.signal
        });
        if (!abort.signal.aborted) setView({ id: shelfId, data, error: !data });
      } catch {
        if (!abort.signal.aborted) setView({ id: shelfId, error: true });
      }
    }
    void read();
    return () => abort.abort();
  }, [shelfId, revision]);
  const current = view?.id === shelfId ? view : undefined;
  const shelf = current?.data;
  return (
    <>
      <header>
        <div className="header-inner">
          <span className="brand">
            <i aria-hidden="true">
              <b />
              <b />
              <b />
            </i>
            Переплёт
          </span>
          <span className="header-label">Библиотека</span>
        </div>
      </header>
      <main>
        <div className="title-row">
          <h1>Книжные полки</h1>
          <button ref={intakeButton} className="primary" onClick={() => openIntake(true)}>
            <span aria-hidden="true">＋</span> Принять экземпляр
          </button>
        </div>
        <div className="workspace">
          <nav aria-label="Полки">
            <h2>Полки</h2>
            {shelves.map((s) => (
              <button
                key={s.shelfId}
                aria-current={s.shelfId === shelfId ? 'true' : undefined}
                onClick={() => showShelf(s.shelfId)}
              >
                <span className="shelf-code">{s.shelfId}</span>
                <span>{s.name}</span>
              </button>
            ))}
          </nav>
          <section className="shelf" aria-labelledby="shelf-title">
            <div className="shelf-heading">
              <div>
                <span className="shelf-label">Полка {shelfId}</span>
                <h2 id="shelf-title">{shelf?.name ?? shelves.find((s) => s.shelfId === shelfId)?.name}</h2>
              </div>
              {shelf && (
                <div className="occupancy">
                  <strong>
                    {shelf.copies.length} из {shelf.capacity} мест
                  </strong>
                  <meter aria-label="Занято мест" min={0} max={shelf.capacity} value={shelf.copies.length} />
                </div>
              )}
            </div>
            <div role="status">{notice && <p className="notice">{notice}</p>}</div>
            {current?.error ? (
              <div className="empty" role="alert">
                Не удалось загрузить полку. <button onClick={() => reload((v) => v + 1)}>Повторить</button>
              </div>
            ) : !shelf ? (
              <p className="empty" role="status">
                Загружаем полку…
              </p>
            ) : shelf.copies.length ? (
              <ul aria-label="Экземпляры на полке" className="cards">
                {shelf.copies.map((copy) => (
                  <CopyCard key={copy.copyId} copy={copy} />
                ))}
              </ul>
            ) : (
              <p className="empty">На этой полке пока нет экземпляров.</p>
            )}
          </section>
        </div>
      </main>
      {intake && (
        <Intake
          shelfId={shelfId}
          onClose={closeIntake}
          onFinished={(id, copyId) => {
            closeIntake();
            showShelf(id);
            setView(undefined);
            reload((v) => v + 1);
            setNotice(
              copyId
                ? 'Принят экземпляр ' + copyId + '.'
                : 'Приём не подтверждён. Сверьте содержимое этой полки перед новым приёмом.'
            );
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Library />);
