$ErrorActionPreference = "Stop"
$godot = "$env:LOCALAPPDATA\Godot4\Godot_v4.8-stable_win64_console.exe"
if (-not (Test-Path $godot)) {
    Write-Error "Godot 4.8 executable not found at $godot"
    exit 1
}

Write-Host "=== Step 1: Import & Run Headless Core Test Suite ==="
& $godot --headless --path . --import --quit
& $godot --headless --path . -s res://tests/run_tests.gd
if ($LASTEXITCODE -ne 0) {
    Write-Error "Headless tests failed!"
    exit $LASTEXITCODE
}

Write-Host "=== Step 2: Export Portable Windows Executable ==="
$outDir = "release\群雄志"
if (Test-Path $outDir) { Remove-Item $outDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path "$outDir\saves","$outDir\docs" | Out-Null

& $godot --headless --path . --export-release "Windows Desktop" "$outDir\群雄志.exe"
if ($LASTEXITCODE -ne 0) {
    Write-Error "Export failed!"
    exit $LASTEXITCODE
}

Write-Host "=== Step 3: Assemble Single-Directory Portable Bundle ==="
Copy-Item "docs\*.md" "$outDir\docs\" -Force
$readmeTxt = @"
《群雄志 · 三国策略战役 v4.5.0》（Godot 4 原生离线桌面便携版）
================================================================

1. 直接双击本目录下的【群雄志.exe】即可离线游玩，无需安装任何运行环境、无需浏览器、无需联网。
2. 所有存档、自建武将、功勋与名人堂记录、独立 JSON 导入导出文件与设置均默认保存在本目录的【saves\】文件夹下；拷走整个【群雄志】文件夹即可完整迁移全部进度。
3. 详细玩法说明、改造方案与完成度报告、快捷键、三层神策作弊与全 68 特技/32 技巧百科请查阅本目录的【docs\】文件夹。

v4.5.0 版本亮点：
  · 天下军政总览（势力/都市/武将/部队 4 标签可排序台账）
  · 史诗通关/败北竹简结算卷轴 & F1 交互与快捷键指引卡
  · 工笔水墨肖像兵器、96x64 精细中国版图、暴击特技刀锋切入横幅与旬末军情快报
  · 军师进言与任命、登庸/俘虏三态处置、都市计略、结义赐婚与 22 项双将史实事件
  · 暗漆鎏金 UI、悬浮层级菜单、战斗实时预测、多旬自动行军与大地图吸收合并预览

常用快捷键：
  F1              交互与快捷键指引卡
  WASD / 方向键   平移地图
  鼠标滚轮        平滑缩放
  右键拖拽        拖拽地图
  Tab / M         巡检待命部队 / 执掌都市
  F5 / F9         快速存档 / 快速读档
  Z               悔棋回溯上一步
  Ctrl+K          快速检索定位（城池/关隘/港口/部队）
  F2 / `          神策秘籍与 PK 内置全能编辑器
  F11             全屏切换
"@
Set-Content -Path "$outDir\README.txt" -Value $readmeTxt -Encoding UTF8

Get-ChildItem -Recurse $outDir | Select-Object FullName, Length | Format-Table -AutoSize
Write-Host "=== BUILD COMPLETE: $outDir\群雄志.exe ==="
