import { ChapterChoice, ScriptureChoice } from '../../presentation/FreePanel';
import { FreeSheetFlow, FreeSheetState, FreeSheetView } from '../../presentation/FreeSheetFlow';
import { monthDay } from '../../presentation/Format';
import { SaveAction } from '../../presentation/RecordPanel';
import { Icon, ICON_CLOSE, ICON_PLUS } from '../Icon';
import {
  BUTTON_HEIGHT, FONT_KAI, FS_BODY, FS_NOTE, FS_SECTION, FS_VALUE, GUTTER, MIN_TOUCH,
  RADIUS_FIELD, RADIUS_PILL, TOUCH_REGION, WIDE_BUTTON_HEIGHT
} from '../Theme';

/** 自由选品只绑定流程状态；读取、草稿、保存与删除确认均由 FreeSheetFlow 持有。 */
@ComponentV2
export struct FreeSheet {
  @Require @Param date: string;
  @Require @Param today: string;
  @Require @Param session: number;
  @Require @Param flow: FreeSheetFlow;
  @Require @Param state: FreeSheetState;
  @Event onCreateScripture: (session: number) => void = (session: number): void => {};
  @Local view: FreeSheetView = 'EDIT';
  @Local scriptures: ScriptureChoice[] = [];
  @Local selectedScriptureId: string | null = null;
  @Local chapters: ChapterChoice[] = [];
  @Local selectedChapters: ChapterChoice[] = [];
  @Local counts: Map<string, number> = new Map<string, number>();
  @Local totalText: string = '共 0 品次';
  @Local action: SaveAction = { label: '选择品目后保存', enabled: false, danger: false };
  @Local busy: boolean = true;
  @Local failure: string | null = null;
  @Local canRetry: boolean = false;
  @Local empty: boolean = false;
  aboutToAppear(): void {
    this.stateChanged();
  }

  @Monitor('state')
  stateChanged(): void {
    const state = this.state;
    // 普通 TS 对象不深层观察；宿主整体替换状态，面板逐字段绑定 @Local。
    this.view = state.view;
    this.scriptures = state.scriptures;
    this.selectedScriptureId = state.scriptureId;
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
    this.flow?.dispose();
  }

