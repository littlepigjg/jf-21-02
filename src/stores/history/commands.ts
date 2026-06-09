import type {
  Command,
  CommandType,
  CommandResult,
  Frame,
  Caption,
  CropConfig,
  ExportConfig,
} from './types';
import { generateId, cloneImageData, createBlankImageData } from '@/utils/imageUtils';

function estimateFrameSize(frame: Frame): number {
  return frame.imageData.data.length + 128;
}

function estimateFramesSize(frames: Frame[]): number {
  return frames.reduce((sum, f) => sum + estimateFrameSize(f), 0);
}

function estimateCaptionSize(caption: Caption): number {
  return JSON.stringify(caption).length;
}

function estimateCaptionsSize(captions: Caption[]): number {
  return captions.reduce((sum, c) => sum + estimateCaptionSize(c), 0);
}

function deepCloneFrames(frames: Frame[]): Frame[] {
  return frames.map((f) => ({
    ...f,
    imageData: cloneImageData(f.imageData),
  }));
}

function deepCloneCaptions(captions: Caption[]): Caption[] {
  return captions.map((c) => ({ ...c, frameRange: [...c.frameRange] as [number, number] }));
}

interface BaseState {
  frames: Frame[];
  selectedFrameIndex: number;
  captions: Caption[];
  crop: CropConfig;
  exportConfig: ExportConfig;
  isPlaying: boolean;
  currentFrameIndex: number;
  canvasWidth: number;
  canvasHeight: number;
}

type GetState = () => BaseState;

abstract class BaseCommand implements Command {
  id: string;
  timestamp: number;
  estimatedSize: number;

  constructor(
    public type: CommandType,
    public label: string
  ) {
    this.id = generateId();
    this.timestamp = Date.now();
    this.estimatedSize = 0;
  }

  abstract execute(): CommandResult;
  abstract undo(): CommandResult;
  abstract redo(): CommandResult;
}

export class SetFramesCommand extends BaseCommand {
  private previous: {
    frames: Frame[];
    selectedFrameIndex: number;
    currentFrameIndex: number;
    canvasWidth: number;
    canvasHeight: number;
    crop: CropConfig;
    exportConfig: ExportConfig;
  };
  private newFrames: Frame[];

  constructor(private getState: GetState, frames: Frame[]) {
    super('frames:set', `导入 ${frames.length} 帧`);
    const state = getState();
    this.previous = {
      frames: deepCloneFrames(state.frames),
      selectedFrameIndex: state.selectedFrameIndex,
      currentFrameIndex: state.currentFrameIndex,
      canvasWidth: state.canvasWidth,
      canvasHeight: state.canvasHeight,
      crop: { ...state.crop },
      exportConfig: { ...state.exportConfig },
    };
    this.newFrames = deepCloneFrames(frames);
    this.estimatedSize = estimateFramesSize(frames) + estimateFramesSize(this.previous.frames);
  }

  execute(): CommandResult {
    const frames = deepCloneFrames(this.newFrames);
    if (frames.length > 0) {
      const firstFrame = frames[0];
      const prevExport = this.previous.exportConfig;
      return {
        frames,
        selectedFrameIndex: 0,
        currentFrameIndex: 0,
        canvasWidth: firstFrame.width,
        canvasHeight: firstFrame.height,
        crop: {
          ...this.previous.crop,
          width: firstFrame.width,
          height: firstFrame.height,
        },
        exportConfig: {
          ...prevExport,
          width: prevExport.width || firstFrame.width,
          height: prevExport.height || firstFrame.height,
        },
      };
    }
    return { frames, selectedFrameIndex: -1, currentFrameIndex: 0 };
  }

