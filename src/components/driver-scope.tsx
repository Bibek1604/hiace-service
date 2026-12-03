'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useState } from 'react';

/**
 * Where the driver tools send their requests and link to. A driver uses their own portal; an admin opens
 * the same tools for one driver under /admin/drivers/<id>/portal, and the server checks the admin session.
 */
type Scope = { apiBase: string; hrefBase: string; driverId: string | null };
const DriverScopeContext = createContext<Scope>({ apiBase: '/api/driver', hrefBase: '/driver', driverId: null });
export const useDriverScope = () => useContext(DriverScopeContext);

/** Gives the admin view its own query cache, so one driver's trips never show while another's load. */
export function AdminDriverScope({ driverId, children }: { driverId: string; children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 10000, refetchOnWindowFocus: true } } }));
  const scope = {
    apiBase: '/api/admin/as-driver/' + encodeURIComponent(driverId),
    hrefBase: '/admin/drivers/' + encodeURIComponent(driverId) + '/portal',
    driverId,
  };
  return (
    <DriverScopeContext.Provider value={scope}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </DriverScopeContext.Provider>
  );
}
