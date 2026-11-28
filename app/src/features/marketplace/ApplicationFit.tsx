import { useCallback, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { readDiscovery } from '@/lib/discoveryGateway';
import type { FitResult } from '@/lib/compatibilityV3';
import { FitBadge, Status } from './UI';
import { useLiveRemote } from './data';

/** Application snapshots are historical; never present their score as current. */
export default function ApplicationFit({ application }: { application: any }) {
  const [requested, setRequested] = useState(false);
  return requested ? <CurrentApplicationFit application={application}/> : <button className="mp-text-link" onClick={() => setRequested(true)}>Check current room fit</button>;
}
function CurrentApplicationFit({ application }: { application: any }) {
  const { user, profile } = useAuth();
  const { listingId, applicantId } = application;
  const revision = JSON.stringify([profile?.preferencesV2?.revision, profile?.updatedAt, application.matchUpdatedAt]);
  const load = useCallback(async (): Promise<FitResult | null> => {
    if (!user) return null;
    void revision;
    const result = await readDiscovery({ action: 'listingCompatibility', listingId, applicantId });
    return result.compatibility;
  }, [user, revision, listingId, applicantId]);
  const state = useLiveRemote(load, ['rooms_all', 'people_all']);
  return <div><Status loading={state.loading} error={state.error} retry={state.retry}/><FitBadge fit={state.data}/>{state.data && <button className="mp-text-link" onClick={state.retry}>Refresh fit</button>}</div>;
}
