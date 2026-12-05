import { useCallback, useEffect, useState } from 'react';
import { serverSession, type SessionInfo } from './api';

export type ServerState = { status: 'loading' } | { status: 'none' } | { status: 'ready'; session: SessionInfo };

/** Whether the Lab server is reachable, and who is signed in. 'none' on a static copy of the app. */
export function useServer(): [ServerState, () => void] {
  const [state, setState] = useState<ServerState>({ status: 'loading' });
  const refresh = useCallback(() => {
    void serverSession().then((s) => setState(s ? { status: 'ready', session: s } : { status: 'none' }));
  }, []);
  useEffect(refresh, [refresh]);
  return [state, refresh];
}
