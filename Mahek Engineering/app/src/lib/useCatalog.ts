import { loadCatalog } from './catalog';
import { useAsync } from './useAsync';

export function useCatalog() {
  return useAsync(loadCatalog, []);
}
