import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import { SafeAreaSignal, safeAreaSignal } from '../../infrastructure/SafeAreaSignal';
import type { TaskRecord } from '../../application/TaskRepository';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { manageModel, ManageRow, moveItem, reorderedIds } from '../../presentation/TaskManage';
import { dotSegments } from '../../presentation/Format';
import { Icon, ICON_DRAG_HANDLE } from '../Icon';
import {
  FS_BODY, FS_META, FS_NAME, FS_NOTE, GUTTER, MIN_TOUCH, RADIUS_CARD, ROW_ENTER_EXIT_MS, SPACE_S, SPACE_XS, TAB_GUTTER
} from '../Theme';
import type { TaskEditParam } from './TaskEditPage';
import { LIFTED_SURFACE_CARD, LoadFailure, RESTING_SURFACE_CARD, SegmentLine } from '../form/FormParts';
import { PageHeader } from '../form/PageHeader';
import { cardRestFeedback, noPressFeedback } from '../PressFeedback';
import { rowEnterExitEffect } from '../Motion';
import { motionReduced } from '../../infrastructure/Feedback';
import { rowSetChanged } from '../../presentation/RowSetChanged';

/** 行的输入随排序更新；导航和取消归档始终绑定业务 id，不绑定旧的数组位置。 */
@ComponentV2
struct ManageTaskRow {
  @Local fonts: FontSignal = fontSignal;
  @Require @Param row: ManageRow;
  @Param index: number = 0;
  @Param archived: boolean = false;
  @Param busy: boolean = false;
  @Param lifted: boolean = false;
  @Event onOpen: () => void = (): void => {};
  @Event onUnarchive: () => void = (): void => {};

