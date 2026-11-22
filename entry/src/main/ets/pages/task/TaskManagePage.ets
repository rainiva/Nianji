import { textScaleSignal } from '../../infrastructure/TextScaleSignal';
import { stackedAt } from '../../presentation/TextScale';
import { FontSignal, fontSignal } from '../../infrastructure/FontSignal';
import type { TaskRecord } from '../../application/TaskRepository';
import { appServices } from '../../infrastructure/AppServices';
import { errorMessage } from '../../presentation/Errors';
import { manageModel, ManageRow, moveItem, reorderedIds } from '../../presentation/TaskManage';
import { Icon, ICON_BACK, ICON_DRAG_HANDLE } from '../Icon';
import {
  FS_BODY, FS_NAME, FS_NOTE, FS_SECTION, GUTTER, MIN_TOUCH, SPACE_S, SPACE_XS
} from '../Theme';
import type { TaskEditParam } from './TaskEditPage';
import { LIFTED_CARD, LoadFailure, RESTING_ITEM } from '../form/FormParts';
import { noPressFeedback, pressFeedback } from '../PressFeedback';
import { rowEnterExitEffect } from '../Motion';
import { motionReduced } from '../../infrastructure/Feedback';
import { rowSetChanged } from '../../presentation/RowSetChanged';
import { ROW_ENTER_EXIT_MS } from '../Theme';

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
    Column() {
      Row({ space: SPACE_S }) {
        Column({ space: SPACE_XS }) {
          Text(this.row.name).fontFamily(this.fonts.name).fontSize(FS_NAME)
            .fontColor(this.archived ? $r('app.color.muted') : $r('app.color.text'))
          if (this.row.note !== '') {
            Text(this.row.note).fontSize(FS_NOTE).fontColor($r('app.color.muted'))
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
          Icon({ path: ICON_DRAG_HANDLE, color: $r('app.color.muted') })
        }
      }
      // 与今日行同一写法：整行按下，底色左右各外扩 10vp，文字与按钮位置不变；分隔线留在外层，仍是内容宽度。
      .width('calc(100% + 20vp)').margin({ left: -10, right: -10 }).padding({ left: 10, right: 10, top: 12, bottom: 12 })
      .onClick((): void => this.onOpen())
      .attributeModifier(this.lifted ? noPressFeedback : pressFeedback)
    }.id(`task-manage-row-${this.index}`).width('100%')
      .border({ width: { bottom: this.lifted ? 0 : 1 }, color: $r('app.color.rule') }).enabled(!this.busy)
  }
}

/** 只绑定管理模型和规范写入入口；持久化排列始终包含未归档与已归档的全部日课。 */
@ComponentV2
export struct TaskManagePage {
  @Local fonts: FontSignal = fontSignal;
  @Param stack: NavPathStack = new NavPathStack();
  @Local activeRows: ManageRow[] = [];
  @Local archivedRows: ManageRow[] = [];
  @Local busy: boolean = false;
  @Local draggingId: string = '';
  // 长按拿起后原地松手不会触发 onDragStart／onDrop／onMove（2026-11-16 真机实测），由抬手收回拿起状态。
  private dragStarted: boolean = false;
  @Local failure: string | null = null;
  @Local loaded: boolean = false;
  private tasks: TaskRecord[] = [];
  private today: string = '';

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
      const model = manageModel(tasks, today);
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
      Column() {
        Row({ space: SPACE_XS }) {
          Button({ type: ButtonType.Circle }) { Icon({ fixed: true, path: ICON_BACK }) }
            .width(MIN_TOUCH).height(MIN_TOUCH).backgroundColor(Color.Transparent).accessibilityText('返回')
            .onClick((): void => { this.stack.pop('back'); })
          Text('日课管理').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.text')).layoutWeight(1)
        }.width('100%').padding({ left: 0, right: 12, top: 4, bottom: 8 })
        if (this.failure !== null) {
          LoadFailure({ message: this.failure, canRetry: !this.busy,
            onRetry: (): void => { this.failure = null; this.reload(); } })
            .padding({ left: GUTTER, right: GUTTER })
        }
        if (this.loaded && this.failure === null && this.activeRows.length === 0 && this.archivedRows.length === 0) {
          Text('还没有日课').id('task-manage-empty').fontSize(FS_BODY).fontColor($r('app.color.muted'))
            .width('100%').padding({ left: GUTTER, right: GUTTER, top: 24 })
        }
        List() {
          ForEach(this.activeRows, (row: ManageRow): void => {
            ListItem() {
              ManageTaskRow({ row: this.activeRow(row.taskId),
                index: this.activeRows.findIndex((item: ManageRow): boolean => item.taskId === row.taskId), busy: this.busy,
                lifted: this.draggingId === row.taskId,
                onOpen: (): void => this.edit(row.taskId),
                onUnarchive: (): void => { this.unarchive(row.taskId); } })
            }
              .attributeModifier(this.draggingId === row.taskId ? LIFTED_CARD : RESTING_ITEM)
              .transition(rowEnterExitEffect())
              .onTouch((event: TouchEvent): void => { this.releaseUnmovedLift(event); })
          }, (row: ManageRow): string => row.taskId)
            .onMove(this.busy ? undefined : (from: number, to: number): void => { this.reorder(from, to); }, this.dragEvents())
          if (this.archivedRows.length > 0) {
            ListItem() {
              Text('已归档').fontFamily(this.fonts.title).fontSize(FS_SECTION).fontColor($r('app.color.muted'))
                .padding({ top: 28, bottom: 8 })
            }
            ForEach(this.archivedRows, (row: ManageRow): void => {
              ListItem() {
                ManageTaskRow({ row: this.archivedRow(row.taskId),
                  index: this.activeRows.length + this.archivedRows.findIndex((item: ManageRow): boolean => item.taskId === row.taskId),
                  archived: true, busy: this.busy,
                  onOpen: (): void => this.edit(row.taskId),
                  onUnarchive: (): void => { this.unarchive(row.taskId); } })
              }.transition(rowEnterExitEffect())
            }, (row: ManageRow): string => row.taskId)
          }
        }.id('task-manage-list').width('100%').layoutWeight(1).scrollBar(BarState.Off)
          // 拖动时行会略微放大，裁剪放到含内边距的外框，左侧文字不被切掉。
          .clipContent(ContentClipMode.BOUNDARY)
          .padding({ left: GUTTER, right: GUTTER, bottom: 24 })
      }.width('100%').height('100%')
    }.hideTitleBar(true).backgroundColor($r('app.color.paper'))
      // 排序已即时保存；返回也须带结果，触发调用方 onPop 重读。
      .onBackPressed((): boolean => { this.stack.pop('back'); return true; })
  }
}
