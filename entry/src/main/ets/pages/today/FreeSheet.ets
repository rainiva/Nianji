import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { ChapterChoice, ScriptureChoice, FREE_EMPTY_LIBRARY, freeDeleteWarning, freeDateSegments, freeCaptionSegments } from '../../presentation/FreePanel';
import { GripSideAdapter, gripSideAdapter } from '../../infrastructure/GripSideAdapter';
import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FreeSheetFlow, FreeSheetState, FreeSheetView } from '../../presentation/FreeSheetFlow';
import { chapterLabel } from '../../presentation/Format';
import { SaveAction } from '../../presentation/RecordPanel';
import { ConfirmActions, OutlineWideButton } from '../form/FormParts';
import { appearEffect } from '../Motion';
import { Icon, ICON_CLOSE, ICON_PLUS } from '../Icon';
import {
  BUTTON_HEIGHT, FS_BODY, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH, STEPPER_LARGE,
  RADIUS_FIELD, RADIUS_PILL, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';

/** 自由选品只绑定流程状态；读取、草稿、保存与删除确认均由 FreeSheetFlow 持有。 */
@ComponentV2
export struct FreeSheet {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param date: string;
  @Require @Param today: string;
  @Require @Param session: number;
  @Require @Param flow: FreeSheetFlow;
  @Require @Param state: FreeSheetState;
  @Event onCreateScripture: (session: number) => void = (session: number): void => {};
  @Local view: FreeSheetView = 'EDIT';
  @Local grip: GripSideAdapter = gripSideAdapter;
  @Local scriptures: ScriptureChoice[] = [];
  @Local selectedScriptureId: string | null = null;
  @Local segmentUnit: string = '';
  @Local chapters: ChapterChoice[] = [];
  @Local selectedChapters: ChapterChoice[] = [];
  @Local counts: Map<string, number> = new Map<string, number>();
  @Local totalText: string = '共 0 品次';
  @Local action: SaveAction = { label: '选择品目后保存', enabled: false, danger: false };
  @Local busy: boolean = true;
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  @Local empty: boolean = false;
  private sheetHold: number | null = null;
  aboutToAppear(): void {
    if (this.sheetHold === null) this.sheetHold = gripSideAdapter.hold();
    this.stateChanged();
  }

  @Monitor('state')
  stateChanged(): void {
    const state = this.state;
    // 普通 TS 对象不深层观察；宿主整体替换状态，面板逐字段绑定 @Local。
    this.view = state.view;
    this.scriptures = state.scriptures;
    this.selectedScriptureId = state.scriptureId;
    this.segmentUnit = state.segmentUnit;
    this.chapters = state.chapters;
    this.counts = state.counts;
    this.selectedChapters = state.chapters.filter((chapter: ChapterChoice): boolean => state.counts.has(chapter.id));
    this.totalText = state.totalText;
    this.action = state.action;
    this.busy = state.busy;
    this.failure = state.failure;
    this.canRetry = state.canRetry;
    this.empty = state.empty;
  }

  aboutToDisappear(): void {
    this.releaseSheet();
    this.flow?.dispose();
  }

  private releaseSheet(): void {
    if (this.sheetHold !== null) {
      gripSideAdapter.release(this.sheetHold);
      this.sheetHold = null;
    }
  }

  @Builder
  header(): void {
    Row() {
      Column({ space: 4 }) {
        Text('自由选品').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text'))
        if (stackedAt(textScaleSignal.fontScale)) {
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(freeDateSegments(this.date, this.today), (segment: string): void => {
              Text(segment).maxLines(1).flexShrink(0).fontSize(FS_BODY).fontColor($r('app.color.muted'))
                .margin({ right: 4 })
            }, (segment: string): string => segment)
          }.width('100%').accessibilityGroup(true).accessibilityText(freeDateSegments(this.date, this.today).join(' '))
        } else {
          Text(freeDateSegments(this.date, this.today).join(' ')).fontSize(FS_BODY).fontColor($r('app.color.muted'))
        }
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Button({ type: ButtonType.Circle }) {
        Icon({ fixed: true, path: ICON_CLOSE, color: $r('app.color.text') })
      }
      .id('record-close').width(MIN_TOUCH).height(MIN_TOUCH).margin({ top: -12, right: -12 })
      .backgroundColor(Color.Transparent).accessibilityText('关闭面板')
      .onClick((): void => { this.releaseSheet(); this.flow?.close(); })
    }.width('100%').alignItems(VerticalAlign.Top)
    Text('临时诵读的品目，各填次数').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
      .margin({ top: 10, bottom: 12 })
  }

  @Builder
  scriptureChoices(): void {
    Scroll() {
      Row({ space: 8 }) {
        ForEach(this.scriptures, (scripture: ScriptureChoice, index: number): void => {
          Button(scripture.title)
            .id(`free-scripture-${index}`).height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH).constraintSize({ minHeight: MIN_TOUCH, minWidth: MIN_TOUCH })
            .padding({ left: 16, right: 16 }).fontSize(FS_BODY)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY }).borderRadius(RADIUS_PILL)
            .fontColor(this.selectedScriptureId === scripture.id ? $r('app.color.on_ink') : $r('app.color.text'))
            .backgroundColor(this.selectedScriptureId === scripture.id ? $r('app.color.ink') : $r('app.color.paper'))
            .accessibilityText(`${scripture.title}，${this.selectedScriptureId === scripture.id ? '已选中' : '未选'}`)
            .enabled(!this.busy)
            .onClick((): void => { this.flow?.selectScripture(scripture.id); })
        }, (scripture: ScriptureChoice): string => scripture.id)
      }
    }.width('100%').scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off)
      .align(Alignment.Start)
      .margin({ bottom: 12 })
  }

  @Builder
  chapterChoices(): void {
    // 普通字号保留列表高度；大字号释放内层滚动限制，由面板正文滚动完整展示。
    Scroll() {
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(this.chapters, (chapter: ChapterChoice): void => {
          // 按钮自带左右内边距，固定 48 宽时两位数会被省略成“…”，去掉内边距。
          Button(`${chapter.ordinal}`)
            .id(`free-chapter-${chapter.ordinal}`).width(MIN_TOUCH).height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH).constraintSize({ minHeight: MIN_TOUCH }).padding(0)
            .margin({ right: 6, bottom: 6 }).fontSize(FS_BODY)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY }).borderRadius(RADIUS_FIELD)
            .fontColor(this.counts.has(chapter.id) ? $r('app.color.on_ink') : $r('app.color.text'))
            .backgroundColor(this.counts.has(chapter.id) ? $r('app.color.ink') : $r('app.color.paper'))
            .accessibilityText(`${chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit)}，${this.counts.has(chapter.id) ? '已选中' : '未选'}`)
            .enabled(!this.busy && this.view === 'EDIT')
            .onClick((): void => { this.flow?.toggle(chapter.id); })
        }, (chapter: ChapterChoice): string => chapter.id)
      }.width('100%')
    }.width('100%').constraintSize({ maxHeight: stackedAt(textScaleSignal.fontScale) ? undefined : 162 })
      .scrollable(stackedAt(textScaleSignal.fontScale) ? ScrollDirection.None : ScrollDirection.Vertical)
      .scrollBar(BarState.Off).align(Alignment.Top)
    Scroll() {
      Column() {
        if (this.selectedChapters.length === 0) {
          Text('未选品目').fontSize(FS_BODY).fontColor($r('app.color.muted')).padding({ top: 16, bottom: 16 })
        }
        ForEach(this.selectedChapters, (chapter: ChapterChoice): void => {
          Flex({ direction: stackedAt(textScaleSignal.fontScale) ? FlexDirection.Column
            : (this.grip.side === 'LEFT' ? FlexDirection.RowReverse : FlexDirection.Row),
            alignItems: ItemAlign.Center }) {
            Text(chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit)).fontFamily(this.fonts.name).fontSize(FS_VALUE)
              .fontColor($r('app.color.text')).layoutWeight(stackedAt(textScaleSignal.fontScale) ? 0 : 1)
              .textAlign(!stackedAt(textScaleSignal.fontScale) && this.grip.side === 'LEFT' ? TextAlign.End : TextAlign.Start)
            if (stackedAt(textScaleSignal.fontScale)) {
              Text(`${this.counts.get(chapter.id) ?? 1}`).id(`free-count-${chapter.ordinal}`)
                .fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
            }
            Row({ space: stackedAt(textScaleSignal.fontScale) ? 24 : 4 }) {
            Button({ type: ButtonType.Circle }) {
              Icon({ path: 'M5 12 L19 12', color: $r('app.color.text'), iconSize: 20 })
            }.id(`free-minus-${chapter.ordinal}`).width(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : MIN_TOUCH)
              .height(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : BUTTON_HEIGHT)
              .border({ width: stackedAt(textScaleSignal.fontScale) ? 1 : 0, color: $r('app.color.control'), radius: stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE / 2 : undefined })
              .fontSize(FS_VALUE).fontColor($r('app.color.text')).backgroundColor(Color.Transparent)
              .accessibilityText(`${chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit)}减少一次`)
              .responseRegion(stackedAt(textScaleSignal.fontScale)
                ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION)
              .enabled(!this.busy && this.view === 'EDIT' && (this.counts.get(chapter.id) ?? 1) > 1)
              .onClick((): void => { this.flow?.step(chapter.id, -1); })
            if (!stackedAt(textScaleSignal.fontScale)) {
              Text(`${this.counts.get(chapter.id) ?? 1}`).id(`free-count-${chapter.ordinal}`)
                .fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
                .constraintSize({ minWidth: 24 }).textAlign(TextAlign.Center)
            }
            Button({ type: ButtonType.Circle }) {
              Icon({ path: ICON_PLUS, color: $r('app.color.text'), iconSize: 20 })
            }.id(`free-plus-${chapter.ordinal}`).width(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : MIN_TOUCH)
              .height(stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE : BUTTON_HEIGHT)
              .border({ width: stackedAt(textScaleSignal.fontScale) ? 1 : 0, color: $r('app.color.control'), radius: stackedAt(textScaleSignal.fontScale) ? STEPPER_LARGE / 2 : undefined })
              .fontSize(FS_VALUE).fontColor($r('app.color.text')).backgroundColor(Color.Transparent)
              .accessibilityText(`${chapterLabel(chapter.ordinal, chapter.title, this.segmentUnit)}增加一次`)
              .responseRegion(stackedAt(textScaleSignal.fontScale)
                ? { x: 0, y: 0, width: '100%', height: '100%' } : TOUCH_REGION).enabled(!this.busy && this.view === 'EDIT')
              .onClick((): void => { this.flow?.step(chapter.id, 1); })
            }.width(stackedAt(textScaleSignal.fontScale) ? '100%' : undefined).justifyContent(FlexAlign.Center)
              .margin({ left: !stackedAt(textScaleSignal.fontScale) && this.grip.side === 'RIGHT' ? 4 : 0,
                right: !stackedAt(textScaleSignal.fontScale) && this.grip.side === 'LEFT' ? 4 : 0 })
          }.width('100%')
            .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        }, (chapter: ChapterChoice): string => chapter.id)
      }.width('100%').alignItems(HorizontalAlign.Start)
    }.width('100%').height(stackedAt(textScaleSignal.fontScale) ? undefined : 108)
      .scrollable(stackedAt(textScaleSignal.fontScale) ? ScrollDirection.None : ScrollDirection.Vertical)
      .scrollBar(BarState.Off).align(Alignment.Top).margin({ top: 12 })
  }

  @Builder
  deleteConfirmation(): void {
    if (this.view === 'CONFIRM_DELETE') {
      Row({ space: 10 }) {
        Column({ space: 10 }) {
          Text(freeDeleteWarning(this.date, this.today)).fontSize(FS_BODY).fontColor($r('app.color.text')).width('100%')
          ConfirmActions({ confirmLabel: '删除', cancelId: 'record-delete-cancel', confirmId: 'record-delete-confirm',
            danger: true, canAct: !this.busy,
            onCancel: (): void => { this.flow?.cancelDelete(); }, onConfirm: (): void => { this.flow?.confirmDelete(); } })
        }.width('100%').alignItems(HorizontalAlign.Start)
      }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 }).margin({ top: 12 })
        .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice'))
        .transition(appearEffect())
    }
  }

  @Builder
  body(): void {
      if (this.busy) {
        Text('正在读取…').fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: 8 })
      }
      if (this.empty) {
        Text(FREE_EMPTY_LIBRARY)
          .fontSize(FS_BODY).fontColor($r('app.color.muted'))
        OutlineWideButton({
          label: '新建经典', icon: ICON_PLUS, buttonId: 'free-create-scripture',
          onTap: (): void => { this.releaseSheet(); this.onCreateScripture(this.session); },
        })
      } else if (this.scriptures.length > 0) {
        this.scriptureChoices()
        this.chapterChoices()
        if (stackedAt(textScaleSignal.fontScale)) {
          Flex({ wrap: FlexWrap.Wrap }) {
            ForEach(freeCaptionSegments(this.totalText), (segment: string): void => {
              Text(segment).maxLines(1).flexShrink(0).fontSize(FS_BODY).fontColor($r('app.color.muted'))
                .margin({ right: 4 })
            }, (segment: string): string => segment)
          }.width('100%').margin({ top: 12, bottom: 16 }).accessibilityGroup(true)
            .accessibilityText(freeCaptionSegments(this.totalText).join(' '))
        } else {
          Text(freeCaptionSegments(this.totalText).join(' ')).fontSize(FS_BODY).fontColor($r('app.color.muted'))
            .margin({ top: 12, bottom: 16 })
        }
        Button(this.action.label).id('free-save').width('100%')
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : WIDE_BUTTON_HEIGHT)
          .constraintSize({ minHeight: WIDE_BUTTON_HEIGHT })
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_VALUE })
          .padding(stackedAt(textScaleSignal.fontScale) ? { left: 16, right: 16, top: 12, bottom: 12 } : undefined)
          .fontSize(FS_VALUE).borderRadius(RADIUS_PILL)
          .fontColor(this.action.danger ? $r('app.color.danger') : $r('app.color.on_ink'))
          .backgroundColor(this.action.danger ? Color.Transparent : $r('app.color.ink'))
          .border({ width: this.action.danger ? 1 : 0, color: $r('app.color.danger'), radius: RADIUS_PILL })
          .enabled(this.action.enabled && this.view === 'EDIT')
          .onClick((): void => { this.flow?.primary(); })
        this.deleteConfirmation()
      }
      if (this.failure !== null) {
        Row({ space: 10 }) {
          Text(this.failure).fontSize(FS_BODY).fontColor($r('app.color.danger')).layoutWeight(1)
          if (this.canRetry) {
            Button('重试').id('record-retry').height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH).constraintSize({ minHeight: MIN_TOUCH }).fontSize(FS_BODY)
            .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
              .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent).enabled(!this.busy)
              .onClick((): void => { this.flow?.retry(); })
          }
        }.width('100%').margin({ top: 12 })
          .transition(appearEffect())
      }
  }

  build() {
    if (stackedAt(textScaleSignal.fontScale)) {
      Column() {
        Column() { this.header() }.width('100%').alignItems(HorizontalAlign.Start)
        // 标题留在滚动区外，正文占满 LARGE 面板的剩余高度。
        Scroll() {
          Column() { this.body() }.width('100%').alignItems(HorizontalAlign.Start)
            .padding({ bottom: 24 })
        }.id('free-scroll').width('100%').scrollBar(BarState.Off).align(Alignment.Top)
          .layoutWeight(1)
      }.width('100%').height('100%').alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: 28 })
    } else {
      Column() {
        this.header()
        this.body()
      }.width('100%').alignItems(HorizontalAlign.Start)
        .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: 28 })
    }
  }
}
