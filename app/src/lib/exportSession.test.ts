import {afterEach,expect,it,vi} from 'vitest';

const { auth, invoke, getBlob } = vi.hoisted(() => ({
  auth:{currentUser:{uid:'member'},authStateReady:async()=>{}},
  invoke:vi.fn(),getBlob:vi.fn()
}));
vi.mock('./firebase',()=>({auth,storage:{},functions:{}}));
vi.mock('firebase/functions',()=>({httpsCallable:()=>invoke}));
vi.mock('firebase/storage',()=>({getBlob,ref:(_storage:unknown,path:string)=>path}));
afterEach(()=>{ vi.unstubAllEnvs();vi.resetModules();vi.resetAllMocks();auth.currentUser={uid:'member'}; });

it('rejects a mismatched owner before reading storage', async()=>{
  vi.stubEnv('VITE_ACCOUNT_EXPORT_ENABLED','true');
  invoke.mockResolvedValueOnce({data:{status:'complete'}}).mockResolvedValueOnce({data:{objectPath:'accountExports/other/gen/data'}});
  const {prepareAccountExportBackend}=await import('./accountJobs');
  await expect(prepareAccountExportBackend()).rejects.toThrow('does not belong');
  expect(getBlob).not.toHaveBeenCalled();
});
it('discards a completed download after a session switch',async()=>{
  vi.stubEnv('VITE_ACCOUNT_EXPORT_ENABLED','true');
  invoke.mockResolvedValueOnce({data:{status:'complete'}}).mockResolvedValueOnce({data:{objectPath:'accountExports/member/gen/data'}});
  getBlob.mockImplementation(async()=>{auth.currentUser={uid:'other'};return new Blob();});
  const {prepareAccountExportBackend}=await import('./accountJobs');
  await expect(prepareAccountExportBackend()).rejects.toThrow('Account changed');
  expect(invoke).toHaveBeenCalledWith({action:'download',expectedUid:'member'});
});
