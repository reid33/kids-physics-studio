# 小小物理实验台 · 示范课模板

第 2 课 `lessons/02-collision/` 是第 3～6 课的接入样例。项目使用原生 HTML、CSS、经典脚本和 SVG，无构建步骤。第 1 课与第 2 课均已接入 `shared/` 公共木纹、教学栏、透明提示、音效与播放时钟。

## 目录与加载顺序

```text
index.html                         首页插图模板、课程卡片渲染、注册 ./sw.js
home.css                           目录与「准备中」徽标
manifest.webmanifest               主屏幕配置
sw.js                              v9，网络优先，核心底座原子升级与单课同版本整组继承
shared/
  catalog.js                       正式课、预告及分组资源清单
  woodTexture.js                   蜂蜜橡木台面
  audio.js                         手势解锁和三种短音效
  playback.js                      播放时钟
  lessonShell.js                   步骤、讲解、动作按钮和家长抽屉
  hints.js                         单动作状态机、屏幕锚点及透明叠加层
  hints.css                        指尖、虚线、光环、小胶囊和减少动态效果
lessons/02-collision/
  index.html                       顶栏、教学栏、SVG 材料与舞台、控制台、抽屉
  styles.css                       本课布局、控件和器材样式
  physics.js                       确定性物理内核 CollisionKernel
  lesson.js                        教学配置与反馈 CollisionLesson
  app.js                           渲染、交互、接入共享模块、验收接口
  design/                          设计参考，不参与运行或预缓存
tests/
  collision-physics.test.mjs       物理和反馈边界
  shared-hints-and-lesson.test.mjs  共享模块、课程控制器、目录与离线容错
```

示范课先加载 `../../shared/hints.css` 和 `./styles.css`。在页面末尾按 `./physics.js` → `../../shared/` 下的 `woodTexture.js`、`audio.js`、`playback.js`、`lessonShell.js`、`hints.js` → `./lesson.js` → `./app.js` 的顺序加载。两节课都从课程页注册 `../../sw.js`，首页注册 `./sw.js`。`file:` 下跳过注册；浏览器不支持或拒绝注册时仍可使用页面。

## 课件与实验台

- 用暖象牙墙面 `#F6F2EA`、蜂蜜橡木台面 `#D6AF7D`、胡桃木与黄铜器材、天青蓝 `#3F84AB` / 暖陶橙 `#D5694B` 和暖白控件。`LabTextures.applyProceduralTextures()` 设置 `--oak-wood-url`，失败时保留 CSS 渐变。课程目录中不再放木纹脚本。
- `physics.js` 不依赖 DOM。第 2 课用米、秒、千克、弧度；双球按碰撞和触板事件精确步进，牛顿摆按有限振幅单摆计算。`CollisionKernel` 对应 Node 的 CommonJS 默认导出和 ESM 命名导出。`lesson.js` 在浏览器挂载 `CollisionLesson`，Node 可用默认导入。
- `STEPS` 的 `preset` 定义初始条件，`showMomentum`、`showVelocity`、`showChart` 控制可选读数，`timeScale` 缺省为 `1`。第 1 步进入时设为 `0.5`，首撞物理时间为 `47/140 s`，屏幕上约 `0.67 s` 后看到；计时器始终显示仿真时间。默认慢放时首次点击直接回到 `1×`，之后按 `1× → 0.5× → 0.25× → 1×` 循环。后四步和牛顿摆进入时为 `1×`。图表和动量卡都关闭时，`#collisionStage` 使用 `compact` 布局。
- `feedback(index, sim, prediction, showChart, hasActions)` 使用零基步骤序号，第四个参数省略时采用该步图表预设，`hasActions` 默认 `true`。教学栏脚本缺失时传 `false`，优先使用步骤的 `fallbackPrompt`，反馈也只引用可用控件。第 4 步根据图表开关切换标题和反馈；第 5 步逐项检查两球质量、橙球初速和弹性条件，蓝球静止未撞上时只建议调高蓝球初速。调速发射器直接设定蓝球初速。牛顿摆用 `CRADLE`、`cradleReading(count)`、`cradleFeedback(cradle)` 展示颗数和撞击时的动量传递；瞬时水平总动量保留在快照中。
- `LabAudio.unlock` 绑定到用户的 `pointerdown` 和 `keydown`，`LabAudio.play(name)` 支持 `metal`、`clay`、`tap`。`LabPlayback.create({ advance, getScale, maxDt, onHidden })` 返回 `start()`、`stop()`、`destroy()`；每帧先把真实时间差限制到 `maxDt`（默认 `0.06` 秒），再乘 `getScale()`。切后台停表，回到前台需主动继续。
- 操作器材使用指针捕获和 SVG 的逆屏幕变换。触屏拖砝码时影子上移 `52px`，落空或拖拽中发生窗口缩放、屏幕旋转时还原拖前状态。发射后从滑柄右端零位重新调速；轻触、拖回原位或在速度边界继续按同方向键均保留实验记录。顶部、底部和教学栏高频控件至少 `40px` 高。

