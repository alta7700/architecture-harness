import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { client } from './api';
import type { Book, Copy, Directories, Shelf } from './api';
import { MoveCopy, type MoveAttempt } from './MoveCopy';
import { MoveRecovery, freshShelf, usePendingMoves } from './MoveRecovery';
import { Intake } from './Intake';
import { useIntakeRecovery } from './useIntakeRecovery';

function CopyCard({
  copy,
  book,
  onMove,
  disabled
}: {
  copy: Copy;
  book?: Book;
  onMove: () => void;
  disabled: boolean;
}) {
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
        <button type="button" className="text-action card-action" onClick={onMove} disabled={disabled}>
          Перенести
        </button>
      </div>
    </li>
  );
}

interface ShelfView {
  id: string;
  data?: Shelf;
  error?: boolean;
}

function ShelfContents({
  view,
  books,
  retry,
  canMove,
  move
}: {
  view?: ShelfView;
  books: Map<string, Book>;
  retry: () => void;
  canMove: (copyId: string) => boolean;
  move: (copyId: string, source: string) => void;
}) {
  const shelf = view?.data;
  return view?.error ? (
    <div className="empty" role="alert">
      Не удалось загрузить полку.{' '}
      <button type="button" onClick={retry}>
        Повторить
      </button>
    </div>
  ) : !shelf ? (
    <p className="empty" role="status">
      Загружаем полку…
    </p>
  ) : shelf.copies.length ? (
    <ul aria-label="Экземпляры на полке" className="cards">
      {shelf.copies.map((copy) => (
        <CopyCard
          key={copy.copyId}
          copy={copy}
          book={books.get(copy.bookId)}
          disabled={!canMove(copy.copyId)}
          onMove={() => move(copy.copyId, shelf.shelfId)}
        />
      ))}
    </ul>
  ) : (
    <p className="empty">На этой полке пока нет экземпляров.</p>
  );
}

export function ShelfDesk({ books, shelves }: Directories) {
  const byBook = new Map(books.map((b) => [b.bookId, b]));
  const recovery = useIntakeRecovery(shelves);
  const moves = usePendingMoves();
  const [moving, setMoving] = useState<{ copyId: string; source: string }>();
  const generation = useRef(0);
  const [shelfId, select] = useState(() => {
    const id = new URL(location.href).searchParams.get('shelf');
    return shelves.find((s) => s.shelfId === id)?.shelfId ?? shelves[0].shelfId;
  });
  const [revision, reload] = useState(0);
  const [view, setView] = useState<ShelfView>();
  const [notice, setNotice] = useState('');
  const [intake, openIntake] = useState(false);
  const intakeButton = useRef<HTMLButtonElement>(null);
  function closeIntake() {
    openIntake(false);
    intakeButton.current?.focus();
  }
  function showShelf(id: string) {
    if (id !== shelfId) {
      generation.current++;
      setView(undefined);
    }
    select(id);
    setNotice('');
    const url = new URL(location.href);
    url.searchParams.set('shelf', id);
    history.replaceState(null, '', url);
  }
  function refresh(id: string, message: string) {
    generation.current++;
    setView(undefined);
    showShelf(id);
    reload((value) => value + 1);
    setNotice(message);
  }
  function finishMove(attempt: MoveAttempt, message: string, id: string) {
    moves.finish(attempt.copyId);
    setMoving(undefined);
    refresh(id, message);
    const other = id === attempt.source ? attempt.destination : attempt.source;
    void freshShelf(other).catch(() =>
      setNotice((current) => (current === message ? message + ' Вторую полку не удалось обновить.' : current))
    );
  }
  const beginShelfRead = useEffectEvent((id: string) => recovery.beforeRead(id));
  useEffect(() => {
    const abort = new AbortController();
    const version = generation.current;
    const reconcile = beginShelfRead(shelfId);
    async function read() {
      try {
        const { data } = await client.GET('/v1/shelves/{shelfId}', {
          params: { path: { shelfId } },
          signal: abort.signal
        });
        if (!abort.signal.aborted && version === generation.current) {
          setView({ id: shelfId, data, error: !data });
          if (data) reconcile();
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
            type="button"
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
                type="button"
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
            {moves.entries
              .filter((item) => !item.inFlight)
              .map((attempt) => (
                <MoveRecovery
                  key={attempt.copyId}
                  attempt={attempt}
                  selectedShelf={shelfId}
                  located={(id) => {
                    moves.finish(attempt.copyId);
                    refresh(
                      id,
                      'По свежим данным экземпляр ' + attempt.copyId + ' находится на полке ' + id + '.'
                    );
                  }}
                />
              ))}
            <ShelfContents
              view={current}
              books={byBook}
              retry={() => reload((v) => v + 1)}
              canMove={(id) => shelves.length > 1 && !moves.entries.some((item) => item.copyId === id)}
              move={(copyId, source) => setMoving({ copyId, source })}
            />
          </section>
        </div>
      </main>
      {moving && (
        <MoveCopy
          {...moving}
          shelves={shelves}
          begin={moves.begin}
          finish={finishMove}
          uncertain={(attempt) => {
            moves.uncertain(attempt.copyId);
            setMoving(undefined);
          }}
          close={() => setMoving(undefined)}
        />
      )}
      {intake && (
        <Intake
          shelfId={shelfId}
          books={books}
          shelves={shelves}
          recovery={recovery}
          onClose={closeIntake}
          onFinished={(id, copyId) => {
            generation.current++;
            if (copyId) recovery.confirm(id);
            else recovery.uncertain(id);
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
