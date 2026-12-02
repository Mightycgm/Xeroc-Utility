import { create } from 'zustand';

interface CarryState {
  file: File | null;
  text: string;
  colour: string;
  setFile: (file: File | null) => void;
  consumeFile: () => File | null;
  setText: (text: string) => void;
  consumeText: () => string;
  setColour: (colour: string) => void;
  consumeColour: () => string;
}

export const useCarryStore = create<CarryState>((set, get) => ({
  file: null,
  text: '',
  colour: '',
  setFile: (file) => set({ file }),
  consumeFile: () => {
    const f = get().file;
    if (f) set({ file: null });
    return f;
  },
  setText: (text) => set({ text }),
  consumeText: () => {
    const t = get().text;
    if (t) set({ text: '' });
    return t;
  },
  setColour: (colour) => set({ colour }),
  consumeColour: () => {
    const c = get().colour;
    if (c) set({ colour: '' });
    return c;
  },
}));