## 接入教学栏与提示

1. 沿用示范课的 `#stepTabs`、`#btnToggleHints`、`#btnCollapseGuide`、`#lessonBody`、`#lessonHeadline`、`#lessonPrompt`、`#lessonFeedback`、`#stepActions` 与家长抽屉的元素 ID。`LabLessonShell.create({ steps, theory, handlers, onStep, onHints, onCollapse, beforeOpen, onDrawerChange })` 返回 `render({ step, index, context, headline, prompt })`、`switches(context)` 和 `feedback(text, context)`。扩展装置用 `index: -1`；`beforeOpen` 取消拖动并暂停。抽屉呈现 `goal`、`question`、`principle`、`misconception` 及 `THEORY` 中的标题与正文对。
2. 每个步骤和扩展装置用 `actions` 描述按钮。`label` 为按钮文字，`type` 对应 `handlers[type](action)`；可提供 `id`、`className`、`data`、`when(context)`、`pressed(context)`、`disabled(context)`。第 2 课的处理器为 `predict`、`reset`、`next`、`cradle`。`hintsEnabled` 与 `collapsed` 是两个独立状态，切步骤不修改它们。玩法提示按钮用 `aria-pressed`，讲解按钮用 `aria-expanded`，二者都不属于 `data-view`。
3. 在 `lesson.js` 定义有序的 `HINTS`，每条含 `id`、`mode`、`type`、`label`、`from`，按需提供 `to`、`glow`、`below` 和 `when(context, seen)`。同一时刻只选首个符合条件且未完成的动作。`tap` 轻点、`drag` 拖动、`slide` 调节、`arc` 从最低点沿圆弧拉起、`glow` 单独描边；胶囊只用 2～4 字。示例：

   ```js
   { id: 'weight', mode: 'collision', type: 'drag', label: '拖到球上',
     from: 'weight3', to: 'orange', glow: 'orange',
     when: c => !c.selectedMass && c.initial?.m2 !== 3 && (c.stepId === 'mass' || (c.stepId === 'predict' && c.observed)) }
   ```

   第 1 步的 `predict` 用 `glow` 环绕整组猜想。第 5 步以固定距离示范左拉，达到 `8 m/s` 上限时改为右推。两个方向共用 `speed`，蓝球初速任意实际改变一次即完成，接力显示独立的 `challengeLaunch`。猜想和调速提示都不根据正确答案选取目标。

