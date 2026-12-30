export interface DiscoveryFilters {
  q: string; city: string; min: number; max: number; move: number;
  types: string[]; propertyType: string; furn: number; ver: number; hiMatch: number;
  pgMeals?: number; pgSharing?: string; gender: string; sort: string; view: string;
}
export type InboxBoxFilter = 'chats' | 'requests' | 'closed' | '';
export interface ExploreRouteState extends DiscoveryFilters {
  nav: string; cat: number; roomId?: string; personId?: string; chatId?: string;
  section?: string; settingsTab?: number; requests?: number; savedSub?: number;
  inboxBox?: InboxBoxFilter; appId?: string;
}
const routes = new Set(['explore','saved','messages','connections','listings','profile','notifications']);
const inboxBoxes = new Set(['chats','requests','closed']);
const days: Record<string, number> = { Immediately: 0, 'Within 7 days': 7, 'Within 15 days': 15, 'Within 30 days': 30, 'Next month': 30 };
const number = (value: string | null, fallback: number) => value !== null && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : fallback;
export function readExploreLocation(pathname: string, params: URLSearchParams) {
  const nav = pathname.replace(/^\//, '');
  const rawBox = params.get('box') || '';
  const city = params.get('city')?.trim() || '';
  const section = params.get('section') || '';
  return {
    nav: routes.has(nav) ? nav : 'explore',
    cat: Math.max(0, ['all','rooms','roommates','pg'].indexOf(params.get('tab') || 'all')),
    filters: {
      q: params.get('q') || '', city: /^(all|all cities|all india)$/i.test(city) ? '' : city,
      min: number(params.get('min'), 0), max: number(params.get('max'), 100000),
      move: days[params.get('move') || ''] ?? number(params.get('move'), 999),
      types: params.getAll('type').filter(t => ['Private room','Shared room','Entire flat','Full flat'].includes(t)),
      propertyType: params.get('propertyType') === 'coliving' ? 'coliving' : '',
      pgMeals: params.get('pgMeals') === '1' ? 1 : 0,
      pgSharing: ['single','shared'].includes(params.get('pgSharing') || '') ? params.get('pgSharing')! : '',
      furn: params.get('furn') === '1' ? 1 : 0, ver: params.get('ver') === '1' ? 1 : 0,
      gender: ['Female','Male'].includes(params.get('gender') || '') ? params.get('gender')! : 'Any',
      sort: ['a','d','recent'].includes(params.get('sort') || '') ? params.get('sort')! : 'm',
      view: params.get('view') === 'list' ? 'list' : 'grid',
      hiMatch: params.get('hiMatch') === '1' ? 1 : 0,
    } satisfies DiscoveryFilters,
    personId: params.get('person'), chatId: params.get('chat'),
    roomId: params.get('room') || '',
    section: ['profile', 'edit', 'prefs', 'verify', 'settings', 'menu'].includes(section) ? section : '',
    settingsTab: Math.min(2, Math.floor(number(params.get('settingsTab'), 0))),
    savedSub: params.get('sub') === '1' ? 1 : 0,
    requests: Math.min(3, Math.floor(number(params.get('requests'), 0))),
    inboxBox: (inboxBoxes.has(rawBox) ? rawBox : '') as InboxBoxFilter,
    appId: params.get('app') || '',
  };
}
export function buildExploreLocation(state: ExploreRouteState): string {
  const params = new URLSearchParams();
  const set = (key: string, value: unknown, fallback: unknown = '') => {
    if (value !== undefined && value !== null && value !== fallback) params.set(key, String(value));
  };
  set('tab', ['all','rooms','roommates','pg'][state.cat] || 'all', 'all');
  set('q', state.q); set('city', state.city); set('min', state.min, 0); set('max', state.max, 100000);
  set('move', state.move, 999); set('propertyType', state.propertyType);
  state.types.forEach(type => params.append('type', type));
  set('furn', state.furn, 0); set('ver', state.ver, 0); set('gender', state.gender, 'Any');
  if (state.cat === 3) {
    set('pgMeals', state.pgMeals, 0);
    set('pgSharing', state.pgSharing);
  }
  set('hiMatch', state.hiMatch, 0);
  set('sort', state.sort, 'm'); set('view', state.view, 'grid');
  let nav = routes.has(state.nav) ? state.nav : 'explore';
  if (state.nav === 'room' || state.nav === 'pg') set('room', state.roomId);
  if (state.nav === 'roommate') set('person', state.personId);
  if (nav === 'messages') {
    set('box', state.inboxBox, '');
    set('chat', state.chatId);
    set('app', state.appId, '');
  }
  if (nav === 'profile') {
    const sec = state.section || 'profile';
    set('section', sec, 'profile');
    if (sec === 'settings') set('settingsTab', state.settingsTab, 0);
  }
  if (nav === 'connections') set('requests', state.requests ?? 0);
  if (nav === 'saved') set('sub', state.savedSub, 0);
  if (['compare','applicants'].includes(state.nav)) nav = 'listings';
  return '/' + nav + (params.size ? '?' + params.toString() : '');
}
