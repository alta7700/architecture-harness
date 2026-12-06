import { createClient } from '../generated/client';
import { listCategoryProducts } from '../generated/sdk.gen';

const client = createClient({ baseUrl: window.location.origin });
export function mountFilter(form: HTMLFormElement, list: HTMLUListElement, status: HTMLElement) {
  let sequence = 0;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const request = ++sequence;
    const edition = form.dataset.edition!;
    const category = String(new FormData(form).get('category'));
    status.textContent = 'Loading…';
    try {
      const { data, response } = await listCategoryProducts({ client, path: { edition, category } });
      if (request !== sequence) return;
      if (response?.status === 410) {
        status.textContent = 'This edition has retired. Reload the catalog.';
        return;
      }
      if (!data || data.edition !== edition) throw Error('Failed to read the selected edition');
      list.replaceChildren(
        ...data.products.map((product) => {
          const item = document.createElement('li');
          const link = document.createElement('a');
          link.href = '/products/' + encodeURIComponent(product.slug) + '/';
          link.textContent = product.title;
          item.append(link);
          return item;
        })
      );
      status.textContent = data.products.length ? 'Showing matching books.' : 'No books in this category.';
    } catch {
      if (request === sequence) status.textContent = 'Catalog unavailable. Try again.';
    }
  });
}
