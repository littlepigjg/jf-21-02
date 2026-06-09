import type { Command, CommandResult, HistoryStats, HistoryConfig } from './types';
import { BatchCommand } from './commands';

const DEFAULT_MAX_SIZE_BYTES = 50 * 1024 * 1024;
const DEFAULT_MAX_COMMANDS = 200;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

type ApplyFn = (result: CommandResult) => void;

export class HistoryManager {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];
  private maxSizeBytes: number;
  private maxCommands: number;
  private currentSize: number = 0;
  private batchDepth: number = 0;
  private batchCommands: Command[] = [];
  private batchLabel: string | undefined;
  private applyState: ApplyFn;
  private listeners: Set<() => void> = new Set();

  constructor(applyState: ApplyFn, config?: Partial<HistoryConfig>) {
    this.applyState = applyState;
    this.maxSizeBytes = config?.maxSizeBytes ?? DEFAULT_MAX_SIZE_BYTES;
    this.maxCommands = config?.maxCommands ?? DEFAULT_MAX_COMMANDS;
  }

  private notifyListeners(): void {
    this.listeners.forEach((l) => l());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private evictIfNeeded(): void {
    while (
      (this.currentSize > this.maxSizeBytes || this.undoStack.length > this.maxCommands) &&
      this.undoStack.length > 0
    ) {
      const removed = this.undoStack.shift();
      if (removed) {
        this.currentSize -= removed.estimatedSize;
      }
    }
    if (this.currentSize < 0) this.currentSize = 0;
  }

  execute(command: Command): CommandResult {
    if (this.batchDepth > 0) {
      this.batchCommands.push(command);
      return command.execute();
    }

    const result = command.execute();
    this.applyState(result);
    this.undoStack.push(command);
    this.currentSize += command.estimatedSize;
    this.redoStack = [];
    this.evictIfNeeded();
    this.notifyListeners();
    return result;
  }

  beginBatch(label?: string): void {
    this.batchDepth++;
    if (this.batchDepth === 1) {
      this.batchCommands = [];
      this.batchLabel = label;
    }
  }

  endBatch(): CommandResult | null {
    if (this.batchDepth === 0) return null;
    this.batchDepth--;

    if (this.batchDepth === 0 && this.batchCommands.length > 0) {
      const batch = new BatchCommand(this.batchCommands, this.batchLabel);
      this.batchCommands = [];
      this.batchLabel = undefined;
      this.undoStack.push(batch);
      this.currentSize += batch.estimatedSize;
      this.redoStack = [];
      this.evictIfNeeded();
      this.notifyListeners();
      return batch.execute();
    }
    return null;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): CommandResult | null {
    if (!this.canUndo()) return null;
    const command = this.undoStack.pop()!;
    const result = command.undo();
    this.applyState(result);
    this.redoStack.push(command);
    this.currentSize -= command.estimatedSize;
    this.notifyListeners();
    return result;
  }

  redo(): CommandResult | null {
    if (!this.canRedo()) return null;
    const command = this.redoStack.pop()!;
    const result = command.redo();
    this.applyState(result);
    this.undoStack.push(command);
    this.currentSize += command.estimatedSize;
    this.evictIfNeeded();
    this.notifyListeners();
    return result;
  }

  getUndoStack(): Command[] {
    return this.undoStack;
  }

  getRedoStack(): Command[] {
    return this.redoStack;
  }

  getStats(): HistoryStats {
    return {
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      totalSizeBytes: this.currentSize,
      totalSizeFormatted: formatBytes(this.currentSize),
    };
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.currentSize = 0;
    this.batchDepth = 0;
    this.batchCommands = [];
    this.notifyListeners();
  }
}
