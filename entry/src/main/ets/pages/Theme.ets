/**
 * 界面尺寸、字号与圆角，取自 docs/design/design.css（色值在 resources 的 color.json，由 tests/design-colors 核对）。
 * 字体由 FontSignal 按内容角色提供；字号不决定字体角色。
 */
export { FONT_KAI } from '../presentation/FontPrefs'; // 霞鹜文楷子集（ADR-025），由首页注册

export const FS_META: number = 12;
export const FS_NOTE: number = 13;
export const FS_BODY: number = 15;
export const FS_VALUE: number = 17;
export const FS_NAME: number = 18;
export const FS_DAY_TITLE: number = 20;
export const FS_SECTION: number = 22;
export const FS_TAB_TITLE: number = 26;
export const FS_TITLE: number = 30;
export const FS_INPUT: number = 32;

export const RADIUS_FIELD: number = 8;
export const RADIUS_CARD: number = 12;
export const RADIUS_SHEET: number = 16;
export const RADIUS_PILL: number = 999;

export const GUTTER: number = 20;          // 表单与设置页左右留白
export const TAB_GUTTER: number = 16;      // 三主屏（今日、历史、统计）统一左右留白

// 版面间距只用四档：同一项内部 XS，标签到内容 S，同组之间 M，分组之间 L（控件自身的内边距不在此列）
export const SPACE_XS: number = 4;
export const SPACE_S: number = 8;
export const SPACE_M: number = 16;
export const SPACE_L: number = 24;

export const MIN_TOUCH: number = 48;       // 可点区域的最小边长
// 品目方块网格（自由选品、顺序面板）：方块 MIN_TOUCH 见方，右与下各留 SPACE_S；可视区正好三行，不露半截。
// 可视区不含第三行下方的间隔：第四行离边界留一整段间隔，换算成像素时舍入也不会漏出边线
export const CHIP_PITCH: number = MIN_TOUCH + SPACE_S;
export const CHIP_GRID_HEIGHT: number = 3 * CHIP_PITCH - SPACE_S;
export const STEPPER_LARGE: number = 56;   // 大字号下加减圆框的边长，略大于最小可点区域
export const BUTTON_HEIGHT: number = 36;   // 按钮看上去的高度，可点区域用 TOUCH_REGION 外扩到 48
export const TODAY_BUTTON_HEIGHT: number = 30; // 今日页卡片行紧凑胶囊高度，可点区域用 TODAY_TOUCH_REGION 外扩到 48
export const TODAY_BUTTON_MIN_WIDTH: number = 96; // 今日页胶囊最小宽，拉齐常规按钮左缘与顺序推进轨右端，同时兼顾 362vp 窄屏十圈不换行
export const TODAY_CARD_MIN_HEIGHT: number = 68;  // 今日页标准润玉卡片最小高度
export const TODAY_CARD_TALL_MIN_HEIGHT: number = 82; // 今日页扩展润玉卡片最小高度（顺序通读与多圈换行）
export const FOG_TAIL: number = 24;        // 渐进羽化毛玻璃向列表延展的宽幅羽化尾长（防高速甩滑暗边）
export const FOG_FADE_MS: number = 180;    // 渐进羽化毛玻璃起雾与退散时长
export const OUTLINE_ICON_SIZE: number = 20;
export const WIDE_BUTTON_HEIGHT: number = 52;
export const FIELD_HEIGHT: number = 48;
export const CIRCLE: number = 13;          // 今日与面板的记数圈直径
export const CIRCLE_GAP: number = 4;
export const CIRCLE_SMALL: number = 12;
export const CIRCLE_SMALL_ROW_GAP: number = 8;
export const CIRCLE_SMALL_COLUMN_GAP: number = 9;
export const TABBAR_HEIGHT: number = 50;

// 标签切换：内容不平移，只快速淡入
export const TAB_FADE_MS: number = 150;

// 今日页台账行：未记录的行与已记录（收紧）的行上下内边距，以及记完后收紧的过渡时长
export const ROW_PAD_TOP: number = 10;
export const ROW_PAD_BOTTOM: number = 10;
export const ROW_PAD_TOP_DONE: number = 10;
export const ROW_PAD_BOTTOM_DONE: number = 10;
export const ROW_SETTLE_MS: number = 280;
export const ROW_ENTER_EXIT_MS: number = 250;
// 顺序通读 2vp 经卷推进线：配合记录面板退场微延迟 120ms 起步，520ms 强缓出落墨收锋，与 10 圈依次填实同频。
export const SEQUENCE_TRACK_MS: number = 520;
export const SEQUENCE_TRACK_DELAY_MS: number = 120;

// 展开收起（历史页整月、更多设置、品目列表、确认行等）：下方内容让位的时长；收起的内容先快速淡出，避免与上移的内容叠在一起
export const EXPAND_MS: number = 250;
export const EXPAND_FADE_OUT_MS: number = 100;
// 历史页整月从选中这一周上下拉开、再合回这一行：位移较大，放缓至 400ms 温润舒卷，避免点手柄瞬间抽回
export const UNFOLD_MS: number = 400;

// 删日课、删经典须按住确认按钮这么久才删（2026-11-22 用户选定，按真机手感再调）
export const HOLD_DELETE_MS: number = 1000;

// 反馈发送成功的提示停留这么久后淡出，不常驻（2026-11-22 用户选定）
export const NOTICE_MS: number = 4000;

// 统计页莲座塔：进页时沙涨到现在的时长、今年圆满的转金时长、列表各行错开的间隔；列表小图与详情大图的高度
export const PAGODA_FILL_MS: number = 800;
export const PAGODA_GOLD_MS: number = 300;
export const PAGODA_STAGGER_MS: number = 60;
export const PAGODA_MARK_HEIGHT: number = 56;
export const PAGODA_CHART_HEIGHT: number = 220;

/** 36 高的按钮把可点区域上下各外扩 6，达到 48。 */
export const TOUCH_REGION: Rectangle = { x: 0, y: -6, width: '100%', height: MIN_TOUCH };
/** 30 高的今日页紧凑按钮把可点区域上下各外扩 9，达到 48。 */
export const TODAY_TOUCH_REGION: Rectangle = { x: 0, y: -9, width: '100%', height: MIN_TOUCH };
