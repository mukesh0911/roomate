import { queueBroadcastBackend, BROADCAST_DELIVERY_AVAILABLE } from '@/lib/accountJobs';
import { listingRent, listingStatusLabel } from '@/lib/listingTruth';
import { sanitizeToastMessage, toUserFriendlyError } from '@/lib/errorMessage';
import { sanitizeRenderedHtml } from '@/lib/sanitizeRenderedHtml';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  collection,
  doc,
  getDocs,
  getDoc,
  query,
  where,
  limit,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
} from 'firebase/auth';
import { db, auth } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import { adminEmailKey } from '@/lib/adminKeys';
import { resolveUserHousingIntent } from '@/lib/userIntent';
import {
  getVerificationDocumentBlobBackend,
  adminVerifyListingBackend,
  adminApproveVerificationBackend,
  adminRejectVerificationBackend,
  adminUpdateUserStatusBackend,
  adminResolveReportBackend,
} from '@/lib/nestmateBackend';
import { manageStaffV2 } from '@/lib/discoveryGateway';
import AdminSupportQueue from '@/components/AdminSupportQueue';
import '@/nestmate-admin.css';

// Escape all external text before the legacy HTML drawer renderers interpolate it.
function escapeDrawerData(value: any): any {
  if (typeof value === 'string') return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
  if (Array.isArray(value)) return value.map(escapeDrawerData);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, escapeDrawerData(item)]));
  return value;
}
// SVG Icon Helper
function P(d: string) {
  return '<svg class="i" viewBox="0 0 24 24">' + d + '</svg>';
}