4. `LabHints.create({ slug, hints, anchors, context })` 的 `context` 是实时状态函数；`anchors` 用名字映射到函数，每次重新查元素并调用 `LabHints.rectAnchor(element)` 或 `LabHints.svgAnchor(element, x, y, radius)`，得到视口坐标 `{ x, y, width, height }`。不要保存会被 `innerHTML` 替换的器材节点。覆盖层透明、固定、`pointer-events: none`、`z-index: 30`，触碰、拖动、播放或打开抽屉时在 `120ms` 内淡出。减少动态效果时显示静态箭头和光环。
5. 实验状态改变后调用 `refresh()`，成功执行动作用 `complete(id)`，用 `seen(id)` 查询考虑当前重播进度的完成状态，另有 `getState()`、`setEnabled(on)`、`destroy()`。第 2 课按 `hints:02-collision` 保存在本地，记录 `{ enabled, completed }`，不可用时用内存。关闭同时隐藏调速发射器文字、托盘说明和牛顿摆引导弧；重新打开可按当前模式及实验状态再次演示。`LabHints.createState({ slug, hints, storage })` 可独立用于 Node 测试，提供 `select(ctx)`、`getState(ctx)`、`seen(id)`、`complete(id)` 和 `setEnabled(on, mode)`。

## 目录、离线和验收

复制新课模板时，**同步修改 `lesson.js` 导出的 `SLUG` 和 `shared/catalog.js` 的 `lessons` 条目**，两者须与课程目录名一致（示范课为 `02-collision`）。`app.js` 用 `lesson.SLUG` 区分提示进度，缺省时优先取所在目录名。正式课登记 `{ slug, topic, title }`，编号取自 `slug` 的数字前缀。`upcoming` 只含 `{ number, title }`。首页插图分别用 `data-lesson-art="02-collision"`、`data-preview-art="3"` 这样的模板标识。预告不生成链接。新课开放时同步移出预告、提供正式插图，并确认运行文件齐全。

`sw.js` 通过 `importScripts` 读取 `LabCatalog.modules`，当前缓存名为 `little-physics:<注册作用域>:v10`。首页、共享文件、每个正式课各自一组。**核心底座（首页 + `shared/`）必须整组原子拉取成功**，否则中止安装、保留用户原有完整离线缓存。各独立课程也按整课原子缓存：新版全部文件拉齐才写入；若某课升级中途断网，仅在单一旧缓存内整课文件完整时才同版本整组继承（绝不跨版本混拼 HTML 与 JS），新课首次缺文件时不留残缺入口。激活时只清理本注册作用域的旧版本。目录脚本缺失时仅预缓存首页组。GET 仅处理清单中的 URL，目录请求补 `index.html`，缓存键忽略查询参数。页面调用共享模块时要判空；示范课可降级为静态提示、简化步骤栏、定时器播放或静音。

每节正式课统一挂出通用验收别名 `window.__LAB__`（同时保留课程专属名如 `window.__FMA_LAB__`、`window.__COLLISION_LAB__`），以便 `tools/verify-browser.mjs` 统一执行自动化验收。第 2 课接口包含：

- `getSnapshot()` 返回独立快照，包含 `t`、`running`、`timeScale`、`mode`、`stepIndex`、`stepId`、`ui`、`prediction`、`guideCollapsed`、`parentDrawerOpen`、初始参数、两球、碰撞、历史、残影和 `cradle` 等字段。`stepExactSeconds(seconds)` 暂停后按仿真秒数精确推进，返回快照。
- `selectLessonStep(index)` 使用 `0`～`4`；`setBallMass(which, mass)`、`setBallVelocity(which, v)` 可用 `A` / `B` 指定球；`setRestitution(e)` 接受 `1` 或 `0`。`toggleCradle(on)` 切换模式，`pullCradleBalls(count)` 拉起 `1`、`2` 或 `3` 颗并开始播放。
- `getHintState()` 返回 `enabled`、`staticVisible`、`completed`、`visible`、`activeId`、`type`、`label`、`guideCollapsed`。`setHintsEnabled(on)` 控制玩法提示，`setGuideCollapsed(on)` 控制讲解折叠。

运行 `node --test tests/*.test.mjs`、`node tools/check-release.mjs` 与 `node tools/verify-browser.mjs`，并用 `read_file` 审阅桌面 `1280×800` 与模拟 iPad 横屏 `1194×834` 截图（含构图、触控、同值不重置、减少动态效果和离线回访），上线后再按 `docs/IPAD_KID_CHECKLIST.md` 完成 2 分钟实体 iPad 与儿童试玩核验。
