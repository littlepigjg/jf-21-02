import type { Frame, Caption, CropConfig, ExportConfig } from '@/types';

export interface Command {
  id: string;
  type: CommandType;
  label: string;
  timestamp: number;
  estimatedSize: number;
  execute(): CommandResult;
  undo(): CommandResult;
  redo(): CommandResult;
}

export type CommandType =
  | 'frames:set'
  | 'frame:add'
  | 'frame:delete'
  | 'frame:duplicate'
  | 'frame:move'
  | 'frame:setDelay'
  | 'frames:setAllDelays'
  | 'caption:add'
  | 'caption:update'
  | 'caption:delete'
  | 'crop:set'
  | 'exportConfig:set'
  | 'editor:clearAll'
  | 'batch';

export interface CommandResult {
  frames?: Frame[];
  selectedFrameIndex?: number;
  captions?: Caption[];
  crop?: CropConfig;
  exportConfig?: ExportConfig;
  isPlaying?: boolean;
  currentFrameIndex?: number;
  canvasWidth?: number;
  canvasHeight?: number;
  showImportDialog?: boolean;
  showExportDialog?: boolean;
}

export interface SerializedFrameImage {
  id: string;
  dataUrl: string;
}

export interface HistoryStats {
  undoCount: number;
  redoCount: number;
  totalSizeBytes: number;
  totalSizeFormatted: string;
}

export interface HistoryConfig {
  maxSizeBytes: number;
  maxCommands: number;
}

export type { Frame, Caption, CropConfig, ExportConfig };
