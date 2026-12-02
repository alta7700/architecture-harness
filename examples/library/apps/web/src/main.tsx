import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { client } from './api';
import type { Directories } from './api';
import { ShelfDesk } from './ShelfDesk';
import '@fontsource/pt-serif/latin-400.css';
import '@fontsource/pt-serif/cyrillic-400.css';
import '@fontsource-variable/inter/wght.css';
import './style.css';

function Library() {
  const [revision, retry] = useState(0);
  const [data, setData] = useState<Directories>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    async function read() {
      setError(false);
      try {
        const [books, shelves] = await Promise.all([
          client.GET('/v1/books', { signal: abort.signal }),
          client.GET('/v1/shelves', { signal: abort.signal })
        ]);
        if (abort.signal.aborted) return;
        if (!books.data || !shelves.data) setError(true);
        else setData({ books: books.data, shelves: shelves.data });
      } catch {
        if (!abort.signal.aborted) setError(true);
      }
    }
    void read();
    return () => abort.abort();
  }, [revision]);
  return (
    <>
      {' '}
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
      {data?.shelves.length ? (
        <ShelfDesk {...data} />
      ) : (
        <main>
          <h1>Книжные полки</h1>
          {error ? (
            <p className="empty" role="alert">
              Не удалось загрузить справочники.{' '}
              <button type="button" onClick={() => retry((v) => v + 1)}>
                Повторить
              </button>
            </p>
          ) : (
            <p className="empty" role="status">
              {data ? 'В библиотеке пока нет полок.' : 'Загружаем справочники…'}
            </p>
          )}
        </main>
      )}
    </>
  );
}
const root = document.getElementById('root');
if (!root) throw Error('Missing library root element.');
createRoot(root).render(<Library />);