  undo(): CommandResult {
    return {
      frames: deepCloneFrames(this.previous.frames),
      selectedFrameIndex: this.previous.selectedFrameIndex,
      currentFrameIndex: this.previous.currentFrameIndex,
      canvasWidth: this.previous.canvasWidth,
      canvasHeight: this.previous.canvasHeight,
      crop: { ...this.previous.crop },
      exportConfig: { ...this.previous.exportConfig },
    };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class AddFrameCommand extends BaseCommand {
  private previousFrames: Frame[];
  private previousSelected: number;
  private newFrame: Frame;
  private insertIndex: number;

  constructor(getState: GetState, imageData?: ImageData, afterIndex?: number) {
    super('frame:add', '添加帧');
    const state = getState();
    this.previousFrames = deepCloneFrames(state.frames);
    this.previousSelected = state.selectedFrameIndex;

    const width = state.canvasWidth;
    const height = state.canvasHeight;
    this.newFrame = {
      id: generateId(),
      imageData: imageData ? cloneImageData(imageData) : createBlankImageData(width, height),
      delay: 100,
      width,
      height,
      disposalMethod: 2,
    };

    if (afterIndex !== undefined && afterIndex >= 0 && afterIndex < this.previousFrames.length) {
      this.insertIndex = afterIndex + 1;
    } else {
      this.insertIndex = this.previousFrames.length;
    }
    this.estimatedSize = estimateFrameSize(this.newFrame);
  }

  execute(): CommandResult {
    const newFrames = [...this.previousFrames];
    newFrames.splice(this.insertIndex, 0, {
      ...this.newFrame,
      imageData: cloneImageData(this.newFrame.imageData),
    });
    return { frames: newFrames, selectedFrameIndex: this.insertIndex };
  }

  undo(): CommandResult {
    return {
      frames: deepCloneFrames(this.previousFrames),
      selectedFrameIndex: this.previousSelected,
    };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class DeleteFrameCommand extends BaseCommand {
  private previousFrames: Frame[];
  private previousSelected: number;
  private previousCurrent: number;
  private index: number;
  private deletedFrame: Frame;
  private newSelected: number;
  private newCurrent: number;

  constructor(getState: GetState, index: number) {
    super('frame:delete', '删除帧');
    const state = getState();
    this.previousFrames = deepCloneFrames(state.frames);
    this.previousSelected = state.selectedFrameIndex;
    this.previousCurrent = state.currentFrameIndex;
    this.index = index;
    this.deletedFrame = {
      ...state.frames[index],
      imageData: cloneImageData(state.frames[index].imageData),
    };
    const remaining = this.previousFrames.length - 1;
    this.newSelected = index >= remaining ? remaining - 1 : index;
    this.newCurrent = Math.min(this.previousCurrent, remaining - 1);
    this.estimatedSize = estimateFrameSize(this.deletedFrame);
  }

  execute(): CommandResult {
    if (this.previousFrames.length <= 1) {
      return { frames: [], selectedFrameIndex: -1, currentFrameIndex: 0 };
    }
    const newFrames = this.previousFrames.filter((_, i) => i !== this.index);
    return {
      frames: deepCloneFrames(newFrames),
      selectedFrameIndex: this.newSelected,
      currentFrameIndex: this.newCurrent,
    };
  }

  undo(): CommandResult {
    return {
      frames: deepCloneFrames(this.previousFrames),
      selectedFrameIndex: this.previousSelected,
      currentFrameIndex: this.previousCurrent,
    };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class DuplicateFrameCommand extends BaseCommand {
  private previousFrames: Frame[];
  private previousSelected: number;
  private index: number;
  private duplicatedFrame: Frame;

  constructor(getState: GetState, index: number) {
    super('frame:duplicate', '复制帧');
    const state = getState();
    this.previousFrames = deepCloneFrames(state.frames);
    this.previousSelected = state.selectedFrameIndex;
    this.index = index;
    const source = state.frames[index];
    this.duplicatedFrame = {
      ...source,
      id: generateId(),
      imageData: cloneImageData(source.imageData),
    };
    this.estimatedSize = estimateFrameSize(this.duplicatedFrame);
  }

  execute(): CommandResult {
    const newFrames = [...this.previousFrames];
    newFrames.splice(this.index + 1, 0, {
      ...this.duplicatedFrame,
      imageData: cloneImageData(this.duplicatedFrame.imageData),
    });
    return { frames: newFrames, selectedFrameIndex: this.index + 1 };
  }

  undo(): CommandResult {
    return {
      frames: deepCloneFrames(this.previousFrames),
      selectedFrameIndex: this.previousSelected,
    };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class MoveFrameCommand extends BaseCommand {
  private previousFrames: Frame[];
  private previousSelected: number;
  private fromIndex: number;
  private toIndex: number;

  constructor(getState: GetState, fromIndex: number, toIndex: number) {
    super('frame:move', `移动帧 ${fromIndex + 1}→${toIndex + 1}`);
    const state = getState();
    this.previousFrames = deepCloneFrames(state.frames);
    this.previousSelected = state.selectedFrameIndex;
    this.fromIndex = fromIndex;
    this.toIndex = toIndex;
    this.estimatedSize = 64;
  }

  execute(): CommandResult {
    const newFrames = [...this.previousFrames];
    const [removed] = newFrames.splice(this.fromIndex, 1);
    newFrames.splice(this.toIndex, 0, removed);
    return { frames: newFrames, selectedFrameIndex: this.toIndex };
  }

  undo(): CommandResult {
    return {
      frames: deepCloneFrames(this.previousFrames),
      selectedFrameIndex: this.previousSelected,
    };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class SetFrameDelayCommand extends BaseCommand {
  private previousFrames: Frame[];
  private index: number;
  private newDelay: number;
  private previousDelay: number;

  constructor(getState: GetState, index: number, delay: number) {
    super('frame:setDelay', `设置帧 ${index + 1} 时长 ${delay}ms`);
    const state = getState();
    this.previousFrames = deepCloneFrames(state.frames);
    this.index = index;
    this.previousDelay = state.frames[index].delay;
    this.newDelay = Math.max(10, delay);
    this.estimatedSize = 64;
  }

  execute(): CommandResult {
    const newFrames = [...this.previousFrames];
    newFrames[this.index] = { ...newFrames[this.index], delay: this.newDelay };
    return { frames: newFrames };
  }

  undo(): CommandResult {
    const newFrames = [...this.previousFrames];
    newFrames[this.index] = { ...newFrames[this.index], delay: this.previousDelay };
    return { frames: newFrames };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class SetAllFrameDelaysCommand extends BaseCommand {
  private previousFrames: Frame[];
  private newDelay: number;

  constructor(getState: GetState, delay: number) {
    super('frames:setAllDelays', `设置所有帧时长 ${delay}ms`);
    const state = getState();
    this.previousFrames = deepCloneFrames(state.frames);
    this.newDelay = Math.max(10, delay);
    this.estimatedSize = 64;
  }

  execute(): CommandResult {
    const newFrames = this.previousFrames.map((f) => ({ ...f, delay: this.newDelay }));
    return { frames: newFrames };
  }

  undo(): CommandResult {
    return { frames: deepCloneFrames(this.previousFrames) };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class AddCaptionCommand extends BaseCommand {
  private previousCaptions: Caption[];
  private newCaption: Caption;

  constructor(getState: GetState, caption?: Partial<Caption>) {
    super('caption:add', '添加字幕');
    const state = getState();
    this.previousCaptions = deepCloneCaptions(state.captions);
    const maxFrames = Math.max(0, state.frames.length - 1);
    this.newCaption = {
      id: generateId(),
      text: caption?.text || '新字幕',
      frameRange: caption?.frameRange || [0, maxFrames],
      x: caption?.x ?? state.canvasWidth / 2,
      y: caption?.y ?? state.canvasHeight - 60,
      fontSize: caption?.fontSize || 32,
      fontFamily: caption?.fontFamily || 'Arial, sans-serif',
      color: caption?.color || '#FFFFFF',
      strokeColor: caption?.strokeColor || '#000000',
      strokeWidth: caption?.strokeWidth ?? 2,
      align: caption?.align || 'center',
    };
    this.estimatedSize = estimateCaptionSize(this.newCaption);
  }

  execute(): CommandResult {
    return {
      captions: [
        ...this.previousCaptions,
        { ...this.newCaption, frameRange: [...this.newCaption.frameRange] as [number, number] },
      ],
    };
  }

  undo(): CommandResult {
    return { captions: deepCloneCaptions(this.previousCaptions) };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class UpdateCaptionCommand extends BaseCommand {
  private previousCaptions: Caption[];
  private captionId: string;
  private updates: Partial<Caption>;

  constructor(getState: GetState, id: string, updates: Partial<Caption>) {
    super('caption:update', '更新字幕');
    const state = getState();
    this.previousCaptions = deepCloneCaptions(state.captions);
    this.captionId = id;
    this.updates = { ...updates };
    this.estimatedSize = 128;
  }

  execute(): CommandResult {
    const newCaptions = this.previousCaptions.map((c) =>
      c.id === this.captionId ? { ...c, ...this.updates } : c
    );
    return { captions: newCaptions };
  }

  undo(): CommandResult {
    return { captions: deepCloneCaptions(this.previousCaptions) };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class DeleteCaptionCommand extends BaseCommand {
  private previousCaptions: Caption[];
  private deletedCaption: Caption;

  constructor(getState: GetState, id: string) {
    super('caption:delete', '删除字幕');
    const state = getState();
    this.previousCaptions = deepCloneCaptions(state.captions);
    const existing = state.captions.find((c) => c.id === id);
    this.deletedCaption = existing
      ? { ...existing, frameRange: [...existing.frameRange] as [number, number] }
      : ({} as Caption);
    this.estimatedSize = estimateCaptionSize(this.deletedCaption);
  }

  execute(): CommandResult {
    return { captions: this.previousCaptions.filter((c) => c.id !== this.deletedCaption.id) };
  }

  undo(): CommandResult {
    return { captions: deepCloneCaptions(this.previousCaptions) };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class SetCropCommand extends BaseCommand {
  private previousCrop: CropConfig;
  private newCrop: CropConfig;

  constructor(getState: GetState, crop: Partial<CropConfig>) {
    super('crop:set', '设置裁切');
    const state = getState();
    this.previousCrop = { ...state.crop };
    this.newCrop = { ...state.crop, ...crop };
    this.estimatedSize = 64;
  }

  execute(): CommandResult {
    return { crop: { ...this.newCrop } };
  }

  undo(): CommandResult {
    return { crop: { ...this.previousCrop } };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class SetExportConfigCommand extends BaseCommand {
  private previousConfig: ExportConfig;
  private newConfig: ExportConfig;

  constructor(getState: GetState, config: Partial<ExportConfig>) {
    super('exportConfig:set', '设置导出配置');
    const state = getState();
    this.previousConfig = { ...state.exportConfig };
    this.newConfig = { ...state.exportConfig, ...config };
    this.estimatedSize = 64;
  }

  execute(): CommandResult {
    return { exportConfig: { ...this.newConfig } };
  }

  undo(): CommandResult {
    return { exportConfig: { ...this.previousConfig } };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

const defaultCrop: CropConfig = {
  enabled: false,
  x: 0,
  y: 0,
  width: 0,
  height: 0,
};

export class ClearAllCommand extends BaseCommand {
  private previous: {
    frames: Frame[];
    selectedFrameIndex: number;
    captions: Caption[];
    crop: CropConfig;
    isPlaying: boolean;
    currentFrameIndex: number;
    showImportDialog: boolean;
    showExportDialog: boolean;
  };

  constructor(getState: GetState) {
    super('editor:clearAll', '清空所有');
    const state = getState();
    this.previous = {
      frames: deepCloneFrames(state.frames),
      selectedFrameIndex: state.selectedFrameIndex,
      captions: deepCloneCaptions(state.captions),
      crop: { ...state.crop },
      isPlaying: state.isPlaying,
      currentFrameIndex: state.currentFrameIndex,
      showImportDialog: false,
      showExportDialog: false,
    };
    this.estimatedSize =
      estimateFramesSize(this.previous.frames) + estimateCaptionsSize(this.previous.captions);
  }

  execute(): CommandResult {
    return {
      frames: [],
      selectedFrameIndex: -1,
      captions: [],
      crop: { ...defaultCrop },
      isPlaying: false,
      currentFrameIndex: 0,
      showImportDialog: false,
      showExportDialog: false,
    };
  }

  undo(): CommandResult {
    return {
      frames: deepCloneFrames(this.previous.frames),
      selectedFrameIndex: this.previous.selectedFrameIndex,
      captions: deepCloneCaptions(this.previous.captions),
      crop: { ...this.previous.crop },
      isPlaying: this.previous.isPlaying,
      currentFrameIndex: this.previous.currentFrameIndex,
      showImportDialog: this.previous.showImportDialog,
      showExportDialog: this.previous.showExportDialog,
    };
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export class BatchCommand extends BaseCommand {
  private commands: Command[];

  constructor(commands: Command[], label?: string) {
    super('batch', label || `批量操作 (${commands.length} 步)`);
    this.commands = commands;
    this.estimatedSize = commands.reduce((sum, c) => sum + c.estimatedSize, 0);
  }

  getCommands(): Command[] {
    return this.commands;
  }

  execute(): CommandResult {
    let result: CommandResult = {};
    for (const cmd of this.commands) {
      const r = cmd.execute();
      result = { ...result, ...r };
    }
    return result;
  }

  undo(): CommandResult {
    let result: CommandResult = {};
    for (let i = this.commands.length - 1; i >= 0; i--) {
      const r = this.commands[i].undo();
      result = { ...result, ...r };
    }
    return result;
  }

  redo(): CommandResult {
    return this.execute();
  }
}

export type { Command, CommandResult };
