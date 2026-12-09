/**
 * 每日回向与备注半屏编辑面板的文案与状态模型（纯函数，无平台依赖）。
 */
import { codePointLength, MAX_DAILY_NOTE_LENGTH } from '../domain/DailyNote';
import type { LocalDate } from '../domain/LocalDate';
import { monthDay } from './Format';

export interface NoteDeleteConfirm {
  title: string;
  quote: string;
  confirmLabel: string;
  cancelLabel: string;
}

export function noteSheetTitle(date: LocalDate, today: LocalDate): string {
  return date === today ? '今日回向与备注' : `${monthDay(date)} 回向与备注`;
}

export function noteCharCount(raw: string): number {
  return codePointLength(raw.trim());
}

export function noteCountText(raw: string): string {
  return `${codePointLength(raw)} / ${MAX_DAILY_NOTE_LENGTH}`;
}

export function isNoteOverLimit(raw: string): boolean {
  return codePointLength(raw.trim()) > MAX_DAILY_NOTE_LENGTH;
}

export function noteDeleteConfirm(date: LocalDate, today: LocalDate, content: string): NoteDeleteConfirm {
  const day = date === today ? '今日' : monthDay(date);
  return {
    title: `删除${day}回向与备注？`,
    quote: content.trim(),
    confirmLabel: '确认删除',
    cancelLabel: '取消',
  };
}