  build() {
    Row({ space: SPACE_S }) {
      Column({ space: SPACE_XS }) {
        Text(this.row.name).fontFamily(this.fonts.name).fontSize(FS_NAME)
          .fontColor(this.archived ? $r('app.color.muted') : $r('app.color.text'))
          .maxLines(stackedAt(textScaleSignal.fontScale) ? 3 : 2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        if (this.row.note !== '') {
          SegmentLine({ segments: dotSegments(this.row.note), fontSize: FS_NOTE, fontColor: $r('app.color.muted') })
        }
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        .constraintSize({ minHeight: MIN_TOUCH }).justifyContent(FlexAlign.Center)
        // 名称与说明读作一句；“取消归档”按钮留在组外，仍可单独聚焦。
        .accessibilityGroup(true).accessibilityText(this.row.note === '' ? this.row.name : `${this.row.name}，${this.row.note}`)
      if (this.row.canUnarchive) {
        Button('取消归档').id(`task-manage-unarchive-${this.row.taskId}`)
          .height(stackedAt(textScaleSignal.fontScale) ? undefined : MIN_TOUCH).constraintSize({ minHeight: MIN_TOUCH }).padding({ left: 4, right: 4 }).fontSize(FS_BODY)
          .labelStyle({ maxLines: 1, minFontSize: FS_NOTE, maxFontSize: FS_BODY })
          .fontColor($r('app.color.ink')).backgroundColor(Color.Transparent)
          .onClick((): void => this.onUnarchive())
      }
      if (!this.archived) {
        Icon({ path: ICON_DRAG_HANDLE, color: $r('app.color.muted') }).opacity(0.45)
      }
    }
    .id(`task-manage-row-${this.index}`)
    .width('100%')
    .padding({ left: 16, right: 16, top: 12, bottom: 12 })
    .borderRadius(RADIUS_CARD)
    .border({ width: 1, color: $r('app.color.card_border'), radius: RADIUS_CARD })
    .enabled(!this.busy)
    .onClick((): void => this.onOpen())
    .attributeModifier(this.lifted ? noPressFeedback : cardRestFeedback)
  }
}

/** 只绑定管理模型和规范写入入口；持久化排列始终包含未归档与已归档的全部日课。 */
@ComponentV2
export struct TaskManagePage {
  @Local safeArea: SafeAreaSignal = safeAreaSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local activeRows: ManageRow[] = [];
  @Local archivedRows: ManageRow[] = [];
  @Local busy: boolean = false;
  @Local draggingId: string = '';
  // 长按拿起后原地松手不会触发 onDragStart／onDrop／onMove（2026-11-16 真机实测），由抬手收回拿起状态。
  private dragStarted: boolean = false;
  @Local failure: string | null = null;
  @Local loaded: boolean = false;
  @Local headerHeight: number = 60 + safeAreaSignal.top;
  @Local topFog: boolean = false;
  private listScroller: ListScroller = new ListScroller();
  private firstVisibleIndex: number = 0;
  private tasks: TaskRecord[] = [];
  private today: string = '';

  private updateFog(): void {
    const offset = this.listScroller.currentOffset();
    if (offset === undefined) return;
    const next = offset.yOffset > 2 || this.firstVisibleIndex > 0;
    if (next !== this.topFog) this.topFog = next;
  }

  aboutToAppear(): void { this.reload(); }

  // 不让 itemGenerator 接收 index，否则 ArkUI 会把位置拼进键，拖动时重建行。
  // 同一 id 重读后也须取当前模型，不能继续显示 ForEach 首次捕获的旧行。
  private activeRow(taskId: string): ManageRow {
    return this.activeRows.find((row: ManageRow): boolean => row.taskId === taskId) as ManageRow;
  }

  private archivedRow(taskId: string): ManageRow {
    return this.archivedRows.find((row: ManageRow): boolean => row.taskId === taskId) as ManageRow;
  }

  // 首次读取直接显示，之后取消归档等增减才带动画。
  private listShown: boolean = false;

  private async reload(): Promise<void> {
    this.busy = true;
    try {
      const services = await appServices();
      const tasks = await services.tasks.listTasks();
      const today = await services.settings.today();
      const day = await services.days.dayView(today);
      const model = manageModel(tasks, today, day.tasks);
      this.tasks = tasks;
      this.today = today;
      // 取消归档时行从下方移到上方：同一个动画里改两段，行淡出淡入、其余行补位。
      const moved = rowSetChanged(this.activeRows.map((row: ManageRow): string => row.taskId),
        model.active.map((row: ManageRow): string => row.taskId));
      const apply = (): void => {
        this.activeRows = model.active;
        this.loaded = true;
        this.archivedRows = model.archived;
      };
      if (moved && this.listShown && !motionReduced()) this.getUIContext().animateTo({ duration: ROW_ENTER_EXIT_MS, curve: Curve.EaseOut }, apply);
      else apply();
      this.listShown = true;
    } catch (error) { this.failure = errorMessage(error as Error, 'TASK_EDIT'); }
    finally { this.busy = false; }
  }

  private edit(taskId: string): void {
    if (this.busy) return;
    const param: TaskEditParam = { taskId: taskId, expandMore: false };
    this.stack.pushPathByName('task-edit', param, (info: PopInfo): void => {
      this.failure = null;
      this.reload();
    });
  }

  private async unarchive(taskId: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.failure = null;
    try {
      const services = await appServices();
      await services.tasks.unarchiveTask(taskId);
      await this.reload();
    } catch (error) { this.failure = errorMessage(error as Error, 'TASK_EDIT'); }
    finally { this.busy = false; }
  }

  private async reorder(from: number, to: number): Promise<void> {
    this.dragStarted = false;
    this.draggingId = '';
    if (this.busy) return;
    const order = moveItem(this.activeRows.map((row: ManageRow): string => row.taskId), from, to);
    // ForEach 的落位动画要求行内容不变，只移动原有行对象。
    const rows = this.activeRows;
    this.activeRows = order.map((id: string): ManageRow => rows.find((row: ManageRow): boolean => row.taskId === id) as ManageRow);
    this.busy = true;
    this.failure = null;
    try {
      const services = await appServices();
      await services.tasks.reorderTasks(reorderedIds(this.tasks, order, this.today));
    } catch (error) {
      this.failure = errorMessage(error as Error, 'TASK_EDIT');
      // 拒绝后按当前真源还原排列，保留提示供用户再次调整。
      await this.reload();
    } finally { this.busy = false; }
  }

  private releaseUnmovedLift(event: TouchEvent): void {
    if ((event.type === TouchType.Up || event.type === TouchType.Cancel) && !this.dragStarted) this.draggingId = '';
  }

  private dragEvents(): ItemDragEventHandler {
    const dragEvents: ItemDragEventHandler = {
      onLongPress: (index: number): void => { this.draggingId = this.activeRows[index].taskId; },
      onDragStart: (index: number): void => { this.dragStarted = true; this.draggingId = this.activeRows[index].taskId; },
      onDrop: (index: number): void => { this.dragStarted = false; this.draggingId = ''; }
    };
    return dragEvents;
  }

  build() {
    NavDestination() {
      Stack({ alignContent: Alignment.Top }) {
        List({ scroller: this.listScroller }) {
          ListItem() {
            Column().width('100%').height(this.headerHeight).accessibilityLevel('no')
          }
          if (this.failure !== null) {
            ListItem() {
              LoadFailure({ message: this.failure, canRetry: !this.busy,
                onRetry: (): void => { this.failure = null; this.reload(); } })
            }
          }
          if (this.loaded && this.failure === null && this.activeRows.length === 0 && this.archivedRows.length === 0) {
            ListItem() {
              Text('还没有日课').id('task-manage-empty').fontSize(FS_BODY).fontColor($r('app.color.muted'))
                .width('100%').padding({ top: 24, left: 4, right: 4 })
            }
          }
          if (this.activeRows.length > 1) {
            ListItem() {
              Text('长按拖动排序').fontSize(FS_META).fontColor($r('app.color.muted'))
                .padding({ left: 4, top: SPACE_XS, bottom: SPACE_S }).width('100%')
            }
          }
          ForEach(this.activeRows, (row: ManageRow): void => {
            ListItem() {
              ManageTaskRow({ row: this.activeRow(row.taskId),
                index: this.activeRows.findIndex((item: ManageRow): boolean => item.taskId === row.taskId), busy: this.busy,
                lifted: this.draggingId === row.taskId,
                onOpen: (): void => this.edit(row.taskId),
                onUnarchive: (): void => { this.unarchive(row.taskId); } })
            }
              .margin({ bottom: SPACE_S })
              .attributeModifier(this.draggingId === row.taskId ? LIFTED_SURFACE_CARD : RESTING_SURFACE_CARD)
              .transition(rowEnterExitEffect())
              .onTouch((event: TouchEvent): void => { this.releaseUnmovedLift(event); })
          }, (row: ManageRow): string => row.taskId)
            .onMove(this.busy ? undefined : (from: number, to: number): void => { this.reorder(from, to); }, this.dragEvents())
          if (this.archivedRows.length > 0) {
            ListItem() {
              Text('已归档').fontSize(FS_NOTE).fontColor($r('app.color.muted'))
                .padding({ left: 4, top: 16, bottom: SPACE_S }).width('100%')
            }
            ForEach(this.archivedRows, (row: ManageRow): void => {
              ListItem() {
                ManageTaskRow({ row: this.archivedRow(row.taskId),
                  index: this.activeRows.length + this.archivedRows.findIndex((item: ManageRow): boolean => item.taskId === row.taskId),
                  archived: true, busy: this.busy,
                  onOpen: (): void => this.edit(row.taskId),
                  onUnarchive: (): void => { this.unarchive(row.taskId); } })
              }.margin({ bottom: SPACE_S }).transition(rowEnterExitEffect())
            }, (row: ManageRow): string => row.taskId)
          }
        }.id('task-manage-list').width('100%').height('100%').scrollBar(BarState.Off)
          .edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
          // 拖动时行会略微放大，裁剪放到含内边距的外框，左侧文字不被切掉。
          .clipContent(ContentClipMode.BOUNDARY)
          .padding({ left: TAB_GUTTER, right: TAB_GUTTER, bottom: this.safeArea.bottom + 24 })
          .onDidScroll((): void => this.updateFog())
          .onScrollIndex((start: number): void => {
            this.firstVisibleIndex = start;
            this.updateFog();
          })

        PageHeader({
          title: '日课管理',
          fog: true,
          topFog: this.topFog,
          onHeaderHeight: (height: number): void => { this.headerHeight = height; },
          onBack: (): void => { this.stack.pop('back'); },
        })
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      .onReady((): void => { this.headerHeight = 60 + this.safeArea.top; })
      // 排序已即时保存；返回也须带结果，触发调用方 onPop 重读。
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
