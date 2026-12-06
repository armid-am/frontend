import { create } from "zustand";

interface StateCategory {
  activeCategory: string;
  setActiveCategory: (value: string) => void;
}

// Initialise with an empty string instead of a locale-specific label so the
// store does not "stick" to another language before `useActiveSection` fires
// and syncs it with the current locale's category name.
export const useCategoryStore = create<StateCategory>((set) => ({
  activeCategory: "",
  setActiveCategory: (value) => {
    set({ activeCategory: value });
  },
}));
