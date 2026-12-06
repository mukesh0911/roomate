import { create } from 'zustand';

// UI-only global state (no mock data, no persistence)
interface AppState {
  filters: {
    city: string;
    budgetMin: number;
    budgetMax: number;
    localities: string[];
    gender: string;
    verifiedOnly: boolean;
    flatType: string[];
    furnishing: string[];
    amenities: string[];
  };

  authModalOpen: boolean;
  authModalTitle?: string;
  authModalSubtitle?: string;
  authModalRedirect?: string;

  updateFilters: (filters: Partial<AppState['filters']>) => void;
  resetFilters: () => void;
  resetAll: () => void;
  openAuthModal: (options?: { title?: string; subtitle?: string; redirect?: string }) => void;
  closeAuthModal: () => void;
}

const initialFilters = {
  city: '',
  budgetMin: 0,
  budgetMax: 100000,
  localities: [],
  gender: 'any',
  verifiedOnly: false,
  flatType: [],
  furnishing: [],
  amenities: [],
};

export const useStore = create<AppState>()((set, get) => ({
  filters: initialFilters,
  authModalOpen: false,

  updateFilters: (filters) =>
    set({ filters: { ...get().filters, ...filters } }),

  resetFilters: () => set({ filters: initialFilters }),
  resetAll: () => set({
    filters: initialFilters,
    authModalOpen: false,
    authModalTitle: undefined,
    authModalSubtitle: undefined,
    authModalRedirect: undefined,
  }),

  openAuthModal: (options) =>
    set({
      authModalOpen: true,
      authModalTitle: options?.title,
      authModalSubtitle: options?.subtitle,
      authModalRedirect: options?.redirect,
    }),

  closeAuthModal: () =>
    set({
      authModalOpen: false,
      authModalTitle: undefined,
      authModalSubtitle: undefined,
      authModalRedirect: undefined,
    }),
}));
