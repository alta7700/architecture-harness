import { useEffect, useRef, useState } from 'react';
import { client } from './api';
import type { Book, Copy, Directories, Shelf } from './api';
import { Intake } from './Intake';
function CopyCard({ copy, book }: { copy: Copy; book?: Book }) {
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

export function ShelfDesk({ books, shelves }: Directories) {
  const byBook = new Map(books.map((b) => [b.bookId, b]));
  const [blocked, setBlocked] = useState<Set<string>>(() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem('library:unconfirmed') ?? '[]');
      if (Array.isArray(saved) && saved.every((id) => typeof id === 'string')) return new Set<string>(saved);
    } catch {
      /* Reconcile before intake if the tab cannot restore its record. */
    }
    return new Set(shelves.map((s) => s.shelfId));
  });
  const generation = useRef(0);
  useEffect(() => {
    try {
      sessionStorage.setItem('library:unconfirmed', JSON.stringify([...blocked]));
    } catch {
      /* The in-memory record still protects this visit. */
    }
  }, [blocked]);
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
    const version = generation.current;
    async function read() {
      try {
        const { data } = await client.GET('/v1/shelves/{shelfId}', {
          params: { path: { shelfId } },
          signal: abort.signal
        });
        if (!abort.signal.aborted && version === generation.current) {
          setView({ id: shelfId, data, error: !data });
          if (data)
            setBlocked((previous) => {
              if (!previous.has(shelfId)) return previous;
              const next = new Set(previous);
              next.delete(shelfId);
              return next;
            });
        }
      } catch {
        if (!abort.signal.aborted && version === generation.current) setView({ id: shelfId, error: true });
      }
    }
    void read();
    return () => abort.abort();
  }, [shelfId, revision]);
  const current = view?.id === shelfId ? view : undefined;
  const shelf = current?.data;
  return (
    <>
      <main>
        <div className="title-row">
          <h1>Книжные полки</h1>
          <button
            ref={intakeButton}
            disabled={!books.length}
            className="primary"
            onClick={() => openIntake(true)}
          >
            <span aria-hidden="true">＋</span> Принять экземпляр
          </button>
        </div>
        {!books.length && <p role="status">В каталоге пока нет книг для приёма.</p>}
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
                  <CopyCard key={copy.copyId} copy={copy} book={byBook.get(copy.bookId)} />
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
          books={books}
          shelves={shelves}
          blocked={blocked}
          onClose={closeIntake}
          onFinished={(id, copyId) => {
            generation.current++;
            if (!copyId) setBlocked((previous) => new Set(previous).add(id));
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
