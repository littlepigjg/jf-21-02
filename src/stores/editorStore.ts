import { create } from 'zustand';
import type { Frame, Caption, CropConfig, ExportConfig } from '@/types';
import type { StoreApi } from 'zustand';
import {
  HistoryManager,
  SetFramesCommand,
  AddFrameCommand,
  DeleteFrameCommand,
  DuplicateFrameCommand,
  MoveFrameCommand,
  SetFrameDelayCommand,
  SetAllFrameDelaysCommand,
  AddCaptionCommand,
  UpdateCaptionCommand,
  DeleteCaptionCommand,
  SetCropCommand,
  SetExportConfigCommand,
  ClearAllCommand,
  type CommandResult,
  type HistoryStats,
} from './history';

interface EditorStore {
  frames: Frame[];
  selectedFrameIndex: number;
  captions: Caption[];
  crop: CropConfig;
  exportConfig: ExportConfig;
  isPlaying: boolean;
  playbackSpeed: number;
  currentFrameIndex: number;
  canvasWidth: number;
  canvasHeight: number;
  showImportDialog: boolean;
  showExportDialog: boolean;

  canUndo: boolean;
  canRedo: boolean;
  historyStats: HistoryStats;

  setFrames: (frames: Frame[]) => void;
  setSelectedFrameIndex: (index: number) => void;
  setCurrentFrameIndex: (index: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setPlaybackSpeed: (speed: number) => void;
  setShowImportDialog: (show: boolean) => void;
  setShowExportDialog: (show: boolean) => void;

  addFrame: (imageData?: ImageData, afterIndex?: number) => void;
  deleteFrame: (index: number) => void;
  duplicateFrame: (index: number) => void;
  moveFrame: (fromIndex: number, toIndex: number) => void;
  setFrameDelay: (index: number, delay: number) => void;
  setAllFrameDelays: (delay: number) => void;

  addCaption: (caption?: Partial<Caption>) => void;
  updateCaption: (id: string, updates: Partial<Caption>) => void;
  deleteCaption: (id: string) => void;

  setCrop: (crop: Partial<CropConfig>) => void;
  setExportConfig: (config: Partial<ExportConfig>) => void;

  clearAll: () => void;

  undo: () => void;
  redo: () => void;
  beginBatch: (label?: string) => void;
  endBatch: () => void;
  clearHistory: () => void;
}

const defaultCrop: CropConfig = {
  enabled: false,
  x: 0,
  y: 0,
  width: 0,
  height: 0,
};

const defaultExportConfig: ExportConfig = {
  colors: 256,
  quality: 80,
  fps: 15,
  dither: true,
  repeat: 0,
  width: 0,
  height: 0,
};

const initialHistoryStats: HistoryStats = {
  undoCount: 0,
  redoCount: 0,
  totalSizeBytes: 0,
  totalSizeFormatted: '0 B',
};

let historyManager: HistoryManager | null = null;

function getHistoryManager(
  getState: () => EditorStore,
  set: StoreApi<EditorStore>['setState']
): HistoryManager {
  if (!historyManager) {
    historyManager = new HistoryManager((result: CommandResult) => {
      set((state: EditorStore) => ({ ...state, ...result }));
      setTimeout(() => {
        set({
          canUndo: historyManager!.canUndo(),
          canRedo: historyManager!.canRedo(),
          historyStats: historyManager!.getStats(),
        });
      }, 0);
    });
    historyManager.subscribe(() => {
      set({
        canUndo: historyManager!.canUndo(),
        canRedo: historyManager!.canRedo(),
        historyStats: historyManager!.getStats(),
      });
    });
  }
  return historyManager;
}

export const useEditorStore = create<EditorStore>((set, get) => {
  const getStateForHistory = () => {
    const s = get();
    return {
      frames: s.frames,
      selectedFrameIndex: s.selectedFrameIndex,
      captions: s.captions,
      crop: s.crop,
      exportConfig: s.exportConfig,
      isPlaying: s.isPlaying,
      currentFrameIndex: s.currentFrameIndex,
      canvasWidth: s.canvasWidth,
      canvasHeight: s.canvasHeight,
    };
  };

  return {
    frames: [],
    selectedFrameIndex: -1,
    captions: [],
    crop: defaultCrop,
    exportConfig: defaultExportConfig,
    isPlaying: false,
    playbackSpeed: 1,
    currentFrameIndex: 0,
    canvasWidth: 640,
    canvasHeight: 480,
    showImportDialog: false,
    showExportDialog: false,

    canUndo: false,
    canRedo: false,
    historyStats: initialHistoryStats,

    setFrames: (frames) => {
      const hm = getHistoryManager(get, set);
      const cmd = new SetFramesCommand(getStateForHistory, frames);
      hm.execute(cmd);
    },

    setSelectedFrameIndex: (index) => set({ selectedFrameIndex: index }),
    setCurrentFrameIndex: (index) => set({ currentFrameIndex: index }),
    setIsPlaying: (playing) => set({ isPlaying: playing }),
    setPlaybackSpeed: (speed) => set({ playbackSpeed: speed }),
    setShowImportDialog: (show) => set({ showImportDialog: show }),
    setShowExportDialog: (show) => set({ showExportDialog: show }),

    addFrame: (imageData, afterIndex) => {
      const hm = getHistoryManager(get, set);
      const cmd = new AddFrameCommand(getStateForHistory, imageData, afterIndex);
      hm.execute(cmd);
    },

    deleteFrame: (index) => {
      const hm = getHistoryManager(get, set);
      const cmd = new DeleteFrameCommand(getStateForHistory, index);
      hm.execute(cmd);
    },

    duplicateFrame: (index) => {
      const hm = getHistoryManager(get, set);
      const cmd = new DuplicateFrameCommand(getStateForHistory, index);
      hm.execute(cmd);
    },

    moveFrame: (fromIndex, toIndex) => {
      if (fromIndex === toIndex) return;
      const hm = getHistoryManager(get, set);
      const cmd = new MoveFrameCommand(getStateForHistory, fromIndex, toIndex);
      hm.execute(cmd);
    },

    setFrameDelay: (index, delay) => {
      const hm = getHistoryManager(get, set);
      const cmd = new SetFrameDelayCommand(getStateForHistory, index, delay);
      hm.execute(cmd);
    },

    setAllFrameDelays: (delay) => {
      const hm = getHistoryManager(get, set);
      const cmd = new SetAllFrameDelaysCommand(getStateForHistory, delay);
      hm.execute(cmd);
    },

    addCaption: (caption) => {
      const hm = getHistoryManager(get, set);
      const cmd = new AddCaptionCommand(getStateForHistory, caption);
      hm.execute(cmd);
    },

    updateCaption: (id, updates) => {
      const hm = getHistoryManager(get, set);
      const cmd = new UpdateCaptionCommand(getStateForHistory, id, updates);
      hm.execute(cmd);
    },

    deleteCaption: (id) => {
      const hm = getHistoryManager(get, set);
      const cmd = new DeleteCaptionCommand(getStateForHistory, id);
      hm.execute(cmd);
    },

    setCrop: (crop) => {
      const hm = getHistoryManager(get, set);
      const cmd = new SetCropCommand(getStateForHistory, crop);
      hm.execute(cmd);
    },

    setExportConfig: (config) => {
      const hm = getHistoryManager(get, set);
      const cmd = new SetExportConfigCommand(getStateForHistory, config);
      hm.execute(cmd);
    },

    clearAll: () => {
      const hm = getHistoryManager(get, set);
      const cmd = new ClearAllCommand(getStateForHistory);
      hm.execute(cmd);
    },

    undo: () => {
      const hm = getHistoryManager(get, set);
      hm.undo();
    },

    redo: () => {
      const hm = getHistoryManager(get, set);
      hm.redo();
    },

    beginBatch: (label) => {
      const hm = getHistoryManager(get, set);
      hm.beginBatch(label);
    },

    endBatch: () => {
      const hm = getHistoryManager(get, set);
      hm.endBatch();
    },

    clearHistory: () => {
      const hm = getHistoryManager(get, set);
      hm.clear();
    },
  };
});
