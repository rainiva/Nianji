import { safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { LengthMetrics } from '@kit.ArkUI';
import type { ChapterRecord } from '../../application/ScriptureRepository';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { BuiltinScripture, BUILTIN_SCRIPTURES } from '../../domain/BuiltinScriptures';
import {
  buildScriptureSpec, builtinFilledHint, builtinForm, builtinRowLabel, builtinSize, ChapterDraft, lockHint,
  pastedTitles, pasteMismatch, resizeTitles, scriptureDeleteBlocked, scriptureDeleteConfirm, scriptureDeleteNote,
  scriptureDeleteTitle, shownUnit, ScriptureField, ScriptureFieldError, ScriptureFormFill, SEGMENT_UNITS
} from '../../presentation/ScriptureForm';
import { pressFeedback } from '../PressFeedback';
import { ActionRow, ConfirmSheetBody } from '../form/ConfirmSheet';
import {
  FIELD_FRAME_FOCUSED, FIELD_FRAME_REST, FieldLabel, FieldNote, FormField, LoadFailure, OutlineExpandButton,
  OutlineWideButton, SAVE_BAR_FLAT, SAVE_BAR_RAISED, UnitChip
} from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import {
  BUTTON_HEIGHT, FS_BODY, FS_NAME, FS_NOTE, FS_VALUE, GUTTER, MIN_TOUCH, RADIUS_PILL, RADIUS_SHEET, SPACE_L, SPACE_M,
  SPACE_S, SPACE_XS, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';
import { appearEffect, expandAnimation, expandEffect } from '../Motion';

export interface ScriptureEditParam {
  scriptureId: string | null;
}

/** 经典整页表单；段名草稿由展示层生成，结构锁定仍由服务在保存时核对。 */
@ComponentV2
export struct ScriptureEditPage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local scriptureId: string | null = null;
  @Local title: string = '';
  @Local unit: string = '品';
  @Local count: string = '';
  @Local customUnit: boolean = false;
  @Local draft: ChapterDraft = { titles: [], edited: [] };
  @Local locked: boolean = false;
  @Local deleteBlocked: string | null = null; // 被日课引用：说明是哪几项，不显示“删除”
  @Local freeDays: number = 0;
  @Local ready: boolean = false;
  @Local busy: boolean = false;
  // 表单内容是否还压在保存栏下：决定保存栏是否浮起投影；顶部滚动时开启渐进柔雾。
  @Local barRaised: boolean = false;
  @Local headerHeight: number = 60;
  @Local topFog: boolean = false;
  private formScroller: Scroller = new Scroller();

  private updateScrollChrome(): void {
    this.barRaised = !this.formScroller.isAtEnd();
    const offset = this.formScroller.currentOffset();
    if (offset === undefined) return;
    const next = offset.yOffset > 2;
    if (next !== this.topFog) this.topFog = next;
  }
  @Local pasteShown: boolean = false;
  @Local pasteText: string = '';
  @Local pasteFocused: boolean = false;
  @Local pasteError: string | null = null;
  @Local fieldError: ScriptureFieldError | null = null;
  @Local failure: string | null = null;
  @Local deleteShown: boolean = false;
  @Local deleteOptions: SheetOptions = {};
  private deleteSession: number = 0;
  // 只在新建时出现：内置名单是否展开，以及填入后名称下方的提示（改名称即消失）。
  @Local builtinShown: boolean = false;
  @Local builtinHint: string | null = null;

  private async load(): Promise<void> {
    if (this.scriptureId === null) {
      this.ready = true;
      return;
    }
    this.failure = null;
    try {
      const services = await appServices();
      const view = await services.scriptures.getScripture(this.scriptureId);
      this.title = view.scripture.title;
      this.unit = view.scripture.segmentUnit;
      this.count = `${view.scripture.chapters.length}`;
      this.customUnit = !SEGMENT_UNITS.includes(this.unit);
      this.locked = view.locked;
      const usage = await services.scriptures.getUsage(this.scriptureId);
      this.deleteBlocked = scriptureDeleteBlocked(usage.tasks, await services.settings.today());
      this.freeDays = usage.freeDays;
      const draft: ChapterDraft = {
        titles: view.scripture.chapters.map((chapter: ChapterRecord): string => chapter.title),
        edited: view.scripture.chapters.map((): boolean => true),
      };
      this.draft = draft;
      this.ready = true;
    } catch (error) {
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private errorFor(field: ScriptureField): string | null {
    return this.fieldError !== null && this.fieldError.field === field ? this.fieldError.message : null;
  }

  private resize(): void {
    // 无效段数交给表单校验；不要把小数传给段名生成器。
    const count = /^\d+$/.test(this.count.trim()) ? Number(this.count) : 0;
    this.draft = resizeTitles(this.draft, count, this.unit);
  }

  private rename(index: number, title: string): void {
    // ChapterDraft 是普通对象，替换整个值才能让 V2 子组件收到更新。
    const next: ChapterDraft = {
      titles: this.draft.titles.slice(), edited: this.draft.edited.slice(),
      rememberedTitles: this.draft.rememberedTitles,
    };
    next.titles[index] = title;
    next.edited[index] = true;
    this.draft = next;
  }

  private applyPaste(): void {
    this.dismissDelete();
    const titles = pastedTitles(this.pasteText);
    this.pasteError = null;
    if (this.locked && titles.length !== this.draft.titles.length) {
      this.pasteError = pasteMismatch(this.draft.titles.length);
      return;
    }
    const next: ChapterDraft = { titles: titles, edited: titles.map((): boolean => true) };
    this.draft = next;
    this.count = `${titles.length}`;
    this.pasteShown = false;
  }

  /** 选中一项内置经典：整张表单被替换，名单与粘贴区一并收起；不弹确认。 */
  private fillBuiltin(item: BuiltinScripture): void {
    const fill: ScriptureFormFill = builtinForm(item);
    this.getUIContext().animateTo(expandAnimation(), (): void => {
      this.title = fill.title;
      this.unit = fill.unit;
      this.count = fill.countText;
      this.customUnit = fill.customUnit;
      this.draft = fill.draft;
      this.fieldError = null;
      this.pasteError = null;
      this.pasteShown = false;
      this.builtinShown = false;
      this.builtinHint = builtinFilledHint(item);
    });
  }

  private async save(): Promise<void> {
    if (this.busy || !this.ready) return;
    const result = buildScriptureSpec(this.title, this.unit, this.count, this.draft.titles);
    this.fieldError = result.error;
    this.failure = null;
    if (result.spec === null) return;
    this.busy = true;
    try {
      const services = await appServices();
      let id = this.scriptureId;
      if (id === null) {
        id = await services.scriptures.createScripture(result.spec);
      } else {
        await services.scriptures.updateScripture(id, result.spec);
      }
      this.stack.pop(id);
    } catch (error) {
      this.failure = errorMessage(error as Error, 'SCRIPTURE');
    } finally {
      this.busy = false;
    }
  }

  private openDeleteSheet(): void {
    const session = ++this.deleteSession;
    this.failure = null;
    const options: SheetOptions = {
      height: SheetSize.FIT_CONTENT,
      dragBar: true,
      showClose: false,
      backgroundColor: $r('app.color.surface'),
      radius: LengthMetrics.vp(RADIUS_SHEET),
      maskColor: $r('app.color.scrim'),
      onDisappear: (): void => {
        if (session === this.deleteSession) this.deleteShown = false;
      },
    };
    this.deleteOptions = options;
    this.deleteShown = true;
  }

  private dismissDelete(): void {
    if (!this.deleteShown) return;
    this.deleteShown = false;
  }

  private async deleteScripture(): Promise<void> {
    const id = this.scriptureId;
    if (id === null || this.deleteBlocked !== null || this.busy || !this.ready) return;
    this.busy = true;
    this.failure = null;
    try {
      const services = await appServices();
      // 可见性只是界面提示；服务在删除事务里复查引用，防止列表载入后新增的引用被漏掉。
      await services.scriptures.deleteScripture(id);
      this.deleteShown = false;
      this.stack.pop('deleted');
    } catch (error) {
      this.failure = errorMessage(error as Error, 'SCRIPTURE');
    } finally {
      this.busy = false;
    }
  }

  @Builder
  deleteConfirmSheet(): void {
    ConfirmSheetBody({
      title: scriptureDeleteTitle(this.title),
      note: scriptureDeleteConfirm(this.freeDays),
      confirmLabel: '确认删除',
      confirmId: 'scripture-delete-confirm',
      cancelId: 'scripture-delete-cancel',
      danger: true,
      hold: this.freeDays > 0,
      canAct: !this.busy,
      failure: this.failure,
      onCancel: (): void => this.dismissDelete(),
      onConfirm: (): void => { this.deleteScripture(); },
    })
  }

  build() {
    NavDestination() {
      Column() {
        Stack({ alignContent: Alignment.Top }) {
          Scroll(this.formScroller) {
            Column() {
              Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
              if (this.locked) {
                Text(lockHint(this.locked) as string)
                  .fontSize(FS_BODY).fontColor($r('app.color.muted')).width('100%')
                  .padding({ left: 10, top: 2, bottom: 2 })
                  .border({ width: { left: 2 }, color: $r('app.color.control') }).margin({ bottom: SPACE_M })
              }
              if (this.scriptureId === null) {
                Column() {
                  OutlineExpandButton({ label: '从常用经典填入', buttonId: 'scripture-builtin', expanded: this.builtinShown,
                    onTap: (): void => {
                      this.getUIContext().animateTo(expandAnimation(), (): void => { this.builtinShown = !this.builtinShown; });
                    } })
                  if (this.builtinShown) {
                    Column() {
                      ForEach(BUILTIN_SCRIPTURES, (item: BuiltinScripture, index: number): void => {
                        Row({ space: SPACE_S }) {
                          Text(item.title).fontFamily(this.fonts.name).fontSize(FS_NAME).fontColor($r('app.color.text'))
                            .layoutWeight(1)
                          Text(builtinSize(item)).fontSize(FS_NOTE).fontColor($r('app.color.muted')).flexShrink(0)
                        }
                        .id(`scripture-builtin-${index}`)
                        .width('calc(100% + 20vp)').margin({ left: -10, right: -10 })
                        .constraintSize({ minHeight: MIN_TOUCH }).padding({ left: 10, right: 10, top: 10, bottom: 10 })
                        .accessibilityGroup(true).accessibilityText(builtinRowLabel(item))
                        .onClick((): void => this.fillBuiltin(item))
                        .attributeModifier(pressFeedback)
                      }, (item: BuiltinScripture): string => item.id)
                    }.width('100%').margin({ top: SPACE_XS }).transition(expandEffect())
                  }
                }.width('100%').margin({ bottom: SPACE_M })
              }
              Column() {
                FieldLabel({ title: '名称' })
                FormField({ fieldId: 'scripture-title', text: this.title, placeholder: '如：法华经', onInput: (value: string): void => {
                  this.dismissDelete();
                  // 程序填入名称也会触发 onChange（2026-11-20 真机实测）；只有用户改成别的名称才收起提示。
                  if (value !== this.title) this.builtinHint = null;
                  this.title = value;
                } })
                if (this.builtinHint !== null) {
                  Text(this.builtinHint).id('scripture-builtin-hint').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                    .margin({ top: SPACE_XS }).transition(appearEffect())
                }
                FieldNote({ text: this.errorFor('title'), tone: 'ERROR' })
              }.alignItems(HorizontalAlign.Start).margin({ bottom: SPACE_M })

              Column() {
                FieldLabel({ title: '分段单位', detail: this.locked ? ' · 已锁定' : '' })
                Flex({ wrap: FlexWrap.Wrap, space: { main: LengthMetrics.vp(SPACE_S), cross: LengthMetrics.vp(8) } }) {
                  ForEach(SEGMENT_UNITS, (choice: string, index: number): void => {
                    UnitChip({ label: choice, chipId: `scripture-unit-${index}`, selected: !this.customUnit && this.unit === choice,
                      onSelect: (): void => {
                        this.dismissDelete();
                        this.getUIContext().animateTo(expandAnimation(), (): void => {
                          this.customUnit = false;
                          this.unit = choice;
                          this.resize();
                        });
                      } })
                  }, (choice: string): string => choice)
                  UnitChip({ label: '自填', chipId: 'scripture-unit-choice-custom', selected: this.customUnit,
                    onSelect: (): void => {
                      this.dismissDelete();
                      this.getUIContext().animateTo(expandAnimation(), (): void => {
                        this.customUnit = true;
                        this.unit = '';
                        this.resize();
                      });
                    } })
                }.margin({ bottom: SPACE_S })
                if (this.customUnit) {
                  FormField({ fieldId: 'scripture-unit-custom', text: this.unit, placeholder: '填写单位', onInput: (value: string): void => {
                    this.dismissDelete();
                    this.unit = value;
                    this.resize();
                  } }).transition(expandEffect())
                }
                FieldNote({ text: this.errorFor('unit'), tone: 'ERROR' })
              }
              .alignItems(HorizontalAlign.Start).margin({ bottom: SPACE_M }).enabled(!this.locked).opacity(this.locked ? 0.7 : 1)

              Column() {
                FieldLabel({ title: '段数', detail: this.locked ? ' · 已锁定' : '' })
                FormField({ fieldId: 'scripture-count', text: this.count, placeholder: '填写段数', numeric: true,
                  onInput: (value: string): void => {
                    this.dismissDelete();
                    this.count = value;
                    this.resize();
                  } })
                FieldNote({ text: this.errorFor('count'), tone: 'ERROR' })
              }
              .alignItems(HorizontalAlign.Start).margin({ bottom: SPACE_M }).enabled(!this.locked).opacity(this.locked ? 0.7 : 1)

              Row() {
                Text(`各${shownUnit(this.unit)}名称，可逐个修改`)
                  .fontSize(FS_NOTE).fontWeight(FontWeight.Medium).fontColor($r('app.color.label')).layoutWeight(1)
                Button(`粘贴${shownUnit(this.unit)}名`).id('scripture-paste').height(stackedAt(textScaleSignal.fontScale) ? undefined : BUTTON_HEIGHT)
                  .constraintSize({ minHeight: stackedAt(textScaleSignal.fontScale) ? MIN_TOUCH : BUTTON_HEIGHT })
                  .fontSize(FS_BODY).padding({ left: SPACE_S, right: 0 })
                  .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY }).fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
                  .responseRegion(stackedAt(textScaleSignal.fontScale)
                    ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
                  .onClick((): void => {
                    this.dismissDelete();
                    this.getUIContext().animateTo(expandAnimation(), (): void => { this.pasteShown = !this.pasteShown; });
                  })
              }.width('100%').margin({ bottom: SPACE_XS })
              if (this.pasteShown) {
                Column() {
                  TextArea({ text: this.pasteText, placeholder: `一行一个${shownUnit(this.unit)}名，空行会忽略` })
                    .id('scripture-paste-input').width('100%').height(160)
                    .barState(BarState.Off)
                    .fontSize(FS_VALUE).fontColor($r('app.color.text')).caretColor($r('app.color.ink'))
                    .placeholderColor($r('app.color.placeholder')).backgroundColor(Color.Transparent)
                    .attributeModifier(this.pasteFocused ? FIELD_FRAME_FOCUSED : FIELD_FRAME_REST)
                    .onFocus((): void => {
                      this.pasteFocused = true;
                    })
                    .onBlur((): void => { this.pasteFocused = false; })
                    .onDisAppear((): void => { this.pasteFocused = false; })
                    .onChange((value: string): void => { this.dismissDelete(); this.pasteText = value; })
                  FieldNote({ text: this.pasteError, tone: 'ERROR' })
                  OutlineWideButton({ label: '填入', buttonId: 'scripture-paste-apply',
                    onTap: (): void => this.applyPaste() }).margin({ top: SPACE_M })
                }.width('100%').alignItems(HorizontalAlign.Start).margin({ bottom: SPACE_S }).transition(expandEffect())
              }
              FieldNote({ text: this.errorFor('chapters'), tone: 'ERROR' })
              ForEach(this.draft.titles, (title: string, index: number): void => {
                // 并排时标签与输入框上下居中；大字号改上下排列时标签顶左。
                Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column : FlexDirection.Row,
                  alignItems: stackedAt(textScaleSignal.fontScale) ? ItemAlign.Start : ItemAlign.Center,
                  space: { main: LengthMetrics.vp(SPACE_S) } }) {
                  Text(`第${index + 1}${shownUnit(this.unit)}`).width(stackedAt(textScaleSignal.fontScale) ? '100%' : 56).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                  FormField({ fieldId: `chapter-title-${index}`, text: this.draft.titles[index], onInput: (value: string): void => {
                    this.dismissDelete();
                    this.rename(index, value);
                  } })
                    .layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
                    .width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined)
                }.width('100%').margin({ bottom: SPACE_S })
              }, (title: string, index: number): string => `${index}`)
              if (this.scriptureId !== null && this.ready) {
                Column() {
                  if (this.deleteBlocked === null) {
                    ActionRow({
                      rowId: 'scripture-delete',
                      title: '删除这部经典',
                      note: scriptureDeleteNote(this.freeDays),
                      danger: true,
                      onOpen: (): void => this.openDeleteSheet(),
                    })
                  } else {
                    Text(this.deleteBlocked as string).id('scripture-delete-blocked')
                      .fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ top: SPACE_M, bottom: SPACE_M })
                  }
                }
                .width('100%').alignItems(HorizontalAlign.Start).margin({ top: SPACE_L })
                .padding({ top: SPACE_S })
                .border({ width: { top: 1 }, color: $r('app.color.rule') })
              }
            }
            .width('100%').alignItems(HorizontalAlign.Start)
            .enabled(this.ready && !this.busy)
            .padding({ left: GUTTER, right: GUTTER, top: 4, bottom: 16 })
            .onAreaChange((): void => this.updateScrollChrome())
          }
          .id('scripture-form').width('100%').height('100%').scrollBar(BarState.Off).align(Alignment.Top)
          .onDidScroll((): void => this.updateScrollChrome()).onAreaChange((): void => this.updateScrollChrome())

          PageHeader({
            title: this.scriptureId === null ? '新建经典' : '编辑经典',
            fog: true,
            topFog: this.topFog,
            onHeaderHeight: (height: number): void => { this.headerHeight = height; },
            onBack: (): void => { this.stack.pop(); },
          })
        }.layoutWeight(1).width('100%')

        Column() {
          if (!this.ready && this.failure !== null) {
            LoadFailure({ message: this.failure, onRetry: (): void => { this.load(); } })
          } else {
            FieldNote({ text: this.deleteShown ? null : this.failure, tone: 'ERROR' })
          }
          Button('保存').id('scripture-save').width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
            .borderRadius(RADIUS_PILL).fontSize(FS_VALUE)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE }).fontWeight(FontWeight.Medium)
            .fontColor($r('app.color.on_ink')).backgroundColor($r('app.color.ink_fill'))
            .enabled(this.ready && !this.busy)
            .margin({ top: this.failure !== null ? SPACE_M : 0 })
            .onClick((): void => { this.save(); })
        }
        .width('100%').alignItems(HorizontalAlign.Start)
        .padding({ left: GUTTER, right: GUTTER, top: 12, bottom: 20 + safeAreaSignal.bottom })
        .attributeModifier(this.barRaised ? SAVE_BAR_RAISED : SAVE_BAR_FLAT)
      }.width('100%').height('100%')
      .bindSheet(this.deleteShown, this.deleteConfirmSheet(), this.deleteOptions)
    }
    .hideTitleBar(true).backgroundColor($r('app.color.paper'))
    .onReady((context: NavDestinationContext): void => {
      this.headerHeight = 60 + safeAreaSignal.top;
      const param = context.pathInfo.param as ScriptureEditParam;
      this.scriptureId = param.scriptureId;
      this.load();
    })
    .onBackPressed((): boolean => {
      if (this.deleteShown) { this.deleteShown = false; return true; }
      this.stack.pop();
      return true;
    })
  }
}