  @Builder
  header(): void {
    Row() {
      Column({ space: 4 }) {
        Text('自由选品').fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text'))
        Text(`${monthDay(this.date)}${this.date === this.today ? ' 今天' : ''}`)
          .fontSize(FS_BODY).fontColor($r('app.color.muted'))
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Button({ type: ButtonType.Circle }) {
        Icon({ path: ICON_CLOSE, color: $r('app.color.text') })
      }
      .id('record-close').width(MIN_TOUCH).height(MIN_TOUCH).margin({ top: -12, right: -12 })
      .backgroundColor(Color.Transparent).accessibilityText('关闭面板')
      .onClick((): void => { this.flow?.close(); })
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
            .id(`free-scripture-${index}`).height(MIN_TOUCH).constraintSize({ minWidth: MIN_TOUCH })
            .padding({ left: 16, right: 16 }).fontSize(FS_BODY).borderRadius(RADIUS_PILL)
            .fontColor(this.selectedScriptureId === scripture.id ? $r('app.color.on_ink') : $r('app.color.text'))
            .backgroundColor(this.selectedScriptureId === scripture.id ? $r('app.color.ink') : $r('app.color.paper'))
            .accessibilityText(`${scripture.title}，${this.selectedScriptureId === scripture.id ? '已选中' : '未选'}`)
            .enabled(!this.busy)
            .onClick((): void => { this.flow?.selectScripture(scripture.id); })
        }, (scripture: ScriptureChoice): string => scripture.id)
      }
    }.width('100%').scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off)
      .margin({ bottom: 12 })
  }

  @Builder
  chapterChoices(): void {
    // 仅两个内容区固定高度；选品数量变化不抬高面板，也不裁掉按钮和确认行。
    Scroll() {
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(this.chapters, (chapter: ChapterChoice): void => {
          Button(`${chapter.ordinal}`)
            .id(`free-chapter-${chapter.ordinal}`).width(MIN_TOUCH).height(MIN_TOUCH)
            .margin({ right: 6, bottom: 6 }).fontSize(FS_BODY).borderRadius(RADIUS_FIELD)
            .fontColor(this.counts.has(chapter.id) ? $r('app.color.on_ink') : $r('app.color.text'))
            .backgroundColor(this.counts.has(chapter.id) ? $r('app.color.ink') : $r('app.color.paper'))
            .accessibilityText(`第${chapter.ordinal}品 ${chapter.title}，${this.counts.has(chapter.id) ? '已选中' : '未选'}`)
            .enabled(!this.busy && this.view === 'EDIT')
            .onClick((): void => { this.flow?.toggle(chapter.id); })
        }, (chapter: ChapterChoice): string => chapter.id)
      }.width('100%')
    }.width('100%').height(162).scrollBar(BarState.Off).align(Alignment.Top)
    Scroll() {
      Column() {
        if (this.selectedChapters.length === 0) {
          Text('未选品目').fontSize(FS_BODY).fontColor($r('app.color.muted')).padding({ top: 16, bottom: 16 })
        }
        ForEach(this.selectedChapters, (chapter: ChapterChoice): void => {
          Row({ space: 4 }) {
            Text(`第${chapter.ordinal}品 ${chapter.title}`).fontFamily(FONT_KAI).fontSize(FS_VALUE)
              .fontColor($r('app.color.text')).layoutWeight(1)
            Button({ type: ButtonType.Circle }) {
              Icon({ path: 'M5 12 L19 12', color: $r('app.color.text'), iconSize: 20 })
            }.id(`free-minus-${chapter.ordinal}`).width(MIN_TOUCH).height(MIN_TOUCH)
              .fontSize(FS_VALUE).fontColor($r('app.color.text')).backgroundColor(Color.Transparent)
              .accessibilityText(`第${chapter.ordinal}品减少一次`)
              .enabled(!this.busy && this.view === 'EDIT' && (this.counts.get(chapter.id) ?? 1) > 1)
              .onClick((): void => { this.flow?.step(chapter.id, -1); })
            Text(`${this.counts.get(chapter.id) ?? 1}`).id(`free-count-${chapter.ordinal}`)
              .fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.text'))
              .constraintSize({ minWidth: 24 }).textAlign(TextAlign.Center)
            Button({ type: ButtonType.Circle }) {
              Icon({ path: ICON_PLUS, color: $r('app.color.text'), iconSize: 20 })
            }.id(`free-plus-${chapter.ordinal}`).width(MIN_TOUCH).height(MIN_TOUCH)
              .fontSize(FS_VALUE).fontColor($r('app.color.text')).backgroundColor(Color.Transparent)
              .accessibilityText(`第${chapter.ordinal}品增加一次`).enabled(!this.busy && this.view === 'EDIT')
              .onClick((): void => { this.flow?.step(chapter.id, 1); })
          }.width('100%').padding({ top: 4, bottom: 4 })
            .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
        }, (chapter: ChapterChoice): string => chapter.id)
      }.width('100%').alignItems(HorizontalAlign.Start)
    }.width('100%').height(120).scrollBar(BarState.Off).align(Alignment.Top).margin({ top: 12 })
  }

  @Builder
  deleteConfirmation(): void {
    if (this.view === 'CONFIRM_DELETE') {
      Row({ space: 10 }) {
        Text(`删除${monthDay(this.date)}的自由记录？`).fontSize(FS_BODY).fontColor($r('app.color.text')).layoutWeight(1)
        Button('取消').id('record-delete-cancel').height(BUTTON_HEIGHT).padding({ left: 8, right: 8 })
          .fontSize(FS_BODY).fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
          .responseRegion(TOUCH_REGION).enabled(!this.busy).onClick((): void => { this.flow?.cancelDelete(); })
        Button('删除').id('record-delete-confirm').height(BUTTON_HEIGHT).padding({ left: 14, right: 14 })
          .fontSize(FS_BODY).fontColor($r('app.color.danger')).backgroundColor(Color.Transparent)
          .border({ width: 1, color: $r('app.color.danger'), radius: RADIUS_PILL }).borderRadius(RADIUS_PILL)
          .responseRegion(TOUCH_REGION).enabled(!this.busy).onClick((): void => { this.flow?.confirmDelete(); })
      }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 }).margin({ top: 12 })
        .borderRadius(RADIUS_FIELD).backgroundColor($r('app.color.notice'))
    }
  }

  @Builder
  sheetBody(): void {
    Column() {
      this.header()
      if (this.busy) {
        Text('正在读取…').fontSize(FS_NOTE).fontColor($r('app.color.muted')).margin({ bottom: 8 })
      }
      if (this.empty) {
        Text('还没有经典。先在新建日课里建一部，或从选择经典页新建')
          .fontSize(FS_BODY).fontColor($r('app.color.muted'))
        Button('新建经典').id('free-create-scripture').height(MIN_TOUCH).fontSize(FS_BODY)
          .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
          .onClick((): void => { this.onCreateScripture(this.session); })
      } else if (this.scriptures.length > 0) {
        this.scriptureChoices()
        this.chapterChoices()
        Text(`${this.totalText} · 不计入顺序通读`).fontSize(FS_BODY).fontColor($r('app.color.muted'))
          .margin({ top: 12, bottom: 16 })
        Button(this.action.label).id('free-save').width('100%').height(WIDE_BUTTON_HEIGHT)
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
            Button('重试').id('record-retry').height(MIN_TOUCH).fontSize(FS_BODY)
              .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent).enabled(!this.busy)
              .onClick((): void => { this.flow?.retry(); })
          }
        }.width('100%').margin({ top: 12 })
      }
    }.width('100%').alignItems(HorizontalAlign.Start)
      .padding({ top: 24, left: GUTTER, right: GUTTER, bottom: 28 })
  }

  build() {
    // 小屏或大字号下允许整体滚动；按钮和确认行不在两个固定高度区内。
    Scroll() {
      this.sheetBody()
    }.width('100%').scrollBar(BarState.Off)
  }
}
