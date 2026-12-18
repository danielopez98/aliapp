import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { notify } from '@/stores/uiStore';
import { reportError, toAppError } from './errors';

/**
 * Cliente de TanStack Query con manejo de errores centralizado:
 * - Queries: solo avisan si ya había datos (si no, la pantalla muestra su estado de error).
 * - Mutaciones: siempre avisan, salvo que declaren meta.silent.
 */
export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      reportError(error, `query ${JSON.stringify(query.queryKey)}`);
      if (query.state.data !== undefined) notify(toAppError(error).message);
    },
  }),
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      reportError(error, 'mutation');
      if (mutation.meta?.silent !== true) notify(toAppError(error).message);
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 1000 * 60 * 60 * 24,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: (failureCount, error) => {
        const code = toAppError(error).code;
        if (code === 'PERMISSION' || code === 'NOT_AUTHENTICATED' || code === 'VALIDATION') {
          return false;
        }
        return failureCount < 3;
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 15_000),
    },
    mutations: { retry: false },
  },
});

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { silent?: boolean };
  }
}
