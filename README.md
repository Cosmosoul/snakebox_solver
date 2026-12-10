# Snack the Box · 网页版求解器

把整个文件夹（或解压后的内容）直接放到任意静态站点的一个子目录里即可，不需要后端、不需要构建。

## 部署到 GitHub Pages（推荐，和游戏同源）

1. 新建一个仓库，例如 `websolver`。
2. 把本目录里的**所有文件**（含 `.nojekyll`）传到仓库根目录。
3. 仓库 Settings → Pages → Source 选 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)`。
4. 等一两分钟后访问：

   ```
   https://<你的用户名>.github.io/websolver/
   ```

### 为什么必须和游戏放在同一个 `github.io` 下

游戏在 `https://cosmosoul.github.io/snake-the-box/`，求解器在 `https://cosmosoul.github.io/websolver/`，
两者**同源**（同 host、同协议），求解器才能：

- 用 iframe 直接读游戏内部的实时局面（`__FXD.G`），知道你当前站在哪、走了几步；
- 读同一份 `localStorage`（`snack_the_box_v1` 进度、`snakebox_levels_v6` 编辑器关卡库）。

如果放到别的域名（或 `127.0.0.1` 与 `cosmosoul.github.io` 混用），浏览器会判为跨域，
就只能用「手动粘贴关卡 JSON」模式，读不到实时局面。这是浏览器安全策略，无法绕过。

## 使用

打开页面后它会自动：

1. 先读 `localStorage` 里的关卡库（编辑器存的 `snakebox_levels_v6`）；
2. 没有的话读包内 `levels.js`（内置 45 关兜底）；
3. 同时在左侧内嵌载入游戏，连上后改用游戏里的关卡版本（权威）。

右侧面板：

- **关卡列表**：选一关从开局解；勾选「跟随游戏实时局面」则总是从你当前站的位置接着解。
- **手动粘贴**：跨域或不方便嵌入时的兜底，可点「导出当前关」自动填入。
- **求解**：预算可选 15 秒 / 45 秒 / 2 分钟 / 5 分钟。求解在 Worker 里跑，界面不卡。
- **打进游戏**：把解逐步操作进左边的游戏。
  - 若是「从当前局面解」，会校验局面没变再走；
  - 若是「从开局解」而你游戏里已经走了几步，会自动重开本关并等转场落地后再回放。
- **慢速演示**：每步间隔更长，方便看清每一步。
- **复制方向序列**：输出 `UDLR` 字符串。

## 文件说明

| 文件 | 作用 |
|---|---|
| `index.html` | 页面与样式 |
| `app.js` | 主控：发现游戏、装载关卡、调度求解、回放对齐 |
| `game_bridge.js` | 同源读取 `__FXD.G`、抽取实时局面、把解打回游戏 |
| `solver_bridge.js` | 主线程侧的起点状态构造与 bundle 懒加载 |
| `solver_worker.js` | Web Worker 包装，后台跑搜索不冻结界面 |
| `solver_bundle.js` | 求解内核浏览器版（engine + solver + 难度模型），约 350KB |
| `levels.js` | 内置关卡库兜底（45 关） |
| `.nojekyll` | 让 GitHub Pages 跳过 Jekyll 处理，直接按静态文件伺服 |

## 已知边界

- 浏览器版固定单线程搜索（`workers=1`）。最难的那几关（世界级）可能要几十秒到一两分钟，
  属正常；预算调到「攻坚（5 分钟）」更稳。
- 游戏画面在 iframe 里按原尺寸显示，窗口小时会有黑边，拖大窗口即可。
- 求解器不会记录、上传任何数据；`localStorage` 里只存一个 `websolver.gameUrl` 记住你填过的地址。