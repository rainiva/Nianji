/**
 * 每日一行回向与备注共用半屏编辑面板（挂入 DaySheetHost，今日页与历史页均原地弹出不跳页）。
 * 页头复用全站 SheetHeader（与 RecordSheet/FreeSheet/SequenceSheet 完全同位同尺寸），
 * 并按 window keyboardHeightChange 自行留出键盘高度，确保焦点进入输入框时整块面板平稳托在键盘上方。
 */
import { window } from '@kit.ArkUI';
import { safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { TextScaleSignal, textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import {
  isNoteOverLimit, noteCountText, noteDeleteConfirm, noteSheetTitle
} from '../../presentation/NoteSheetView';
import { stackedAt } from '../../presentation/TextScale';
import { FieldNote } from '../form/FormParts';
import { SheetHeader } from '../form/SheetHeader';
import { expandAnimation, expandEffect } from '../Motion';
import {
  FS_BODY, FS_META, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, RADIUS_FIELD, RADIUS_PILL,
  SPACE_L, SPACE_M, SPACE_S, SPACE_XS, WIDE_BUTTON_HEIGHT
} from '../Theme';

@ComponentV2
export struct NoteSheet {
  @Local fonts: FontSignal = fontSignal;
  @Local textScale: TextScaleSignal = textScaleSignal;
  @Require @Param date: string;
  @Require @Param today: string;
  @Param initialNote: string | null = null;
  @Require @Param session: number;
  @Event onDone: (saved: boolean, session: number) => void = (saved: boolean, session: number): void => {};

  @Local draft: string = '';
  @Local confirmingDelete: boolean = false;
  @Local busy: boolean = false;
  @Local failure: string | null = null;
  @Local keyboardHeight: number = 0;

  private appWindow: window.Window | null = null;
  private onKeyboard = (height: number): void => {
    this.keyboardHeight = this.getUIContext().px2vp(height);
  };

  aboutToAppear(): void {
    this.draft = this.initialNote ?? '';
    window.getLastWindow(this.getUIContext().getHostContext() as Context).then((win: window.Window): void => {
      this.appWindow = win;
      win.on('keyboardHeightChange', this.onKeyboard);
    });
  }

  aboutToDisappear(): void {
    if (this.appWindow !== null) {
      this.appWindow.off('keyboardHeightChange', this.onKeyboard);
      this.appWindow = null;
    }
  }

  private hasSavedNote(): boolean {
    return this.initialNote !== null && this.initialNote.trim().length > 0;
  }

  private bottomAvoid(): number {
    return this.keyboardHeight > 0 ? this.keyboardHeight + SPACE_M : Math.max(28, SPACE_M + safeAreaSignal.bottom);
  }

  private async save(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.failure = null;
    try {
      const services = await appServices();
      await services.notes.setNote(this.date, this.draft);
      this.onDone(true, this.session);
    } catch (error) {
      this.failure = errorMessage(error as Error, 'NOTE');
    } finally {
      this.busy = false;
    }
  }

  private async confirmDelete(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.failure = null;
    try {
      const services = await appServices();
      await services.notes.deleteNote(this.date);
      this.onDone(true, this.session);
    } catch (error) {
      this.failure = errorMessage(error as Error, 'NOTE');
    } finally {
      this.busy = false;
    }
  }

  @Builder
  deleteConfirmBody(): void {
    Column({ space: SPACE_M }) {
      Text(noteDeleteConfirm(this.date, this.today, this.initialNote ?? this.draft).title)
        .id('note-delete-title')
        .fontFamily(this.fonts.title)
        .fontSize(FS_SECTION)
        .fontColor($r('app.color.text'))
        .width('100%')
      Text(noteDeleteConfirm(this.date, this.today, this.initialNote ?? this.draft).quote)
        .id('note-delete-quote')
        .fontSize(FS_BODY)
        .fontColor($r('app.color.muted'))
        .lineHeight(FS_BODY * 1.6)
        .width('100%')
      FieldNote({ text: this.failure, tone: 'ERROR' })
      Row({ space: SPACE_S }) {
        Button('确认删除')
          .id('note-delete-confirm')
          .type(ButtonType.Capsule)
          .layoutWeight(1)
          .height(stackedAt(this.textScale.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor($r('app.color.danger'))
          .backgroundColor(Color.Transparent)
          .border({ width: 1, color: $r('app.color.danger'), radius: RADIUS_PILL })
          .enabled(!this.busy)
          .onClick((): void => { this.confirmDelete(); })
        Button('取消')
          .id('note-delete-cancel')
          .type(ButtonType.Capsule)
          .layoutWeight(1)
          .height(stackedAt(this.textScale.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .fontSize(FS_BODY)
          .fontWeight(FontWeight.Medium)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor($r('app.color.text'))
          .backgroundColor($r('app.color.soft_btn'))
          .enabled(!this.busy)
          .onClick((): void => {
            this.getUIContext().animateTo(expandAnimation(), (): void => {
              this.confirmingDelete = false;
              this.failure = null;
            });
          })
      }.width('100%').margin({ top: SPACE_S })
    }
    .width('100%')
    .transition(expandEffect())
  }

  @Builder
  editorBody(): void {
    Column({ space: SPACE_S }) {
      TextArea({ text: this.draft, placeholder: '记一句回向或简短备忘' })
        .id('note-sheet-input')
        .width('100%')
        .constraintSize({ minHeight: 112 })
        .fontSize(FS_BODY)
        .fontColor($r('app.color.text'))
        .placeholderColor($r('app.color.placeholder'))
        .caretColor($r('app.color.ink'))
        .backgroundColor($r('app.color.paper'))
        .borderRadius(RADIUS_FIELD)
        .border({ width: 0.75, color: isNoteOverLimit(this.draft) ? $r('app.color.danger') : $r('app.color.control'), radius: RADIUS_FIELD })
        .padding(12)
        .onChange((value: string): void => {
          this.draft = value;
          this.failure = null;
        })
      Row() {
        Blank()
        Text(noteCountText(this.draft))
          .id('note-sheet-count')
          .fontSize(FS_META)
          .fontColor(isNoteOverLimit(this.draft) ? $r('app.color.danger') : $r('app.color.muted'))
      }.width('100%')
      FieldNote({ text: this.failure, tone: 'ERROR' })
      Button('保存')
        .id('note-sheet-save')
        .width('100%')
        .height(stackedAt(this.textScale.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
        .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
        .margin({ top: SPACE_S })
        .borderRadius(RADIUS_PILL)
        .fontSize(FS_VALUE)
        .fontWeight(FontWeight.Medium)
        .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
        .fontColor($r('app.color.on_ink'))
        .backgroundColor($r('app.color.ink_fill'))
        .enabled(!this.busy && !isNoteOverLimit(this.draft))
        .onClick((): void => { this.save(); })
    }
    .width('100%')
  }

  build() {
    if (stackedAt(this.textScale.fontScale)) {
      Column() {
        if (!this.confirmingDelete) {
          Column() {
            SheetHeader({
              title: noteSheetTitle(this.date, this.today),
              titleId: 'note-sheet-title',
              showDelete: this.hasSavedNote(),
              deleteId: 'note-sheet-delete',
              deleteLabel: '删除回向与备注',
              closeId: 'note-sheet-close',
              busy: this.busy,
              bottomGap: SPACE_M,
              onDelete: (): void => {
                this.getUIContext().animateTo(expandAnimation(), (): void => {
                  this.confirmingDelete = true;
                  this.failure = null;
                });
              },
              onClose: (): void => this.onDone(false, this.session),
            })
          }.width('100%').padding({ left: GUTTER, right: GUTTER })
        }
        Scroll() {
          Column() {
            if (this.confirmingDelete) {
              this.deleteConfirmBody()
            } else {
              this.editorBody()
            }
          }
          .width('100%')
          .padding({ left: GUTTER, right: GUTTER, bottom: 24 + (this.keyboardHeight > 0 ? this.keyboardHeight + SPACE_M : 0) })
        }
        .id('note-sheet-scroll')
        .width('100%')
        .layoutWeight(1)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring)
        .align(Alignment.Top)
      }
      .width('100%')
      .height('100%')
      .padding({ top: SPACE_L, bottom: 28 })
      .backgroundColor($r('app.color.surface'))
    } else {
      Column() {
        if (this.confirmingDelete) {
          this.deleteConfirmBody()
        } else {
          SheetHeader({
            title: noteSheetTitle(this.date, this.today),
            titleId: 'note-sheet-title',
            showDelete: this.hasSavedNote(),
            deleteId: 'note-sheet-delete',
            deleteLabel: '删除回向与备注',
            closeId: 'note-sheet-close',
            busy: this.busy,
            bottomGap: SPACE_M,
            onDelete: (): void => {
              this.getUIContext().animateTo(expandAnimation(), (): void => {
                this.confirmingDelete = true;
                this.failure = null;
              });
            },
            onClose: (): void => this.onDone(false, this.session),
          })
          this.editorBody()
        }
      }
      .width('100%')
      .padding({ top: SPACE_L, left: GUTTER, right: GUTTER, bottom: this.bottomAvoid() })
      .backgroundColor($r('app.color.surface'))
    }
  }
}
