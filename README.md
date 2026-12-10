# Snack the Box · 关卡解法回放

一个**纯静态**的关卡解法查看站。左边选关卡，右边直接播放这一关的完整通关过程。

## 它是什么

- 打开就能用，所有数据都打包在 `playback.js` 里，**不需要任何后端**。
- 回放画面用的是游戏本体的绘制代码（`render_kit.js`），所以砖墙、地板、目标、蛇头、箱子、传送门、爆炸、染色特效看起来跟游戏里一模一样。
- 关卡按**玩家在游戏里看到的顺序和名称**排列：先按主题（学习 / 绵延 / 数字 / 传送 / 房间 / 染色 / 世界 / 对称 / 综合），主题内再按第 1、2、3… 关。页面上不出现任何内部关卡 id。

## 它不是什么

- **不识别、不读取**你浏览器里另外打开的那个游戏窗口。浏览器安全模型不允许一个标签页直接读另一个标签页的状态，硬要做到就得改游戏本体，这一版刻意不这么做。
- **不内嵌游戏**。页面里没有 iframe、没有游戏副本。
- **不在浏览器里实时求解**。世界级关卡在单线程浏览器里要几十秒到几分钟，所以解法是离线用同一套 `engine.js + solver.js` 预先算好、写进 `playback.js` 的。页面上显示的步数/难度/是否最优，与离线正式报告完全同源。

## 部署

这是个纯静态站点，扔到任何静态托管即可（GitHub Pages / Netlify / 对象存储 / Nginx）。

上传这几个文件到站点根目录：

```
index.html
app.js
playback.js
render_kit.js
replay_client.js
.nojekyll
```

`.nojekyll` 是给 GitHub Pages 用的，防止 Jekyll 处理文件。其它托管平台无视它即可。

本地预览（可选）：

```bash
node _serve_static.js 7960    # 然后打开 http://127.0.0.1:7960/
```

> `_serve_static.js`、`build_playback.js`、`build_assets.js`、`_t_player.js` 都是本地开发用的，**不要**传上去。

## 更新解法数据

改了关卡或者求解器之后，重新生成：

```bash
# 全量重跑，每关 45 秒预算
node build_playback.js --force --budget 45000

# 只补跑没解出的那几关，给更长预算（增量，已解出的会跳过）
node build_playback.js --budget 300000

# 只跑某一关（按内部 id）
node build_playback.js --only lv_xxx --budget 600000
```

生成完把 `playback.js` 替换上去就行。

## 数据格式

`playback.js` 只有一个全局变量：

```js
window.WS_PLAYBACK = {
  version: 2,
  generatedAt: '2026-...',
  budgetMs: 300000,
  themes: [ { id, order, name } ],
  levels: [
    {
      levelIdx, levelId,
      themeId, themeOrder, themeName,
      orderInTheme, seqInTheme,
      label,            // '学习 · 第 1 关'（玩家可见）
      data,             // 回放帧数据，replay_client 直接吃
      result: {         // 求解统计
        status, steps, ms, method, optimal, proven, difficulty, moves
      }
    }
  ]
}
```

`result.moves` 是长度等于 `steps` 的方向数组（`'up'|'down'|'left'|'right'`），
页面底部会把它渲染成 `↑↓←→` 序列，并支持一键复制成 `UDLR` 串方便手打。

## 已知限制

- 个别世界级关卡在给定预算内可能算不出（`result.status = 'limit'`）。这种关卡在列表里会变灰，选中后右侧会明确提示「这一关未能在预算内解出，暂时没有回放」，不会给你一个空白播放器。想补上就按上面的命令加大预算单独重跑那一关。
- 求解只在 `build_playback.js` 里跑一次，页面上看到的是快照。关卡改了记得重新生成。