export default function AdminPage() {
  const navigate = useNavigate();
  const { user, isLoading: authLoading, logout } = useAuth();

  // Authorization state
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [adminRole, setAdminRole] = useState<'Admin' | 'Moderator'>('Admin');
  const [adminName, setAdminName] = useState<string>('');

  // Sign-in Form state (for unauthenticated gate)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Admin Data state
  const [usersList, setUsersList] = useState<any[]>([]);
  const [listingsList, setListingsList] = useState<any[]>([]);
  const [reportsList, setReportsList] = useState<any[]>([]);
  const [verificationsList, setVerificationsList] = useState<any[]>([]);
  const [broadcastsList, setBroadcastsList] = useState<any[]>([]);
  const [adminsList, setAdminsList] = useState<any[]>([]);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [dataError, setDataError] = useState('');
  const dataLoadVersion = useRef(0);

  // UI Navigation & Filters state
  const [nav, setNav] = useState<string>('dash');
  const [filters, setFilters] = useState<{ [key: string]: string }>({
    u: 'All',
    l: 'All',
    r: 'All',
    v: 'All',
  });
  const [searchQueries, setSearchQueries] = useState<{ [key: string]: string }>({
    u: '',
    l: '',
    r: '',
    v: '',
  });

  // Drawer & Modal & Toast state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [drawerTitle, setDrawerTitle] = useState('');
  const [drawerBody, setDrawerBody] = useState('');
  const [drawerFooter, setDrawerFooter] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [isToastOpen, setIsToastOpen] = useState(false);

  // Confirmation Modal state
  const [cfmOpen, setCfmOpen] = useState(false);
  const [cfmTitle, setCfmTitle] = useState('');
  const [cfmPrompt, setCfmPrompt] = useState('');
  const [cfmOkText, setCfmOkText] = useState('Confirm');
  const [cfmIsDanger, setCfmIsDanger] = useState(false);
  const [cfmTypeRequired, setCfmTypeRequired] = useState<string | null>(null);
  const [cfmTypedVal, setCfmTypedVal] = useState('');
  const cfmActionRef = useRef<(() => void) | null>(null);

  // Form Fields & Selection state
  const [formFields, setFormFields] = useState<{ [key: string]: string }>({});
  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});
  const [chipsState, setChipsState] = useState<{ [key: string]: string }>({
    au: 'All users',
    rl: 'Moderator',
    oc: 'No action',
    rj: 'Name mismatch',
  });

  const privatePreviewUrlRef = useRef<string>('');
  const previewVersion = useRef(0);
  const clearPrivatePreview = useCallback(() => {
    previewVersion.current++;
    if (privatePreviewUrlRef.current) URL.revokeObjectURL(privatePreviewUrlRef.current);
    privatePreviewUrlRef.current = '';
  }, []);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  // Toast timer ref
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    clearPrivatePreview();
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, [clearPrivatePreview]);

  // Trigger Toast
  const showToast = useCallback((msg: string) => {
    setToastMessage(sanitizeToastMessage(msg));
    setIsToastOpen(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setIsToastOpen(false);
    }, 2800);
  }, []);

  // 1. Authoritative Admin Role Verification
  useEffect(() => {
    let cancelled = false;
    setIsAdmin(false);
    setCheckingAuth(true);
    clearPrivatePreview();
    setIsMobileMenuOpen(false);
    dataLoadVersion.current++;
    setNav('dash');
    setIsDrawerOpen(false);
    setCfmOpen(false);
    setUsersList([]); setListingsList([]); setReportsList([]);
    setVerificationsList([]); setBroadcastsList([]); setAdminsList([]);
    setDataLoaded(false);
    if (authLoading) return;

    const effectiveUser = user;

    if (!effectiveUser || !effectiveUser.email || !effectiveUser.emailVerified) {
      setIsAdmin(false);
      setCheckingAuth(false);
      return;
    }

    const verifyAdminStatus = async () => {
      try {
        const currentEmail = (effectiveUser.email || '').toLowerCase();
        const emailKey = adminEmailKey(currentEmail);
        const adminDocRef = doc(db, 'admins', emailKey);
        const adminSnap = await getDoc(adminDocRef).catch(() => null);
        if (cancelled) return;

        if (adminSnap && adminSnap.exists()) {
          const data = adminSnap.data();
          if (!['admin', 'moderator', 'superadmin'].includes(String(data?.role || '').toLowerCase()) || data?.active === false || data?.enabled === false) { setIsAdmin(false); return; }
          setIsAdmin(true);
          const role = (data?.role || '').toLowerCase() === 'moderator' ? 'Moderator' : 'Admin';
          setAdminRole(role);
          setAdminName(data?.name || effectiveUser.displayName || currentEmail.split('@')[0]);
        } else {
          setIsAdmin(false);
        }
      } catch (err) {
        if (cancelled) return;
        console.warn('Admin check note:', err);
        setIsAdmin(false);
      } finally {
        if (!cancelled) setCheckingAuth(false);
      }
    };

    verifyAdminStatus();
    return () => { cancelled = true; };
  }, [user, authLoading, clearPrivatePreview]);

  // 2. Fetch Live Application Data from Real Collections
  const loadAdminData = useCallback(async () => {
    const requestedUid = user?.uid;
    if (!requestedUid) return;
    const version = ++dataLoadVersion.current;
    setDataError('');
    try {
      const [uSnap, lSnap, rSnap, vSnap, bSnap, aSnap, revisionSnap] = await Promise.all([
        adminRole === 'Admin' ? getDocs(query(collection(db, 'users'), limit(100))) : Promise.resolve({ docs: [] }),
        adminRole === 'Admin' ? getDocs(query(collection(db, 'listings'), limit(100))) : Promise.resolve({ docs: [] }),
        getDocs(query(collection(db, 'reports'), limit(100))),
        adminRole === 'Admin' ? getDocs(query(collection(db, 'verifications'), limit(100))) : Promise.resolve({ docs: [] }),
        adminRole === 'Admin' ? getDocs(query(collection(db, 'broadcasts'), limit(50))) : Promise.resolve({ docs: [] }),
        adminRole === 'Admin' ? getDocs(collection(db, 'admins')) : Promise.resolve({ docs: [] }),
        adminRole === 'Admin'
          ? getDocs(query(collection(db, 'listingRevisions'), where('status', '==', 'pending'), limit(100)))
          : Promise.resolve({ docs: [] }),
      ]);

      // Normalize Users
      const rawUsers = uSnap.docs.map((d: any) => {
        const data = d.data();
        let joined = 'Recently';
        if (data.createdAt) {
          const t = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
          if (!isNaN(t.getTime())) {
            joined = t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
          }
        }
        return {
          id: d.id,
          uid: d.id,
          name: data.name || data.displayName || 'NestMate User',
          email: data.email || data.contactEmail || 'Not provided',
          role: (() => {
            const { activeIntents } = resolveUserHousingIntent(data);
            const hosting = activeIntents.includes('have_room');
            const seeking = activeIntents.includes('find_room') || activeIntents.includes('team_up');
            if (hosting && seeking) return 'Both';
            if (hosting || data.role === 'owner') return 'Owner';
            if (seeking || data.role === 'seeker') return 'Seeker';
            return 'Unspecified';
          })(),
          status: ({ banned: 'Banned', suspended: 'Suspended', deleting: 'Deleting', deleted: 'Deleted', active: 'Active' } as Record<string, string>)[data.status || 'active'] || 'Unknown',
          isVerified: !!data.isVerified,
          joined,
          listingsCount: 0,
          reportsCount: 0,
          preferredLocalities: data.preferredLocalities || (data.locality ? [data.locality] : []),
          rawCreatedAt: data.createdAt,
        };
      });

      // Published listings can have a newer revision awaiting review.
      const revisions = new Map(revisionSnap.docs.map(d => [d.id, d.data()]));
      const loadedListingIds = new Set(lSnap.docs.map(d => d.id));
      const missing = await Promise.all([...revisions.keys()].filter(id => !loadedListingIds.has(id))
        .map(id => getDoc(doc(db, 'listings', id))));
      const listingDocs = [...lSnap.docs, ...missing.filter(snapshot => snapshot.exists())];
      const rawListings = listingDocs.map(d => {
        const data = d.data();
        let posted = 'Recently';
        if (data.createdAt) {
          const t = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
          if (!isNaN(t.getTime())) {
            posted = t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
          }
        }
        return {
          id: d.id,
          title: data.title || 'Untitled listing',
          ownerId: data.ownerId,
          ownerName: data.ownerName || 'Host',
          locality: data.locality || data.city || 'Not provided',
          rent: listingRent(data),
          review: revisions.get(d.id),
          status: listingStatusLabel(data.status),
          posted,
          reportsCount: 0,
          rawCreatedAt: data.createdAt,
        };
      });

      // Normalize Reports
      const rawReports = rSnap.docs.map((d: any) => {
        const data = d.data();
        let when = 'Recently';
        if (data.createdAt) {
          const t = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
          if (!isNaN(t.getTime())) {
            when = t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
          }
        }
        const targetType = data.targetType === 'user' ? 'Person' : data.targetType === 'chat' ? 'Message' : 'Listing';
        const typeCode = data.targetType === 'user' ? 'u' : 'l';
        return {
          id: d.id,
          targetType,
          typeCode,
          targetId: data.targetId || '',
          reporterId: data.reporterId || data.reportedBy || '',
          reason: data.reason || data.details || 'Policy violation reported',
          status: data.status === 'resolved' ? 'Resolved' : data.status === 'dismissed' ? 'Dismissed' : data.status === 'under_review' ? 'In review' : 'Open',
          when,
          priority: data.priority || (String(data.reason || '').toLowerCase().includes('scam') || String(data.reason || '').toLowerCase().includes('advance') ? 'High' : 'Medium'),
          internalNote: data.internalNote || '',
          outcome: data.outcome || '',
        };
      });

      // Cross-reference counts
      rawUsers.forEach((u) => {
        u.listingsCount = rawListings.filter((l) => l.ownerId === u.id).length;
        u.reportsCount = rawReports.filter((r) => r.targetId === u.id).length;
      });
      rawListings.forEach((l) => {
        const owner = rawUsers.find((u) => u.id === l.ownerId);
        if (owner) l.ownerName = owner.name;
        l.reportsCount = rawReports.filter((r) => r.targetId === l.id).length;
      });

      // Normalize Verifications
      const rawVerifs = vSnap.docs.map((d: any) => {
        const data = d.data();
        let submitted = 'Recently';
        if (data.submittedAt) {
          const t = data.submittedAt.toDate ? data.submittedAt.toDate() : new Date(data.submittedAt);
          if (!isNaN(t.getTime())) {
            submitted = t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
          }
        }
        const userMatch = rawUsers.find((u) => u.id === (data.userId || d.id));
        return {
          id: d.id,
          userId: data.userId || d.id,
          userName: userMatch ? userMatch.name : (data.legalName || 'User ID'),
          userEmail: userMatch ? userMatch.email : (data.userEmail || ''),
          status: (data.status || 'Pending').charAt(0).toUpperCase() + (data.status || 'Pending').slice(1).toLowerCase(),
          submitted,
          docType: data.documentType || data.docType || 'Not provided',
          documentPath: data.documentPath || '',
          legalName: data.declaredName || data.legalName || 'Not provided',
          rejectionReason: data.reviewNote || data.rejectionReason || '',
        };
      });

      // Normalize Broadcasts
      const rawBroadcasts = bSnap.docs.map((d: any) => {
        const data = d.data();
        let date = 'Recently';
        if (data.sentAt) {
          const t = data.sentAt.toDate ? data.sentAt.toDate() : new Date(data.sentAt);
          if (!isNaN(t.getTime())) {
            date = t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
          }
        }
        return {
          id: d.id, status: data.status, delivered: typeof data.delivered === 'number' ? data.delivered : null,
          title: data.title || 'NestMate System Notification',
          audience: data.target ? (data.target === 'seekers' ? 'Seekers' : data.target === 'owners' ? 'Owners' : 'All users') : 'All users',
          date,
        };
      });

      // Normalize Administrators
      const rawAdmins = aSnap.docs.map((d: any) => {
        const data = d.data();
        return {
          id: d.id,
          name: data.name || (data.email ? data.email.split('@')[0] : 'Administrator'),
          email: data.email || d.id,
          role: (data.role || 'Moderator').charAt(0).toUpperCase() + (data.role || 'Moderator').slice(1).toLowerCase(),
          revision: typeof data.revision === 'number' ? data.revision : 0,
        };
      });

      if (auth.currentUser?.uid !== requestedUid || version !== dataLoadVersion.current) return;
      setUsersList(rawUsers);
      setListingsList(rawListings);
      setReportsList(rawReports);
      setVerificationsList(rawVerifs);
      setBroadcastsList(rawBroadcasts);
      setAdminsList(rawAdmins);
      setDataLoaded(true);
    } catch (err) {
      if (auth.currentUser?.uid !== requestedUid || version !== dataLoadVersion.current) return;
      console.warn('Error loading admin portal data:', err);
      setDataError('Could not load administration data. Please retry.');
      setDataLoaded(true);
    }
  }, [user, adminRole]);

  useEffect(() => {
    if (isAdmin) {
      loadAdminData();
    }
  }, [isAdmin, loadAdminData]);

  // Handle Unauthenticated Gate Login
  const handleEmailPasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setLoginError('');
    setIsLoggingIn(true);
    try {
      await signInWithEmailAndPassword(auth, loginEmail.trim(), loginPassword);
    } catch (err: any) {
      setLoginError(toUserFriendlyError(err, 'Invalid email or password. Please verify credentials.', 'admin:login'));
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (isLoggingIn) return;
    setLoginError('');
    setIsLoggingIn(true);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      setLoginError(toUserFriendlyError(err, 'Google sign in failed.', 'admin:googleLogin'));
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Helper formatting & badges
  const ini = (n: string) => (n || 'AD').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const fmt = (n: number | null | undefined) => n == null || !Number.isFinite(Number(n)) ? 'Not provided' : '₹' + Number(n).toLocaleString('en-IN');
  const bd = (s: string) => {
    const c: { [key: string]: string } = {
      Active: 'g',
      Approved: 'g',
      Resolved: 'g',
      Suspended: 'a',
      Paused: 'a',
      Pending: 'a',
      'Pending verification': 'a',
      'In review': 'a',
      Medium: 'a',
      Open: 'r',
      Flagged: 'r',
      Banned: 'r',
      Rejected: 'r',
      High: 'r',
      Dismissed: 'n',
      Low: 'n',
      Filled: 'b',
    };
    const cls = c[s] || 'n';
    return `<span class="bd2 ${cls}">${s}</span>`;
  };

  const rememberFocus = () => {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && !active.closest('.drw.o, .cfo.o')) {
      lastFocusedRef.current = active;
    }
  };

  const restoreFocus = () => {
    const target = lastFocusedRef.current;
    lastFocusedRef.current = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      requestAnimationFrame(() => target.focus({ preventScroll: true }));
    }
  };

  const closeConfirmModal = () => {
    cfmActionRef.current = null;
    setCfmOpen(false);
    if (!isDrawerOpen) restoreFocus();
  };

  const openConfirmation = (
    title: string,
    prompt: string,
    okText: string,
    isDanger: boolean,
    onConfirm: () => void,
    typeRequired: string | null = null
  ) => {
    rememberFocus();
    setCfmTitle(title);
    setCfmPrompt(prompt);
    setCfmOkText(okText);
    setCfmIsDanger(isDanger);
    setCfmTypeRequired(typeRequired);
    setCfmTypedVal('');
    cfmActionRef.current = onConfirm;
    setCfmOpen(true);
  };

  const closeDrawer = () => {
    setIsDrawerOpen(false);
    clearPrivatePreview();
    restoreFocus();
  };

  // Drawer Inspection Renderers
  const inspectUser = (uid: string) => {
    const u = escapeDrawerData(usersList.find((x) => x.id === uid));
    if (!u) return;
    rememberFocus();
    setDrawerTitle('User');
    const userReports = reportsList.filter((r) => r.targetId === u.id);
    const bodyHtml = `
      <div class="hd2">
        <div class="u">
          <i>${ini(u.name)}</i>
          <div><b>${u.name}</b><small>${u.email}</small></div>
        </div>
      </div>
      <div style="margin-top:12px;display:flex;gap:8px">
        ${bd(u.status)}
        ${u.isVerified ? '<span class="bd2 g">ID verified</span>' : '<span class="bd2 n">Not verified</span>'}
      </div>
      <dl class="dl">
        <dt>Role</dt><dd>${u.role}</dd>
        <dt>Joined</dt><dd>${u.joined}</dd>
        <dt>Listings</dt><dd>${u.listingsCount}</dd>
        <dt>Reports against</dt><dd>${u.reportsCount}</dd>
      </dl>
      ${userReports.length > 0
        ? '<h3 style="margin-bottom:6px">Reports</h3>' +
        userReports
          .map(
            (r) =>
              `<div class="row" data-i="r:${r.id}" style="cursor:pointer"><div><b>${r.reason}</b><small>${r.when}</small></div>${bd(r.status)}</div>`
          )
          .join('')
        : ''
      }
    `;

    let footerHtml = '';
    if (u.status === 'Banned') {
      footerHtml = `<button class="btn gho" data-a="rein" data-q="${u.id}">Lift ban</button>`;
    } else if (u.status === 'Suspended') {
      footerHtml = `<button class="btn pri" data-a="rein" data-q="${u.id}">Reinstate</button><button class="btn dg" data-a="ban" data-q="${u.id}">Ban</button>`;
    } else {
      footerHtml = `<button class="btn gho" data-a="susp" data-q="${u.id}">Suspend</button><button class="btn dg" data-a="ban" data-q="${u.id}">Ban</button>`;
    }

    setDrawerBody(bodyHtml);
    setDrawerFooter(footerHtml);
    setIsDrawerOpen(true);
  };

  const inspectListing = (lid: string) => {
    const l = escapeDrawerData(listingsList.find((x) => x.id === lid));
    if (!l) return;
    rememberFocus();
    setDrawerTitle('Listing');
    setFormFields(previous => ({ ...previous, listingReviewNote: '' }));
    const fields = l.review?.fields;
    const fieldsHtml = fields ? `
      <h3>Submitted changes</h3>
      <dl class="dl">
        <dt>Title</dt><dd>${fields.title || 'Not provided'}</dd>
        <dt>Location</dt><dd>${[fields.locality, fields.city].filter(Boolean).join(', ')}</dd>
        <dt>Type</dt><dd>${[fields.roomType, fields.flatType].filter(Boolean).join(' · ')}</dd>
        <dt>Rent</dt><dd>${fmt(fields.monthlyRent)}</dd>
        <dt>Deposit</dt><dd>${fmt(fields.deposit)}</dd>
        <dt>Availability</dt><dd>${fields.availableFrom || 'Not provided'}</dd>
        <dt>Furnishing</dt><dd>${fields.furnishing || 'Not provided'}</dd>
        <dt>Resident host</dt><dd>${fields.isLiveInRoom ? 'Yes' : 'No'}</dd>
        <dt>Eligibility</dt><dd>${fields.preferredGender || 'Not provided'}</dd>
        <dt>Amenities</dt><dd>${(fields.amenities || []).join(', ') || 'Not provided'}</dd>
        <dt>House rules</dt><dd>${(fields.houseRules || []).join(', ') || 'Not provided'}</dd>
        <dt>Screening</dt><dd>${(fields.screeningQuestions || []).join(', ') || 'Not provided'}</dd>
      </dl>
      <label for="listing-review-note">Changes requested</label>
      <textarea class="in" id="listing-review-note" data-f="listingReviewNote" maxlength="2000" placeholder="Explain what the host should change"></textarea>
      <p class="listing-review-description">${fields.description || 'No description'}</p>
      <div class="listing-review-photos">${(fields.images || []).map((url: string) => `<a href="${url}" target="_blank" rel="noopener"><img src="${url}" loading="lazy" alt="Open listing photo"></a>`).join('')}</div>
    ` : '';
    const listingReports = reportsList.filter((r) => r.targetId === l.id);
    const bodyHtml = `
      <h3 style="font-size:19px;line-height:1.3;margin-bottom:10px">${l.title}</h3>
      ${bd(l.status)}
      <dl class="dl">
        <dt>Owner</dt><dd><a href="#" data-i="u:${l.ownerId}" style="color:var(--brandt);font-weight:600">${l.ownerName}</a></dd>
        <dt>Locality</dt><dd>${l.locality}</dd>
        <dt>Rent</dt><dd>${fmt(l.rent)}</dd>
        <dt>Posted</dt><dd>${l.posted}</dd>
        <dt>Reports</dt><dd>${l.reportsCount || 'None'}</dd>
      </dl>
      ${fieldsHtml}
      ${listingReports.length > 0
        ? '<h3 style="margin-bottom:6px">Reports</h3>' +
        listingReports
          .map(
            (r) =>
              `<div class="row" data-i="r:${r.id}" style="cursor:pointer"><div><b>${r.reason}</b><small>${r.when}</small></div>${bd(r.status)}</div>`
          )
          .join('')
        : ''
      }
    `;

    const reviewButtons = l.review?.version ? `
      <button class="btn pri" data-a="act" data-q="${l.id}" data-revision="${l.review.version}">Approve revision</button>
      <button class="btn gho" data-a="changes" data-q="${l.id}" data-revision="${l.review.version}">Request changes</button>` : '';
    const pauseButton = l.status === 'Active'
      ? `<button class="btn gho" data-a="flag" data-q="${l.id}">Pause listing</button>`
      : '';
    const removalButton = !['Closed', 'Deleted', 'Removed'].includes(l.status)
      ? `<button class="btn dg" data-a="rml" data-q="${l.id}">Close listing</button>`
      : '';
    const footerHtml = reviewButtons + pauseButton + removalButton;

    setDrawerBody(bodyHtml);
    setDrawerFooter(footerHtml);
    setIsDrawerOpen(true);
  };

  const inspectReport = (rid: string) => {
    const r = escapeDrawerData(reportsList.find((x) => x.id === rid));
    if (!r) return;
    rememberFocus();
    setDrawerTitle('Report');
    setChipsState(previous => ({ ...previous, oc: 'No action' }));
    setFormFields(previous => ({ ...previous, on: '' }));
    const isClosed = r.status === 'Resolved' || r.status === 'Dismissed';
    let targetName = 'Target';
    if (r.typeCode === 'u') {
      const u = escapeDrawerData(usersList.find((x) => x.id === r.targetId));
      targetName = u ? u.name : 'Reported User';
    } else {
      const l = escapeDrawerData(listingsList.find((x) => x.id === r.targetId));
      targetName = l ? l.title : 'Reported Listing';
    }

    const reporter = usersList.find((x) => x.id === r.reporterId);
    const reporterName = reporter ? escapeDrawerData(reporter.name) : 'Anonymous User';

    const bodyHtml = `
      <div style="display:flex;gap:8px;margin-bottom:12px">
        ${bd(r.status)}${bd(r.priority)}<span class="bd2 n">${r.targetType}</span>
      </div>
      <p style="font-size:16px;margin-bottom:6px"><b>“${r.reason}”</b></p>
      <dl class="dl">
        <dt>Target</dt><dd>${adminRole === 'Moderator'
        ? `<span style="color:var(--ink2);font-weight:600">${targetName} (${r.targetType} ID: ${r.targetId})</span>`
        : `<a href="#" data-i="${r.typeCode}:${r.targetId}" style="color:var(--brandt);font-weight:600">${targetName}</a>`}</dd>
        <dt>Reported by</dt><dd>${reporterName}</dd>
        <dt>When</dt><dd>${r.when}</dd>
      </dl>
      ${isClosed
        ? `<div class="em" style="padding:20px"><b>Closed</b>This report is ${r.status.toLowerCase()}.</div>`
        : `
            <div class="f">
              <label>Outcome</label>
              <div class="chs">
                ${['No action', ...(r.targetType === 'Person' ? ['Suspend user'] : r.targetType === 'Listing' ? ['Remove content'] : [])]
          .map(
            (oc) =>
              `<button class="chip" data-c="oc" data-v="${oc}" aria-pressed="${(chipsState.oc || 'No action') === oc}">${oc}</button>`
          )
          .join('')}
              </div>
            </div>
            <div class="f">
              <label for="report-note">Internal note</label>
              <textarea class="in" id="report-note" data-f="on" placeholder="Optional note for the moderation team"></textarea>
            </div>
          `
      }
    `;

    let footerHtml = '';
    if (!isClosed) {
      footerHtml = `
        ${r.status === 'Open' ? `<button class="btn gho" data-a="rv" data-q="${r.id}">Mark in review</button>` : ''}
        <button class="btn gho" data-a="dis" data-q="${r.id}">Dismiss</button>
        <button class="btn pri" data-a="res" data-q="${r.id}">Resolve</button>
      `;
    }

    setDrawerBody(bodyHtml);
    setDrawerFooter(footerHtml);
    setIsDrawerOpen(true);
  };

  const inspectVerification = (vid: string) => {
    const v = escapeDrawerData(verificationsList.find((x) => x.id === vid));
    if (!v) return;
    rememberFocus();
    setDrawerTitle('ID verification');
    const isPending = v.status.toLowerCase() === 'pending';

    const bodyHtml = `
      <div class="hd2">
        <div class="u">
          <i>${ini(v.userName)}</i>
          <div><b>${v.userName}</b><small>${v.userEmail}</small></div>
        </div>
      </div>
      <div style="margin-top:12px">${bd(v.status)}</div>
      <dl class="dl">
        <dt>Method</dt><dd>${v.docType === 'masked_aadhaar' ? 'Masked Aadhaar (Last 4 digits visible)' : v.docType}</dd>
        <dt>Legal Name</dt><dd>${v.legalName}</dd>
        <dt>Submitted</dt><dd>${v.submitted}</dd>
      </dl>
      <div style="font-size:12px;color:var(--ink2);margin:10px 0 12px;line-height:1.45;background:var(--sunk);padding:10px 12px;border-radius:8px">
        <b>What is Masked Aadhaar?</b> Under UIDAI privacy regulations, the first 8 digits are masked (XXXX XXXX 1234) for security. Verify that the <b>photo</b> and <b>Full Legal Name (${v.legalName})</b> on the document match the applicant.
      </div>
      <div style="margin:12px 0 6px"><b style="font-size:13.5px;color:var(--ink)">Uploaded ID Document:</b></div>
      ${v.documentPath
        ? `
            <div id="doc-preview-container" style="margin:8px 0 16px">
              <button class="btn pri" data-preview-doc="${v.id}" style="width:100%;height:42px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:13.5px;cursor:pointer">
                <svg class="i" style="width:18px;height:18px" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                View uploaded document
              </button>
            </div>
          `
        : '<div style="color:var(--err);margin:8px 0;font-size:13px">No private document path recorded; resubmission required</div>'
      }
      <h3 style="margin-bottom:4px">Automatic checks</h3>
      <div class="ck"><i>✓</i>Declared name supplied by the user</div>
      <div class="ck"><i>✓</i>File format and 5MB size limit enforced</div>
      <div class="ck"><i>✓</i>Review the recorded consent before approval</div>
      ${isPending
        ? `
            <div class="f" style="margin-top:16px">
              <label>If rejecting, select reason</label>
              <div class="chs">
                ${['Name mismatch', 'Unclear document', 'Suspected fake', 'Other']
          .map(
            (rj) =>
              `<button class="chip" data-c="rj" data-v="${rj}" aria-pressed="${(chipsState.rj || 'Name mismatch') === rj}">${rj}</button>`
          )
          .join('')}
              </div>
            </div>
          `
        : ''
      }
    `;

    let footerHtml = '';
    if (isPending) {
      footerHtml = `
        <button class="btn gho" data-a="vrej" data-q="${v.userId}">Reject</button>
        <button class="btn pri" data-a="vok" data-q="${v.userId}">Approve</button>
      `;
    }

    setDrawerBody(bodyHtml);
    setDrawerFooter(footerHtml);
    setIsDrawerOpen(true);
  };

  // Sparkline generator
  const renderSparkline = () => {
    // Generate counts for last 14 days
    const days = 14;
    const counts = new Array(days).fill(0);
    const now = new Date();
    usersList.forEach((u) => {
      if (!u.rawCreatedAt) return;
      const t = u.rawCreatedAt.toDate ? u.rawCreatedAt.toDate() : new Date(u.rawCreatedAt);
      const diff = Math.floor((now.getTime() - t.getTime()) / (1000 * 60 * 60 * 24));
      if (diff >= 0 && diff < days) {
        counts[days - 1 - diff]++;
      }
    });

    // Zero activity is real data; do not manufacture a growth curve.

    const max = Math.max(...counts, 1);
    const points = counts
      .map((v, i) => `${(i * (300 / (counts.length - 1))).toFixed(1)},${(70 - (v / max) * 60).toFixed(1)}`)
      .join(' ');

    return `
      <svg viewBox="0 0 300 80" style="width:100%;height:90px">
        <defs>
          <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#f0541e" stop-opacity=".28"/>
            <stop offset="1" stop-color="#f0541e" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <polygon points="0,80 ${points} 300,80" fill="url(#sg)"/>
        <polyline points="${points}" fill="none" stroke="#f0541e" stroke-width="2.500" stroke-linejoin="round" stroke-linecap="round"/>
      </svg>
    `;
  };

  const clickHandlerRef = useRef<(e: MouseEvent) => void>(() => { });
  clickHandlerRef.current = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    const el = target.closest(
      '[data-preview-doc],[data-i],[data-n],[data-fl],[data-c],[data-b],[data-a],[data-x],[data-cf],[data-m]'
    ) as HTMLElement;
    if (!el) return;
    const d = el.dataset;

    if (d.previewDoc) {
      const record = verificationsList.find((item) => item.id === d.previewDoc);
      if (!record?.documentPath) { showToast('No private document is available.'); return; }
      const container = document.getElementById('doc-preview-container');
      if (!container) return;
      const loadingBox = document.createElement('div');
      loadingBox.style.cssText = 'padding:14px;text-align:center;color:var(--ink2);font-size:13px;background:var(--sf);border-radius:8px';
      loadingBox.textContent = 'Loading private document...';
      container.replaceChildren(loadingBox);
      const version = ++previewVersion.current;
      const isCurrent = () => version === previewVersion.current && container.isConnected;
      getVerificationDocumentBlobBackend(record.documentPath).then((blob) => {
        if (!isCurrent()) return;
        if (privatePreviewUrlRef.current) URL.revokeObjectURL(privatePreviewUrlRef.current);
        const url = URL.createObjectURL(blob);
        privatePreviewUrlRef.current = url;
        const isPdf = blob.type === 'application/pdf';
        const box = document.createElement('div');
        box.style.cssText = isPdf ? '' : 'text-align:center;background:var(--sunk);padding:8px;border-radius:10px;border:1px solid var(--line)';
        if (isPdf) {
          const frame = document.createElement('iframe');
          frame.src = url;
          frame.title = 'Identity document preview';
          frame.style.cssText = 'width:100%;height:380px;border:1px solid var(--line);border-radius:10px';
          box.appendChild(frame);
        } else {
          const img = document.createElement('img');
          img.alt = 'Identity document submitted for review';
          img.src = url;
          img.style.cssText = 'max-width:100%;max-height:360px;object-fit:contain;border-radius:6px;display:block;margin:0 auto';
          const linkWrap = document.createElement('div');
          linkWrap.style.marginTop = '8px';
          const link = document.createElement('a');
          link.href = url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.style.cssText = 'font-size:12.5px;color:var(--brand);font-weight:600';
          link.textContent = 'Open full size in new tab ↗';
          linkWrap.appendChild(link);
          box.append(img, linkWrap);
        }
        container.replaceChildren(box);
      }).catch((error: any) => {
        if (!isCurrent()) return;
        const msg = toUserFriendlyError(error, 'Could not load private document.', 'admin:kycPreview');
        showToast(msg);
        const errBox = document.createElement('div');
        errBox.style.cssText = 'color:var(--err);font-size:13px;padding:8px';
        errBox.textContent = 'Could not load document: ' + msg;
        container.replaceChildren(errBox, el);
      });
      return;
    }
    // Modal Confirmation Cancel / OK
    if (d.cf) {
      const action = cfmActionRef.current;
      closeConfirmModal();
      if (d.cf === 'ok') action?.();
      return;
    }

    // Open inspection drawer
    if (d.i) {
      e.preventDefault();
      clearPrivatePreview();
      const parts = d.i.split(':');
      const type = parts[0];
      const id = parts[1];
      if (type === 'u') inspectUser(id);
      else if (type === 'l') inspectListing(id);
      else if (type === 'r') inspectReport(id);
      else if (type === 'v') inspectVerification(id);
    } else if (d.x) {
      closeDrawer();
    } else if (d.m) {
      setIsMobileMenuOpen((prev) => !prev);
    } else if (d.n) {
      if (d.n === 'x') {
        navigate('/explore');
        return;
      }
      setNav(d.n);
      if (document.querySelector('#sd.o')) requestAnimationFrame(() => document.getElementById('main-content')?.focus({ preventScroll: true }));
      closeDrawer();
      setIsMobileMenuOpen(false);
      window.scrollTo(0, 0);
    } else if (d.fl) {
      setFilters((prev) => ({ ...prev, [d.fl!]: d.v! }));
    } else if (d.c) {
      setChipsState((prev) => ({ ...prev, [d.c!]: d.v! }));
      const grp = el.closest('.chs');
      if (grp) {
        grp.querySelectorAll('[data-c]').forEach((btn: Element) => {
          btn.setAttribute('aria-pressed', String(btn.getAttribute('data-v') === d.v));
        });
      }
    } else if (d.a) {
      // Moderator Actions on Target Entities
      const qId = d.q!;
      const action = d.a;

      if (action === 'susp') {
        const u = escapeDrawerData(usersList.find((x) => x.id === qId));
        openConfirmation(
          `Suspend ${u?.name || 'User'}?`,
          'They will not be able to message, book, or post listings while suspended. You can reinstate them at any time.',
          'Suspend',
          false,
          async () => {
            try {
              await adminUpdateUserStatusBackend(qId, 'suspended');
              showToast('User suspended');
              loadAdminData();
              closeDrawer();
            } catch (err: any) {
              showToast(toUserFriendlyError(err, 'Could not suspend user.', 'admin:suspend'));
            }
          }
        );
      } else if (action === 'ban') {
        const u = escapeDrawerData(usersList.find((x) => x.id === qId));
        openConfirmation(
          `Ban ${u?.name || 'User'}?`,
          'They will permanently lose access to NestMate. Their active listings will be paused and removed from search.',
          'Ban user',
          true,
          async () => {
            try {
              await adminUpdateUserStatusBackend(qId, 'banned');
              showToast('User banned');
              loadAdminData();
              closeDrawer();
            } catch (err: any) {
              showToast(toUserFriendlyError(err, 'Could not ban user.', 'admin:ban'));
            }
          }
        );
      } else if (action === 'rein') {
        adminUpdateUserStatusBackend(qId, 'active').then(() => {
          showToast('Access restored');
          loadAdminData();
          closeDrawer();
        }).catch((err: any) => {
          showToast(toUserFriendlyError(err, 'Could not restore access.', 'admin:reinstate'));
        });
      } else if (action === 'flag') {
        updateDoc(doc(db, 'listings', qId), { status: 'paused', updatedAt: serverTimestamp() }).then(() => {
          showToast('Listing paused for review');
          loadAdminData();
          closeDrawer();
        }).catch((err: any) => {
          showToast(toUserFriendlyError(err, 'Could not pause listing.', 'admin:flagListing'));
        });
      } else if (action === 'act' || action === 'changes') {
        if (!d.revision) return;
        const approve = action === 'act';
        const note = (formFields.listingReviewNote || '').trim();
        if (!approve && !note) {
          showToast('Explain what the host should change.');
          document.getElementById('listing-review-note')?.focus();
          return;
        }
        const button = target.closest('button');
        if (button?.disabled) return;
        if (button) button.disabled = true;
        adminVerifyListingBackend(qId, approve, approve ? 'Listing content approved' : note, d.revision)
          .then(() => {
            showToast(approve ? 'Listing revision approved' : 'Changes requested');
            void loadAdminData();
            closeDrawer();
          })
          .catch((error: Error) => showToast(toUserFriendlyError(error, 'Could not review the listing revision.', 'admin:reviewListing')))
          .finally(() => { if (button) button.disabled = false; });
      } else if (action === 'rml') {
        openConfirmation(
          'Close this listing?',
          'The listing will stop appearing in discovery.',
          'Close listing',
          true,
          async () => {
            try {
              await updateDoc(doc(db, 'listings', qId), { status: 'closed', updatedAt: serverTimestamp() });
              showToast('Listing closed');
              loadAdminData();
              closeDrawer();
            } catch (err: any) {
              showToast(toUserFriendlyError(err, 'Could not update listing.', 'admin:closeListing'));
            }
          }
        );
      } else if (action === 'rv') {
        adminResolveReportBackend(qId, 'under_review').then(() => {
          showToast('Report marked in review');
          loadAdminData();
          closeDrawer();
        }).catch((err: any) => {
          showToast(toUserFriendlyError(err, 'Could not update report.', 'admin:reviewReport'));
        });
      } else if (action === 'dis') {
        adminResolveReportBackend(qId, 'dismissed').then(() => {
          showToast('Report dismissed');
          loadAdminData();
          closeDrawer();
        }).catch((err: any) => {
          showToast(toUserFriendlyError(err, 'Could not dismiss report.', 'admin:dismissReport'));
        });
      } else if (action === 'res') {
        const oc = chipsState.oc || 'No action';
        (async () => {
          // Apply the sanction before final case resolution.
          const rep = reportsList.find((r) => r.id === qId);
          if (rep?.targetType === 'Person' && oc === 'Suspend user' && rep.targetId) {
            await adminUpdateUserStatusBackend(rep.targetId, 'suspended');
          } else if (rep?.targetType === 'Listing' && oc === 'Remove content' && rep.targetId) {
            await updateDoc(doc(db, 'listings', rep.targetId), { status: 'closed', updatedAt: serverTimestamp() });
          }
          await adminResolveReportBackend(qId, 'resolved', oc, formFields.on?.trim());
          showToast(`Report resolved: ${oc}`);
          loadAdminData();
          closeDrawer();
        })().catch(() => showToast('Report action failed. Case was not marked resolved.'));
      } else if (action === 'vok') {
        adminApproveVerificationBackend(
          qId,
          user ? user.email || 'admin' : 'admin',
          'Manual verification approved by safety admin',
          verificationsList.find(v => v.id === qId)?.documentPath
        ).then(() => {
          showToast('ID verified and approved');
          loadAdminData();
          closeDrawer();
        }).catch((err: any) => {
          showToast(toUserFriendlyError(err, 'Could not approve verification.', 'admin:approveKyc'));
        });
      } else if (action === 'vrej') {
        const reason = chipsState.rj || 'Name mismatch';
        openConfirmation(
          'Reject this verification?',
          `The user will be told: “${escapeDrawerData(reason)}”. They will be prompted to submit a compliant document.`,
          'Reject',
          true,
          async () => {
            try {
              await adminRejectVerificationBackend(
                qId,
                user ? user.email || 'admin' : 'admin',
                reason, verificationsList.find(v => v.id === qId)?.documentPath
              );
              showToast('Verification rejected');
              loadAdminData();
              closeDrawer();
            } catch (err: any) {
              showToast(toUserFriendlyError(err, 'Could not reject verification.', 'admin:rejectKyc'));
            }
          }
        );
      }
    } else if (d.b) {
      // Broadcast and Admin Settings Button actions
      const b = d.b;
      if (b === 'rev') {
        if (!BROADCAST_DELIVERY_AVAILABLE) { showToast('Broadcast delivery is temporarily unavailable.'); return; }
        const t = (formFields.bt || '').trim();
        const m = (formFields.bm || '').trim();
        const errs: { [key: string]: string } = {};
        if (!t) errs.bt = 'Add a title';
        else if (t.length > 60) errs.bt = 'Keep the title under 60 characters';
        if (m.length < 10) errs.bm = 'Write at least 10 characters';
        else if (m.length > 240) errs.bm = 'Keep it under 240 characters';

        if (Object.keys(errs).length > 0) {
          setFormErrors(errs);
          return;
        }
        setFormErrors({});
        const audience = chipsState.au || 'All users';
        if (!['All users', 'Seekers', 'Owners'].includes(audience)) { showToast('Choose a supported audience.'); return; }
        const pendingBroadcastKey = 'nestmate-pending-broadcast-' + user?.uid;
        const broadcastBody = JSON.stringify([t, m, audience]);
        let broadcastRequestId = crypto.randomUUID();
        try {
          const pending = JSON.parse(sessionStorage.getItem(pendingBroadcastKey) || 'null');
          if (pending?.body === broadcastBody && typeof pending.id === 'string') broadcastRequestId = pending.id;
          sessionStorage.setItem(pendingBroadcastKey, JSON.stringify({ body: broadcastBody, id: broadcastRequestId }));
        } catch { /* The service remains idempotent for this confirmation if session storage is unavailable. */ }


        openConfirmation(
          'Review broadcast',
          `Goes to <b>${escapeDrawerData(audience)}</b>. This will dispatch an in-app notification to all matching active accounts.`,
          'Send now',
          false,
          async () => {
            try {
              await queueBroadcastBackend({
                requestId: broadcastRequestId,
                title: t,
                description: m,
                target: audience === 'Seekers' ? 'seekers' : audience === 'Owners' ? 'owners' : 'all',
              });
              showToast('Broadcast queued. Delivery progress appears in history.');
              try { if (JSON.parse(sessionStorage.getItem(pendingBroadcastKey) || 'null')?.id === broadcastRequestId) sessionStorage.removeItem(pendingBroadcastKey); } catch { /* Storage is optional. */ }
              setFormFields((prev) => prev.bt === t && prev.bm === m ? ({ ...prev, bt: '', bm: '' }) : prev);
              loadAdminData();
            } catch (e) {
              console.warn('Broadcast send error:', e);
              showToast('Broadcast could not be saved.');
            }
          }
        );
      } else if (b === 'add') {
        if (adminRole !== 'Admin') {
          showToast('Only full Administrators can invite new staff');
          return;
        }
        const em = (formFields.ae || '').trim();
        if (!/^\S+@\S+\.\S+$/.test(em)) {
          setFormErrors({ ae: em ? 'That email does not look right' : 'Email is required' });
          return;
        }
        setFormErrors({});
        const newRole = (chipsState.rl || 'Moderator').toLowerCase() === 'admin' ? 'admin' : 'moderator';
        const key = adminEmailKey(em);
        const existingAdmin = adminsList.find((a) => a.id === key);

        manageStaffV2({
          email: key,
          role: newRole,
          active: true,
          note: 'Staff access granted via Admin portal',
          expectedRevision: typeof existingAdmin?.revision === 'number' ? existingAdmin.revision : 0,
        })
          .then(() => {
            showToast(`Staff access granted to ${em}`);
            setFormFields((prev) => ({ ...prev, ae: '' }));
            loadAdminData();
          })
          .catch((e: any) => {
            showToast(toUserFriendlyError(e, 'Could not grant admin access. Superadmin permissions are required.', 'admin:addStaff'));
          });
      }
    }
  };

  // Click delegation handler matching supplied HTML interaction structure
  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => clickHandlerRef.current(e);
    document.addEventListener('click', handleGlobalClick);
    return () => {
      document.removeEventListener('click', handleGlobalClick);
    };
  }, []);

  // Input event handler
  useEffect(() => {
    const handleInput = (e: Event) => {
      const target = e.target as HTMLInputElement | HTMLTextAreaElement;
      if (target.dataset.q) {
        const k = target.dataset.q;
        setSearchQueries((prev) => ({ ...prev, [k]: target.value }));
      } else if (target.dataset.f) {
        const fKey = target.dataset.f;
        setFormFields((prev) => ({ ...prev, [fKey]: target.value }));
        setFormErrors((prev) => {
          const next = { ...prev };
          delete next[fKey];
          return next;
        });
      }
    };

    document.addEventListener('input', handleInput);
    return () => {
      document.removeEventListener('input', handleInput);
    };
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const desktop = window.matchMedia('(min-width: 861px)');
    const closeOnResize = () => { if (desktop.matches) setIsMobileMenuOpen(false); };
    desktop.addEventListener('change', closeOnResize);
    return () => desktop.removeEventListener('change', closeOnResize);
  }, [isMobileMenuOpen]);

  useEffect(() => {
    if (!isMobileMenuOpen && !isDrawerOpen && !cfmOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [isMobileMenuOpen, isDrawerOpen, cfmOpen]);

  useEffect(() => {
    const selector = cfmOpen ? '#cfo [data-cf="no"]' : isDrawerOpen ? '#drw .x' : isMobileMenuOpen ? '#sd .menu-close' : '';
    if (selector) document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }, [isMobileMenuOpen, isDrawerOpen, cfmOpen]);

  // Keyboard escape & modal focus trapping
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => { });
  keyHandlerRef.current = (e: KeyboardEvent) => {
    const activeModal = (document.querySelector('#cfo.o') || document.querySelector('#drw.o') || document.querySelector('#sd.o')) as HTMLElement | null;
    if (activeModal && e.key === 'Tab') {
      const focusables = Array.from(activeModal.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(
        (node) => node.offsetParent !== null || node === document.activeElement
      );
      if (focusables.length > 0) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || !activeModal.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !activeModal.contains(document.activeElement))) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    if (e.key === 'Escape') {
      if (cfmOpen) closeConfirmModal();
      else if (isDrawerOpen) closeDrawer();
      else if (isMobileMenuOpen) { setIsMobileMenuOpen(false); document.querySelector<HTMLElement>('.nm-admin-root .mb')?.focus(); }
    }
  };
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => keyHandlerRef.current(e);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // -------------------------------------------------------------
  // RENDERING SECTIONS
  // -------------------------------------------------------------

  // Unauthenticated Gate Screen
  if (checkingAuth) {
    return (
      <main id="main-content" tabIndex={-1} className="nm-admin-root" style={{ display: 'grid', placeItems: 'center', height: '100vh' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="lg" style={{ justifyContent: 'center', fontSize: '24px', marginBottom: '14px' }}>
            <i>
              <svg viewBox="0 0 24 24">
                <path d="M12 2.500 2.500 11H5v9h5.500v-6h3v6H19v-9h2.500z" />
              </svg>
            </i>
            NestMate<em>Admin</em>
          </div>
          <p style={{ color: 'var(--ink2)' }}>Verifying administrative permissions...</p>
        </div>
      </main>
    );
  }

  const activeUser = user;

  if (!activeUser) {
    return (
      <main id="main-content" tabIndex={-1} className="nm-admin-root" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', padding: '24px' }}>
        <div className="cd" style={{ maxWidth: '440px', width: '100%', padding: '32px' }}>
          <div className="lg" style={{ padding: '0 0 16px 0', fontSize: '22px' }}>
            <i>
              <svg viewBox="0 0 24 24">
                <path d="M12 2.500 2.500 11H5v9h5.500v-6h3v6H19v-9h2.500z" />
              </svg>
            </i>
            NestMate<em>Admin</em>
          </div>
          <h1 style={{ fontSize: '20px', marginBottom: '8px' }}>Administrator sign-in</h1>
          <p className="s" style={{ marginBottom: '20px' }}>
            Direct access to the NestMate Management Console requires authenticated administrator credentials.
          </p>

          {loginError && (
            <div role="alert" style={{ background: '#fde8e5', color: '#b42318', padding: '10px 14px', borderRadius: '10px', fontSize: '13.5px', marginBottom: '16px' }}>
              {loginError}
            </div>
          )}

          <form onSubmit={handleEmailPasswordLogin}>
            <div className="f">
              <label htmlFor="staff-email">Admin email</label>
              <input
                className="in"
                type="email"
                id="staff-email"
                autoComplete="username"
                placeholder="admin@nestmate.app"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                required
              />
            </div>
            <div className="f" style={{ marginBottom: '20px' }}>
              <label htmlFor="staff-password">Password</label>
              <input
                id="staff-password"
                className="in"
                type="password"
                placeholder="••••••••••••"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
              />
            </div>
            <button className="btn pri" type="submit" disabled={isLoggingIn} style={{ width: '100%', height: '46px' }}>
              {isLoggingIn ? 'Authenticating...' : 'Sign In to Console'}
            </button>
          </form>

          <div style={{ textAlign: 'center', margin: '16px 0 12px', color: 'var(--ink2)', fontSize: '13px' }}>or continue with</div>

          <button
            className="btn gho"
            onClick={handleGoogleLogin}
            disabled={isLoggingIn}
            style={{ width: '100%', height: '44px', display: 'flex', gap: '10px' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            Sign in with Google
          </button>

          <div style={{ borderTop: '1px solid var(--line)', marginTop: '24px', paddingTop: '16px', textAlign: 'center' }}>
            <button className="bk" onClick={() => navigate('/explore')} style={{ justifyContent: 'center', border: 0, padding: '4px' }}>
              ← Return to NestMate
            </button>
          </div>
        </div>
      </main>
    );
  }

  // Access Denied Screen (403 Forbidden)
  if (!isAdmin) {
    return (
      <main id="main-content" tabIndex={-1} className="nm-admin-root" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', padding: '24px' }}>
        <div className="cd" style={{ maxWidth: '440px', width: '100%', textAlign: 'center', padding: '36px 28px' }}>
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '20px',
              background: '#fde8e5',
              color: '#b42318',
              margin: '0 auto 18px',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <svg className="i" style={{ width: '32px', height: '32px' }} viewBox="0 0 24 24">
              <path d="M12 9v4m0 4h.01M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9 9-4.03 9-9-4.03-9-9-9z" />
            </svg>
          </div>
          <h2 style={{ fontSize: '22px', marginBottom: '8px' }}>Access Denied (403)</h2>
          <p className="s" style={{ marginBottom: '14px' }}>
            The account <b>{activeUser?.email}</b> is not authorized to access the NestMate Administration Console.
          </p>
          <div style={{ background: 'var(--sunk)', padding: '12px', borderRadius: '12px', fontSize: '13px', color: 'var(--ink2)', marginBottom: '22px' }}>
            Contact the system owner if you believe you should have moderator or administrator privileges.
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button className="btn gho" onClick={() => void logout()} style={{ flex: 1 }}>
              Sign Out
            </button>
            <button className="btn pri" onClick={() => navigate('/explore')} style={{ flex: 1 }}>
              Back to App
            </button>
          </div>
        </div>
      </main>
    );
  }

  // Counters
  const openReportsCount = reportsList.filter((r) => r.status === 'Open').length;
  const pendingVerifsCount = verificationsList.filter((v) => v.status.toLowerCase() === 'pending').length;
  const activeUsersCount = usersList.filter((u) => u.status === 'Active').length;
  const activeListingsCount = listingsList.filter((l) => l.status === 'Active').length;

  // View Title
  const viewTitles: { [key: string]: string } = {
    dash: 'Dashboard',
    reports: 'Reports',
    support: 'Support tickets',
    verif: 'Verifications',
    users: 'Users',
    listings: 'Listings',
    market: 'Marketplace',
    notif: 'Notifications',
    settings: 'Settings',
  };

  // ----------------- SUB-VIEWS -----------------

  const renderDashboardView = () => {
    const topReports = reportsList
      .filter((r) => r.status === 'Open')
      .sort((a, b) => (a.priority === 'High' ? 0 : 1) - (b.priority === 'High' ? 0 : 1))
      .slice(0, 3);
    const topVerifs = verificationsList.filter((v) => v.status.toLowerCase() === 'pending').slice(0, 3);
    const topPendingListings = listingsList.filter((l) => l.review?.version).slice(0, 3);

    return (
      <>
        <div className="kp">
          <button className="k hot" data-n="reports">
            <small>Open reports</small>
            <b>{openReportsCount}</b>
            <span>Review these first</span>
          </button>
          <button className="k hot" data-n="verif">
            <small>Pending verifications</small>
            <b>{pendingVerifsCount}</b>
            <span>Waiting for a decision</span>
          </button>
          <button className="k" data-n="users">
            <small>Active users</small>
            <b>{activeUsersCount}</b>
            <span>of {usersList.length} accounts</span>
          </button>
          <button className="k" data-n="listings">
            <small>Active listings</small>
            <b>{activeListingsCount}</b>
            <span>of {listingsList.length} total</span>
          </button>
        </div>

        <div className="g2">
          <div>
            <div className="cd">
              <h2>Needs your attention</h2>
              <div className="s">Open reports and pending reviews from the loaded records.</div>
              {topReports.length > 0 || topVerifs.length > 0 || topPendingListings.length > 0 ? (
                <>
                  {topReports.map((r) => (
                    <div className="row" key={r.id} data-i={`r:${r.id}`} style={{ cursor: 'pointer' }}>
                      <div>
                        <b>{r.reason}</b>
                        <small>
                          {r.targetType} report · {r.when}
                        </small>
                      </div>
                      <div dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(bd(r.priority)) }} />
                      <button className="btn gho" data-i={`r:${r.id}`}>
                        Review
                      </button>
                    </div>
                  ))}
                  {topVerifs.map((v) => (
                    <div className="row" key={v.id} data-i={`v:${v.id}`} style={{ cursor: 'pointer' }}>
                      <div>
                        <b>ID verification: {v.userName}</b>
                        <small>
                          {v.docType} · submitted {v.submitted}
                        </small>
                      </div>
                      <button className="btn gho" data-i={`v:${v.id}`}>
                        Review
                      </button>
                    </div>
                  ))}
                  {topPendingListings.map((l) => (
                    <div className="row" key={l.id} data-i={`l:${l.id}`} style={{ cursor: 'pointer' }}>
                      <div>
                        <b>Listing review: {l.title}</b>
                        <small>
                          {l.ownerName} · {l.locality}
                        </small>
                      </div>
                      <button className="btn gho" data-i={`l:${l.id}`}>
                        Review
                      </button>
                    </div>
                  ))}
                </>
              ) : (
                <div className="em">
                  <b>All clear</b>
                  No open moderation tasks.
                </div>
              )}
            </div>
          </div>

          <div>
            <div className="cd">
              <h2>Sign-ups, last 14 days</h2>
              <div className="s">New accounts created per day</div>
              <div dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(renderSparkline()) }} />
            </div>

            <div className="cd">
              <h2>Recent activity</h2>
              <div className="s" style={{ marginBottom: '6px' }}>
                Recent registrations in the loaded accounts
              </div>
              {usersList.slice(0, 4).map((u, idx) => (
                <div className="row" key={idx}>
                  <div>{u.name} joined as {u.role.toLowerCase()}</div>
                  <small>{u.joined}</small>
                </div>
              ))}
            </div>
          </div>
        </div>
      </>
    );
  };

  const renderUsersView = () => {
    const q = (searchQueries.u || '').toLowerCase();
    const f = filters.u || 'All';
    const filtered = usersList.filter((u) => {
      if (f !== 'All' && u.status !== f) return false;
      if (q && !(u.name + ' ' + u.email).toLowerCase().includes(q)) return false;
      return true;
    });

    return (
      <>
        <div className="tl">
          <div className="sr">
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>')) }} />
            <input
              placeholder="Search name or email"
              value={searchQueries.u}
              onChange={(e) => setSearchQueries((prev) => ({ ...prev, u: e.target.value }))}
              aria-label="Search"
            />
          </div>
          <div className="chs">
            {['All', 'Active', 'Suspended', 'Banned'].map((x) => (
              <button key={x} className="chip" data-fl="u" data-v={x} aria-pressed={f === x}>
                {x}
              </button>
            ))}
          </div>
        </div>

        {filtered.length > 0 ? (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Status</th>
                  <th>Role</th>
                  <th>ID</th>
                  <th>Joined</th>
                  <th>Reports</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => (
                  <tr
                    key={u.id}
                    data-i={`u:${u.id}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`Inspect ${u.name}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        inspectUser(u.id);
                      }
                    }}
                  >
                    <td>
                      <div className="u">
                        <i>{ini(u.name)}</i>
                        <div>
                          <b>{u.name}</b>
                          <small>{u.email}</small>
                        </div>
                      </div>
                    </td>
                    <td dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(bd(u.status)) }} />
                    <td>{u.role}</td>
                    <td>
                      {u.isVerified ? (
                        <span style={{ color: 'var(--ok)', fontWeight: 600 }}>✓ Verified</span>
                      ) : (
                        <span style={{ color: 'var(--ink2)' }}>Not yet</span>
                      )}
                    </td>
                    <td>{u.joined}</td>
                    <td>{u.reportsCount || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="em">
            <b>Nothing here</b>
            No users match your search or filter.
          </div>
        )}
      </>
    );
  };

  const renderListingsView = () => {
    const q = (searchQueries.l || '').toLowerCase();
    const f = filters.l || 'All';
    const filtered = listingsList.filter((l) => {
      if (f === 'Awaiting review' ? !l.review?.version : f !== 'All' && l.status !== f) return false;
      if (q && !(l.title + ' ' + l.locality + ' ' + l.ownerName).toLowerCase().includes(q)) return false;
      return true;
    });

    return (
      <>
        <div className="tl">
          <div className="sr">
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>')) }} />
            <input
              placeholder="Search title, locality or owner"
              value={searchQueries.l}
              onChange={(e) => setSearchQueries((prev) => ({ ...prev, l: e.target.value }))}
              aria-label="Search"
            />
          </div>
          <div className="chs">
            {['All', 'Active', 'Awaiting review', 'Paused', 'Filled', 'Closed', 'Flagged'].map((x) => (
              <button key={x} className="chip" data-fl="l" data-v={x} aria-pressed={f === x}>
                {x}
              </button>
            ))}
          </div>
        </div>

        {filtered.length > 0 ? (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>Listing</th>
                  <th>Status</th>
                  <th>Rent</th>
                  <th>Owner</th>
                  <th>Locality</th>
                  <th>Reports</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((l) => (
                  <tr key={l.id} data-i={`l:${l.id}`}>
                    <td>
                      <button type="button" className="listing-inspect" data-i={`l:${l.id}`}>{l.title}</button>
                      <div style={{ color: 'var(--ink2)', fontSize: '13px' }}>{l.locality}</div>
                    </td>
                    <td>
                      <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(bd(l.status)) }} />
                      {l.review?.version && <small className="listing-review-status">Awaiting review</small>}
                    </td>
                    <td>{fmt(l.rent)}</td>
                    <td>{l.ownerName}</td>
                    <td>{l.locality}</td>
                    <td>{l.reportsCount || '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="em">
            <b>Nothing here</b>
            No listings match your search or filter.
          </div>
        )}
      </>
    );
  };

  const renderReportsView = () => {
    const q = (searchQueries.r || '').toLowerCase();
    const f = filters.r || 'All';
    const filtered = reportsList.filter((r) => {
      if (f !== 'All' && r.status !== f) return false;
      if (q && !r.reason.toLowerCase().includes(q)) return false;
      return true;
    });

    return (
      <>
        <div className="tl">
          <div className="sr">
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>')) }} />
            <input
              placeholder="Search reports"
              value={searchQueries.r}
              onChange={(e) => setSearchQueries((prev) => ({ ...prev, r: e.target.value }))}
              aria-label="Search"
            />
          </div>
          <div className="chs">
            {['All', 'Open', 'In review', 'Resolved', 'Dismissed'].map((x) => (
              <button key={x} className="chip" data-fl="r" data-v={x} aria-pressed={f === x}>
                {x}
              </button>
            ))}
          </div>
        </div>

        {filtered.length > 0 ? (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>Report</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Target Type</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr
                    key={r.id}
                    data-i={`r:${r.id}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`Inspect report: ${r.reason}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        inspectReport(r.id);
                      }
                    }}
                  >
                    <td>
                      <b>{r.reason}</b>
                      <div style={{ color: 'var(--ink2)', fontSize: '13px' }}>
                        {r.targetType} report · {r.when}
                      </div>
                    </td>
                    <td dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(bd(r.status)) }} />
                    <td dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(bd(r.priority)) }} />
                    <td>{r.targetType}</td>
                    <td>{r.when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="em">
            <b>Nothing here</b>
            No reports match your criteria.
          </div>
        )}
      </>
    );
  };

  const renderVerificationsView = () => {
    const q = (searchQueries.v || '').toLowerCase();
    const f = filters.v || 'All';
    const filtered = verificationsList.filter((v) => {
      if (f !== 'All' && v.status !== f) return false;
      if (q && !(v.userName + ' ' + v.userEmail).toLowerCase().includes(q)) return false;
      return true;
    });

    return (
      <>
        <div className="tl">
          <div className="sr">
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>')) }} />
            <input
              placeholder="Search name or email"
              value={searchQueries.v}
              onChange={(e) => setSearchQueries((prev) => ({ ...prev, v: e.target.value }))}
              aria-label="Search"
            />
          </div>
          <div className="chs">
            {['All', 'Pending', 'Approved', 'Rejected'].map((x) => (
              <button key={x} className="chip" data-fl="v" data-v={x} aria-pressed={f === x}>
                {x}
              </button>
            ))}
          </div>
        </div>

        {filtered.length > 0 ? (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Status</th>
                  <th>Submitted</th>
                  <th>Document Type</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((v) => (
                  <tr
                    key={v.id}
                    data-i={`v:${v.id}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`Inspect verification for ${v.userName}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        inspectVerification(v.id);
                      }
                    }}
                  >
                    <td>
                      <div className="u">
                        <i>{ini(v.userName)}</i>
                        <div>
                          <b>{v.userName}</b>
                          <small>{v.userEmail}</small>
                        </div>
                      </div>
                    </td>
                    <td dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(bd(v.status)) }} />
                    <td>{v.submitted}</td>
                    <td>{v.docType}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="em">
            <b>Nothing here</b>
            No identity verifications match.
          </div>
        )}
      </>
    );
  };

  const renderMarketplaceView = () => {
    // Calculate real locality supply and seeker demand from loaded listings & users
    const localityCounts: { [key: string]: { label: string; count: number; rents: number[] } } = {};
    const localityDemand: { [key: string]: { label: string; count: number } } = {};

    const ensureBucket = (map: { [key: string]: any }, rawLoc: string, init: () => any) => {
      const trimmed = String(rawLoc || '').trim();
      if (!trimmed) return null;
      const key = trimmed.toLowerCase();
      if (!map[key]) map[key] = init();
      return map[key];
    };

    listingsList.forEach((l) => {
      if (l.status !== "Active") return;
      const b = ensureBucket(localityCounts, l.locality, () => ({ label: String(l.locality).trim(), count: 0, rents: [] }));
      if (!b) return;
      b.count++;
      if (l.rent > 0) b.rents.push(l.rent);
    });

    usersList.forEach((u) => {
      if (Array.isArray(u.preferredLocalities) && u.preferredLocalities.length > 0) {
        u.preferredLocalities.forEach((pl: string) => {
          const b = ensureBucket(localityDemand, pl, () => ({ label: String(pl).trim(), count: 0 }));
          if (b) b.count++;
        });
      }
    });

    const allLocKeys = Array.from(new Set([...Object.keys(localityCounts), ...Object.keys(localityDemand)]));
    const marketRows = allLocKeys
      .map((key) => {
        const supObj = localityCounts[key];
        const demObj = localityDemand[key];
        const supply = supObj?.count || 0;
        const demand = demObj?.count || 0;
        const rents = supObj?.rents ? [...supObj.rents].sort((a, b) => a - b) : [];
        const medianRent = rents.length > 0 ? rents[Math.floor(rents.length / 2)] : null;
        return {
          locality: supObj?.label || demObj?.label || key,
          supply,
          demand,
          medianRent,
          ratio: supply > 0 ? demand / supply : null,
        };
      })
      .sort((a, b) => (b.demand + b.supply) - (a.demand + a.supply))
      .slice(0, 10);

    const maxVal = Math.max(...marketRows.map((r) => Math.max(r.supply, r.demand)), 1);
    const topDemand = marketRows.filter(row => row.ratio !== null).sort((a, b) => Number(b.ratio) - Number(a.ratio))[0] || null;

    const healthCounts = {
      Active: listingsList.filter((l) => l.status === 'Active').length,
      'Pending verification': listingsList.filter((l) => l.status === 'Pending verification').length,
      Paused: listingsList.filter((l) => l.status === 'Paused').length,
      Filled: listingsList.filter((l) => l.status === 'Filled').length,
      Flagged: listingsList.filter((l) => l.status === 'Flagged').length,
    };

    return (
      <>
        <div className="g2b">
          <div className="cd">
            <h2>Highest demand per listing</h2>
            <div className="s">Where seekers outnumber places the most.</div>
            <b style={{ fontSize: '28px', letterSpacing: '-0.02em', color: 'var(--brand)' }}>
              {topDemand ? topDemand.locality : 'No data yet'}
            </b>
            <div style={{ color: 'var(--ink2)' }}>
              {topDemand
                ? (topDemand.supply > 0
                  ? `${topDemand.ratio?.toFixed(1)} seekers for every listing`
                  : `${topDemand.demand} seeker${topDemand.demand === 1 ? '' : 's'} searching · 0 listings`)
                : 'Load listings and seeker profiles to view demand ratios'}
            </div>
          </div>

          <div className="cd">
            <h2>Listing health</h2>
            <div className="s">Status of the loaded listings.</div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {(['Active', 'Paused', 'Filled', 'Flagged'] as const).map((st) => (
                <div key={st} style={{ flex: 1, minWidth: '80px' }}>
                  <b style={{ fontSize: '26px' }}>{healthCounts[st]}</b>
                  <div dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(bd(st)) }} />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="cd">
          <h2>Supply and demand by locality</h2>
          <div className="s">Listings (grey) against seekers searching (orange), with median rent.</div>
          {marketRows.length === 0 ? (
            <div className="em">No locality supply or demand records loaded yet.</div>
          ) : (
            marketRows.map((m) => (
              <div className="mr" key={m.locality}>
                <b>{m.locality}{m.supply === 0 && <small> · {m.demand} seeking, no active listings</small>}</b>
                <div>
                  <div className="bar2 s" style={{ marginBottom: '5px' }}>
                    <u style={{ width: `${(m.supply / maxVal) * 100}%` }}></u>
                  </div>
                  <div className="bar2">
                    <u style={{ width: `${(m.demand / maxVal) * 100}%` }}></u>
                  </div>
                </div>
                <span style={{ textAlign: 'right', color: 'var(--ink2)' }}>
                  {m.medianRent ? fmt(m.medianRent) : '—'}
                </span>
              </div>
            ))
          )}
        </div>
      </>
    );
  };

  const renderNotificationsView = () => {
    const audience = chipsState.au || 'All users';


    return (
      <div className="g2">
        <div className="cd">
          <h2>New broadcast</h2>
          <div className="s">Sends an in-app notification to the active audience you choose.</div>

          <div className={`f ${formErrors.bt ? 'e' : ''}`}>
            <label htmlFor="admin-broadcast-title">Title</label>
            <input
              id="admin-broadcast-title"
              className="in"
              type="text"
              placeholder="e.g. New feature: Compare applicants side by side"
              value={formFields.bt || ''}
              onChange={(e) => {
                const value = e.target.value;
                setFormFields((prev) => ({ ...prev, bt: value }));
                setFormErrors((prev) => { const next = { ...prev }; delete next.bt; return next; });
              }}
            />
            <div className="hp">Up to 60 characters.</div>
            <div className="er">{formErrors.bt}</div>
          </div>

          <div className={`f ${formErrors.bm ? 'e' : ''}`}>
            <label htmlFor="admin-broadcast-message">Message</label>
            <textarea
              id="admin-broadcast-message"
              className="in"
              placeholder="What do you want to inform verified members?"
              value={formFields.bm || ''}
              onChange={(e) => {
                const value = e.target.value;
                setFormFields((prev) => ({ ...prev, bm: value }));
                setFormErrors((prev) => { const next = { ...prev }; delete next.bm; return next; });
              }}
            ></textarea>
            <div className="hp">10 to 240 characters.</div>
            <div className="er">{formErrors.bm}</div>
          </div>

          <div className="f">
            <label>Audience</label>
            <div className="chs">
              {['All users', 'Seekers', 'Owners'].map((x) => (
                <button key={x} className="chip" data-c="au" data-v={x} aria-pressed={audience === x}>
                  {x}
                </button>
              ))}
            </div>
            <div className="hp">Actual delivery counts appear in the delivery history.</div>
          </div>

          <button className="btn pri" data-b="rev" disabled={!BROADCAST_DELIVERY_AVAILABLE}>
            {BROADCAST_DELIVERY_AVAILABLE ? 'Review broadcast' : 'Broadcast delivery unavailable'}
          </button>
        </div>

        <div className="cd">
          <h2>Delivery history</h2>
          <button className="ghb" onClick={() => void loadAdminData()}>Refresh delivery status</button>
          <div className="s">Previous administrative broadcasts.</div>
          {broadcastsList.length > 0 ? (
            broadcastsList.map((b) => (
              <div className="row" key={b.id}>
                <div>
                  <b>{b.title}</b>
                  <div>{b.status || 'Legacy record'} - {b.delivered === null ? 'Delivery unknown' : b.delivered + ' delivered'}</div>
                  {BROADCAST_DELIVERY_AVAILABLE && b.status === 'failed' && <button className="ghb" onClick={async () => { try { await queueBroadcastBackend({ action: 'retry', requestId: b.id }); showToast('Delivery retry queued.'); await loadAdminData(); } catch (error) { showToast(toUserFriendlyError(error, 'Could not queue delivery retry.', 'admin:retryBroadcast')); } }}>Retry delivery</button>}
                  <small>
                    {b.audience} · {b.date}
                  </small>
                </div>
              </div>
            ))
          ) : (
            <div className="em">
              <b>No broadcasts yet</b>
              Broadcast history will appear here.
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderSettingsView = () => {
    const selectedRole = chipsState.rl || 'Moderator';

    return (
      <>
        <div className="g2b">
          <div className="cd">
            <h2>Administrators</h2>
            <div className="s">Team members with management access to this console.</div>
            {adminsList.map((a) => (
              <div className="row" key={a.id}>
                <div className="u">
                  <i>{ini(a.name)}</i>
                  <div>
                    <b>{a.name}</b>
                    <small>{a.email}</small>
                  </div>
                </div>
                <span className="bd2 n">{a.role}</span>
              </div>
            ))}
          </div>

          <div className="cd">
            <h2>Add administrator</h2>
            <div className="s">Add a team member to manage reports and verifications.</div>

            <div className={`f ${formErrors.ae ? 'e' : ''}`}>
              <label htmlFor="admin-invite-email">Email</label>
              <input
                id="admin-invite-email"
                className="in"
                type="email"
                placeholder="name@nestmate.app"
                value={formFields.ae || ''}
                onChange={(e) => {
                  const value = e.target.value;
                  setFormFields((prev) => ({ ...prev, ae: value }));
                  setFormErrors((prev) => { const next = { ...prev }; delete next.ae; return next; });
                }}
              />
              <div className="er">{formErrors.ae}</div>
            </div>

            <div className="f">
              <label>Role</label>
              <div className="chs">
                {['Moderator', 'Admin'].map((x) => (
                  <button key={x} className="chip" data-c="rl" data-v={x} aria-pressed={selectedRole === x}>
                    {x}
                  </button>
                ))}
              </div>
              <div className="hp">
                {selectedRole === 'Admin'
                  ? 'Admins can manage settings, roles, and all moderation queues.'
                  : 'Moderators handle reports. Only administrators can review identity documents.'}
              </div>
            </div>

            <button className="btn pri" data-b="add">
              Grant Role
            </button>
          </div>
        </div>
      </>
    );
  };

  // -------------------------------------------------------------
  // MAIN RETURN
  // -------------------------------------------------------------

  return (
    <div className="nm-admin-root">
      {/* Sidebar Navigation */}
      {isMobileMenuOpen && <div className="menu-scrim" onClick={() => { setIsMobileMenuOpen(false); document.querySelector<HTMLElement>('.nm-admin-root .mb')?.focus(); }} />}
      <aside aria-label="Staff navigation" role={isMobileMenuOpen ? 'dialog' : undefined} aria-modal={isMobileMenuOpen || undefined} className={`sd ${isMobileMenuOpen ? 'o' : ''}`} id="sd">
        <div className="lg">
          <i>
            <svg viewBox="0 0 24 24">
              <path d="M12 2.500 2.500 11H5v9h5.500v-6h3v6H19v-9h2.500z" />
            </svg>
          </i>
          NestMate<em>Admin</em>
          {isMobileMenuOpen && <button type="button" className="menu-close" aria-label="Close navigation" onClick={() => { setIsMobileMenuOpen(false); document.querySelector<HTMLElement>('.nm-admin-root .mb')?.focus(); }}>&times;</button>}
        </div>

        {adminRole === "Admin" && <><div className="gl">Overview</div>
        <button className="nv" data-n="dash" aria-current={nav === 'dash'}>
          <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>')) }} />
          Dashboard
        </button></>}

        <div className="gl">Moderation</div>
        <button className="nv" data-n="reports" aria-current={nav === 'reports' || (adminRole !== 'Admin' && nav === 'dash')}>
          <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>')) }} />
          Reports
          {openReportsCount > 0 && <span className="n">{openReportsCount}</span>}
        </button>
        <button className="nv" data-n="support" aria-current={nav === 'support'}>
          <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>')) }} />
          Support tickets
        </button>
        {adminRole === 'Admin' && <>
          <button className="nv" data-n="verif" aria-current={nav === 'verif'}>
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<path d="M12 3 4.500 6v6c0 4.500 3.200 7.700 7.500 9 4.300-1.300 7.500-4.500 7.500-9V6z"/><path d="m9 12 2 2 4-4"/>')) }} />
            Verifications
            {pendingVerifsCount > 0 && <span className="n">{pendingVerifsCount}</span>}
          </button>

          <div className="gl">Community</div>
          <button className="nv" data-n="users" aria-current={nav === 'users'}>
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c.6-3.600 3.200-5.500 6.500-5.500s5.900 1.900 6.500 5.500M16 5a3.500 3.500 0 0 1 0 6.500M18 14.700c1.800.7 3 2.400 3.500 5.300"/>')) }} />
            Users
          </button>
          <button className="nv" data-n="listings" aria-current={nav === 'listings'}>
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<path d="M3 11 12 3l9 8v9H3z"/><path d="M9 20v-6h6v6"/>')) }} />
            Listings
          </button>
          <button className="nv" data-n="market" aria-current={nav === 'market'}>
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>')) }} />
            Marketplace
          </button>

          <div className="gl">Communication</div>
          <button className="nv" data-n="notif" aria-current={nav === 'notif'}>
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<path d="M6 17V11a6 6 0 0 1 12 0v6l1.500 2h-15zM10 21h4"/>')) }} />
            Notifications
          </button>

          <div className="gl">System</div>
          <button className="nv" data-n="settings" aria-current={nav === 'settings'}>
            <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>')) }} />
            Settings
          </button>

        </>}
        <div className="sp"></div>
        <button className="bk" data-n="x">
          <span dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(P('<path d="m15 6-6 6 6 6"/>')) }} />
          Back to NestMate
        </button>
      </aside>

      {/* Main Top & Body */}
      <div className="mn">
        <header className="top">
          <button className="mb" data-m="1" aria-label="Menu" aria-expanded={isMobileMenuOpen} aria-controls="sd">
            <svg className="i" viewBox="0 0 24 24">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <h1 id="ttl">{viewTitles[nav] || 'Dashboard'}</h1>
          <span className="env">{import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' ? 'Local emulators' : import.meta.env.MODE}</span>
          <span className="sp"></span>
          <div className="av" title={`${adminName} (${adminRole})`}>
            {ini(adminName)}
          </div>
        </header>

        <main className="pg" id="main-content" tabIndex={-1}>
          {dataError && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
                marginBottom: '16px',
                padding: '12px 16px',
                background: 'var(--errb)',
                color: 'var(--errt)',
                border: '1px solid var(--err)',
                borderRadius: '12px',
              }}
            >
              <span>{dataError}</span>
              <button className="btn gho" type="button" onClick={() => void loadAdminData()}>Retry</button>
            </div>
          )}
          {!dataLoaded && <p role="status">Loading administration data...</p>}
          {dataLoaded && nav === 'dash' && (adminRole === 'Admin' ? renderDashboardView() : renderReportsView())}
          {dataLoaded && nav === 'users' && renderUsersView()}
          {dataLoaded && nav === 'listings' && renderListingsView()}
          {dataLoaded && nav === 'reports' && renderReportsView()}
          {nav === 'support' && <AdminSupportQueue />}
          {dataLoaded && nav === 'verif' && renderVerificationsView()}
          {dataLoaded && nav === 'market' && renderMarketplaceView()}
          {dataLoaded && nav === 'notif' && renderNotificationsView()}
          {dataLoaded && nav === 'settings' && renderSettingsView()}
        </main>
      </div>

      {/* Drawer Overlay & Slide-out Drawer */}
      <div className={`dov ${isDrawerOpen ? 'o' : ''}`} id="dov" onClick={closeDrawer}></div>
      <div className={`drw ${isDrawerOpen ? 'o' : ''}`} id="drw" role="dialog" aria-hidden={!isDrawerOpen} inert={!isDrawerOpen} aria-modal={isDrawerOpen} aria-labelledby="dt">
        <div className="dhd">
          <b id="dt">{drawerTitle}</b>
          <button className="x" data-x="1" aria-label="Close">
            <svg className="i" viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="db" id="db" dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(drawerBody) }}></div>
        <div className="df" id="df" dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(drawerFooter) }}></div>
      </div>

      {/* Confirmation Modal */}
      <div
        className={`cfo ${cfmOpen ? 'o' : ''}`}
        id="cfo"
        role="dialog"
        aria-modal={cfmOpen}
        aria-hidden={!cfmOpen}
        inert={!cfmOpen}
        aria-labelledby="cfm-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeConfirmModal();
        }}
      >
        <div className="cfm">
          <div id="cfb">
            <h3 id="cfm-title">{cfmTitle}</h3>
            <p dangerouslySetInnerHTML={{ __html: sanitizeRenderedHtml(cfmPrompt) }}></p>
            {cfmTypeRequired && (
              <div className="f">
                <label htmlFor="cty">
                  Type <b>{cfmTypeRequired}</b> to confirm
                </label>
                <input
                  className="in"
                  id="cty"
                  autoComplete="off"
                  value={cfmTypedVal}
                  onChange={(e) => setCfmTypedVal(e.target.value)}
                />
              </div>
            )}
            <div className="r">
              <button className="btn gho" data-cf="no">
                Cancel
              </button>
              <button
                className={`btn ${cfmIsDanger ? 'dg' : 'pri'}`}
                data-cf="ok"
                id="cok"
                disabled={cfmTypeRequired !== null && cfmTypedVal !== cfmTypeRequired}
              >
                {cfmOkText}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      <div className={`toast ${isToastOpen ? 'o' : ''}`} id="tst" role="status">
        {toastMessage}
      </div>
    </div>
  );
}
