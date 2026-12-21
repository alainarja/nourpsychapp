// React Query helpers. Queries are keyed by their API path, so invalidating '/me/appointments'
// refreshes every list under that path. Screens read with useApi and write with useAction.
import { focusManager, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { api, ApiError } from './client';

// Coming back to the app refreshes what's on screen (the browser already does this on web).
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}

const STALE_MS = 10_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: STALE_MS, // older data is refetched when a screen is shown again
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

const keyOf = (path) => path.split('?')[0].split('/').filter(Boolean).concat(path.includes('?') ? [path.split('?')[1]] : []);

// const { data, isLoading, error, refetch } = useApi('/me/appointments?when=upcoming')
export function useApi(path, { enabled = true, ...options } = {}) {
  const query = useQuery({ queryKey: path ? keyOf(path) : ['_disabled'], queryFn: () => api('GET', path), enabled: enabled && !!path, ...options });
  // Tabs stay mounted, so returning to one wouldn't refetch: refresh stale data whenever the
  // screen is shown again (changes made by the other side, e.g. the admin, then appear).
  const qc = useQueryClient();
  const shown = useRef(false);
  useFocusEffect(useCallback(() => {
    if (shown.current && enabled && path) {
      const key = keyOf(path);
      const state = qc.getQueryState(key);
      if (state && Date.now() - state.dataUpdatedAt > STALE_MS) qc.refetchQueries({ queryKey: key, exact: true });
    }
    shown.current = true;
  }, [qc, enabled, path]));
  return query;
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
