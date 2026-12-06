import { common } from '@kit.AbilityKit';
import { openFeedbackPage } from '../../infrastructure/FeedbackLink';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import { FEEDBACK_OPEN_FAILED } from '../../presentation/Errors';
import { FAQ, HelpItem } from '../../presentation/Help';
import { FieldNote, OutlineWideButton } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { expandAnimation, ExpandChevron, expandEffect } from '../Motion';
import { pressFeedback } from '../PressFeedback';
import { FS_BODY, FS_NOTE, GUTTER, MIN_TOUCH, SPACE_L, SPACE_S, SPACE_XS } from '../Theme';

/** 帮助与反馈页：常见问题全程离线展示；底部“问题反馈”用系统浏览器打开反馈网页，念迹本身不联网（ADR-031）。 */
@ComponentV2
export struct HelpPage {
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local opened: boolean[] = FAQ.map((): boolean => false);
  @Local headerHeight: number = 60 + safeAreaSignal.top;
  @Local topFog: boolean = false;
  @Local openFailed: boolean = false;
  private scroller: Scroller = new Scroller();
  private readonly items: HelpItem[] = FAQ.slice();

  private updateFog(): void {
    const offset = this.scroller.currentOffset();
    if (offset === undefined) return;
    const next = offset.yOffset > 2;
    if (next !== this.topFog) this.topFog = next;
  }

  private async openFeedback(): Promise<void> {
    this.openFailed = false;
    try {
      await openFeedbackPage(this.getUIContext().getHostContext() as common.UIAbilityContext);
    } catch (_) {
      this.openFailed = true;
    }
  }

  private toggle(index: number): void {
    const next: boolean[] = this.opened.slice();
    next[index] = !next[index];
    this.getUIContext().animateTo(expandAnimation(), (): void => {
      this.opened = next;
    });
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.Top }) {
        Scroll(this.scroller) {
          Column() {
            Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
            Column() {
              // 收紧首组顶距，确保常规字号开屏时底部按钮与注脚不贴近系统手势条。
              Text('常见问题').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                .padding({ top: SPACE_XS, bottom: 6 }).width('100%')
              ForEach(this.items, (item: HelpItem, index: number): void => {
                if (index > 0) {
                  Row().width('100%').height(1).backgroundColor($r('app.color.rule')).animation(null)
                }
                Row({ space: SPACE_S }) {
                  Text(item.question)
                    .fontSize(FS_BODY)
                    .fontWeight(this.opened[index] ? FontWeight.Medium : FontWeight.Normal)
                    .fontColor(this.opened[index] ? $r('app.color.ink') : $r('app.color.text'))
                    .layoutWeight(1)
                  ExpandChevron({
                    expanded: this.opened[index],
                    color: this.opened[index] ? $r('app.color.ink') : $r('app.color.muted'),
                  }).flexShrink(0)
                }
                .id(`help-q-${index + 1}`)
                .width('calc(100% + 20vp)')
                .margin({ left: -10, right: -10 })
                .constraintSize({ minHeight: MIN_TOUCH })
                .padding({ left: 10, right: 10, top: 8, bottom: 8 })
                .accessibilityGroup(true)
                .accessibilityText(`${item.question}，${this.opened[index] ? '已展开' : '已收起'}`)
                .attributeModifier(pressFeedback)
                .onClick((): void => this.toggle(index))

                if (this.opened[index]) {
                  Column() {
                    Text(item.answer)
                      .id(`help-a-${index + 1}`)
                      .fontSize(FS_BODY)
                      .fontColor($r('app.color.muted'))
                      .lineHeight(FS_BODY * 1.65)
                      .width('100%')
                      .padding({ left: 12 })
                      .border({ width: { left: 2 }, color: $r('app.color.rule') })
                      .transition(expandEffect())
                  }
                  .width('100%')
                  .padding({ bottom: 14 })
                }
              }, (item: HelpItem): string => item.question)

              OutlineWideButton({
                label: '问题反馈',
                buttonId: 'help-feedback',
                onTap: (): void => { this.openFeedback(); },
              }).margin({ top: SPACE_L })
              Text('在浏览器中填写，发送给开发者')
                .id('help-feedback-note')
                .fontSize(FS_NOTE)
                .fontColor($r('app.color.muted'))
                .width('100%')
                .textAlign(TextAlign.Center)
                .margin({ top: SPACE_S })
              FieldNote({ text: this.openFailed ? FEEDBACK_OPEN_FAILED : null, tone: 'ERROR' }).width('100%')
            }
            .padding({ left: GUTTER, right: GUTTER, bottom: this.safeArea.bottom + 28 })
            .width('100%')
            .alignItems(HorizontalAlign.Start)
          }
          .width('100%')
          .alignItems(HorizontalAlign.Start)
        }
        .id('help-list')
        .width('100%')
        .height('100%')
        .align(Alignment.Top)
        .scrollBar(BarState.Off)
        .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
        .onDidScroll((): void => this.updateFog())

        PageHeader({
          title: '帮助与反馈',
          titleId: 'help-title',
          fog: true,
          topFog: this.topFog,
          onHeaderHeight: (height: number): void => { this.headerHeight = height; },
          onBack: (): void => { this.stack.pop('back'); },
        })
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((): void => { this.headerHeight = 60 + this.safeArea.top; })
  }
}
