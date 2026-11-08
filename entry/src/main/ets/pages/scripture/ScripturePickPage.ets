import type { ChapterRecord, ScriptureRecord } from '../../application/ScriptureRepository';
import type { ScriptureView } from '../../application/ScriptureService';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { FieldNote } from '../form/FormParts';
import { Icon, ICON_BACK } from '../Icon';
import { BUTTON_HEIGHT, FONT_KAI, FS_BODY, FS_NAME, FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH, RADIUS_FIELD, TOUCH_REGION } from '../Theme';
import type { ScriptureEditParam } from './ScriptureEditPage';

export interface ScripturePickParam {
  mode: 'SCRIPTURE' | 'CHAPTER' | 'MANAGE';
}

export interface ScripturePickResult {
  scriptureId: string;
  title: string;
  segmentUnit: string;
  chapterCount: number;
  chapterId: string | null;
  chapterOrdinal: number | null;
  chapterTitle: string | null;
}

/** 选择经典、其中一段或管理经典；新建、编辑仍由经典页调用同一个服务入口。 */
@ComponentV2
export struct ScripturePickPage {
  @Param stack: NavPathStack = new NavPathStack();
  @Local mode: 'SCRIPTURE' | 'CHAPTER' | 'MANAGE' = 'SCRIPTURE';
  @Local scriptures: ScriptureView[] = [];
  @Local expandedId: string | null = null;
  @Local failure: string | null = null;
  @Local loaded: boolean = false;
  @Local listVersion: number = 0;
  private createdId: string | null = null;

  private async load(): Promise<void> {
    this.failure = null;
    try {
      const services = await appServices();
      this.scriptures = await services.scriptures.listScriptures();
      // 服务返回普通对象；重读后重建行，避免 ForEach 沿用同 id 的旧名称与品目闭包。
      this.listVersion++;
      this.loaded = true;
      // 返回新建结果后先重读，选中结果才能包含保存后的名称、单位与品目。
      const createdId = this.createdId;
      this.createdId = null;
      if (createdId !== null && this.mode !== 'MANAGE') {
        const created = this.scriptures.find((view: ScriptureView): boolean => view.scripture.id === createdId);
        if (created !== undefined) this.choose(created.scripture);
      }
    } catch (error) {
      this.failure = errorMessage(error as Error, 'LOAD');
    }
  }

  private choose(scripture: ScriptureRecord): void {
    if (this.mode === 'MANAGE') {
      this.edit(scripture.id);
      return;
    }
    if (this.mode === 'CHAPTER') {
      this.expandedId = this.expandedId === scripture.id ? null : scripture.id;
      return;
    }
    this.finish(scripture, null);
  }

  private finish(scripture: ScriptureRecord, chapter: ChapterRecord | null): void {
    const result: ScripturePickResult = {
      scriptureId: scripture.id, title: scripture.title, segmentUnit: scripture.segmentUnit,
      chapterCount: scripture.chapters.length, chapterId: chapter === null ? null : chapter.id,
      chapterOrdinal: chapter === null ? null : chapter.ordinal, chapterTitle: chapter === null ? null : chapter.title,
    };
    this.stack.pop(result);
  }

  private edit(scriptureId: string | null): void {
    const param: ScriptureEditParam = { scriptureId: scriptureId };
    this.stack.pushPathByName('scripture-edit', param, (info: PopInfo): void => {
      if (this.mode !== 'MANAGE' && scriptureId === null && typeof info.result === 'string' && info.result !== '') {
        this.createdId = info.result;
      }
    });
  }

  build() {
    NavDestination() {
      Column() {
        Row({ space: 4 }) {
          Button({ type: ButtonType.Circle }) {
            Icon({ path: ICON_BACK, color: $r('app.color.ink') })
          }
          .width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent)
          .accessibilityText('返回')
          .onClick((): void => { this.stack.pop(); })
          Text(this.mode === 'MANAGE' ? '经典' : (this.mode === 'CHAPTER' ? '选择经典与品' : '选择经典'))
            .fontFamily(FONT_KAI).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }
        .width('100%').padding({ left: 12, right: 12, top: 4, bottom: 8 })

        List() {
          if (this.failure !== null) {
            ListItem() {
              Column() {
                FieldNote({ text: this.failure, tone: 'ERROR' })
                Button('重试').height(MIN_TOUCH).fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
                  .onClick((): void => { this.load(); })
              }.alignItems(HorizontalAlign.Start)
            }
          } else if (this.loaded && this.scriptures.length === 0) {
            ListItem() {
              Text('还没有经典。新建一部，填名称、分段单位和段数，品名可以整段粘贴。')
                .fontSize(FS_BODY).fontColor($r('app.color.muted')).padding({ top: 16, bottom: 16 })
            }
          }
          ForEach(this.scriptures, (view: ScriptureView, index: number): void => {
            ListItem() {
              Column() {
                Row({ space: 12 }) {
                  Column({ space: 2 }) {
                    Text(view.scripture.title).fontFamily(FONT_KAI).fontSize(FS_NAME).fontColor($r('app.color.text'))
                    Text(`${view.scripture.chapters.length} ${view.scripture.segmentUnit}`)
                      .fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                  }
                  .alignItems(HorizontalAlign.Start).layoutWeight(1)
                  Button('编辑').id(`scripture-edit-${index}`).height(MIN_TOUCH)
                    .fontSize(FS_BODY).fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
                    .onClick((): void => this.edit(view.scripture.id))
                }
                .width('100%').constraintSize({ minHeight: 56 }).padding({ left: 16, right: 8, top: 10, bottom: 10 })
                .onClick((): void => this.choose(view.scripture))
                if (this.expandedId === view.scripture.id) {
                  ForEach(view.scripture.chapters, (chapter: ChapterRecord): void => {
                    Text(`第${chapter.ordinal}${view.scripture.segmentUnit} ${chapter.title}`)
                      .id(`chapter-${chapter.ordinal}`).fontSize(FS_BODY).fontColor($r('app.color.text'))
                      .width('100%').constraintSize({ minHeight: MIN_TOUCH })
                      .padding({ left: 16, right: 16, top: 12, bottom: 12 })
                      .onClick((): void => this.finish(view.scripture, chapter))
                  }, (chapter: ChapterRecord): string => chapter.id)
                }
              }
              .width('100%').alignItems(HorizontalAlign.Start)
              .backgroundColor($r('app.color.surface'))
              .border({ width: { bottom: 1 }, color: $r('app.color.rule') })
            }
          }, (view: ScriptureView): string => `${this.listVersion}:${view.scripture.id}`)
          ListItem() {
            Button('＋ 新建经典').id('scripture-new').height(BUTTON_HEIGHT)
              .fontSize(FS_BODY).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
              .backgroundColor(Color.Transparent).responseRegion(TOUCH_REGION)
              .margin({ top: 16, bottom: 28 })
              .onClick((): void => this.edit(null))
          }
        }
        .id('scripture-list').layoutWeight(1).width('100%').scrollBar(BarState.Off)
        .padding({ left: GUTTER, right: GUTTER })
        .borderRadius(RADIUS_FIELD)
      }
      .width('100%').height('100%')
      .alignItems(HorizontalAlign.Start)
    }
    .hideTitleBar(true).backgroundColor($r('app.color.paper'))
    .onReady((context: NavDestinationContext): void => {
      const param = context.pathInfo.param as ScripturePickParam;
      this.mode = param.mode;
    })
    // 即使编辑页用系统返回而未带结果，也要重读列表。
    .onShown((): void => { this.load(); })
  }
}
