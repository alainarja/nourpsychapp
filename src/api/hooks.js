// React Query helpers. Queries are keyed by their API path, so invalidating '/me/appointments'
// refreshes every list under that path. Screens read with useApi and write with useAction.
import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { api, ApiError } from './client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

const keyOf = (path) => path.split('?')[0].split('/').filter(Boolean).concat(path.includes('?') ? [path.split('?')[1]] : []);

// const { data, isLoading, error, refetch } = useApi('/me/appointments?when=upcoming')
export function useApi(path, { enabled = true, ...options } = {}) {
  return useQuery({ queryKey: path ? keyOf(path) : ['_disabled'], queryFn: () => api('GET', path), enabled: enabled && !!path, ...options });
}

// Refreshes everything under these paths, e.g. invalidate('/me/appointments', '/pros').
export function useInvalidate() {
  const qc = useQueryClient();
  return useCallback((...paths) => Promise.all(paths.map((p) => qc.invalidateQueries({ queryKey: keyOf(p) }))), [qc]);
}

// const save = useAction((body) => api('POST', '/me/goals', body), { invalidate: ['/me/goals'] })
// save.run(body) resolves to the result, or to undefined after setting save.error / save.fields.
export function useAction(fn, { invalidate = [], onSuccess } = {}) {
  const inv = useInvalidate();
  const [fields, setFields] = useState({});
  const m = useMutation({
    mutationFn: fn,
    onSuccess: async (data, vars) => {
      setFields({});
      await inv(...invalidate);
      await onSuccess?.(data, vars);
    },
    onError: (err) => setFields(err instanceof ApiError ? err.fields : {}),
  });
  const run = useCallback((vars) => m.mutateAsync(vars).catch(() => undefined), [m]);
  return { run, busy: m.isPending, error: m.error?.message ?? null, fields, reset: () => { m.reset(); setFields({}); } };
}

export { api };
