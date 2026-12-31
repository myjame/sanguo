class_name HelpGuideDialog
extends DialogBase

## F1 交互与快捷键指引卡（双列 4 张暗漆/宣纸知识卡片）

func _init() -> void:
	super._init("操作指引与快捷键速查 (F1)", 860.0, 600.0)
	_build()

func _build() -> void:
	body_vbox.add_theme_constant_override("separation", 8)

	var intro := DialogBase.add_info(
		body_vbox,
		"《群雄志》沿用经典战棋与 RTK11 PK 交互习惯，点击弹窗外宣纸遮罩或按 Esc 可随时关闭本指引卡。",
		InkTheme.INK_MUTED, 13
	)
	intro.add_theme_font_override("font", InkTheme.get_font())

	var grid := GridContainer.new()
	grid.columns = 2
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	grid.size_flags_vertical = Control.SIZE_EXPAND_FILL
	grid.add_theme_constant_override("h_separation", 12)
	grid.add_theme_constant_override("v_separation", 10)
	body_vbox.add_child(grid)

	# 卡片 1：鼠标与大地图操作
	var card1_items: Array = [
		{"key": "左键选城/部队", "desc": "弹出悬浮层级菜单，直接发起内政、出征、战法或计略。"},
		{"key": "蓝格直移", "desc": "选中己方部队后，点击高亮蓝色六角格立即行军。"},
		{"key": "右键取消/撤销", "desc": "逐级退出当前指令或撤销尚未行动的本回合移动。"},
		{"key": "滚轮缩放舆图", "desc": "在宏观天下大势与城周细格间平滑缩放切换。"},
		{"key": "拖拽 / WASD", "desc": "按住拖拽或使用 WASD / 方向键自由平移大地图镜头。"},
		{"key": "小地图直飞", "desc": "点击右下角缩略小地图任意位置，镜头瞬间直飞该处。"},
	]
	grid.add_child(_make_guide_card("一、鼠标与大地图操作", InkTheme.JADE, card1_items))

	# 卡片 2：常用快捷键
	var card2_items: Array = [
		{"key": "Tab", "desc": "轮询选中待命（尚未行动）的我方部队。"},
		{"key": "M", "desc": "轮询聚焦我方执掌的都市。"},
		{"key": "Space", "desc": "快速聚焦镜头至我方首座都市。"},
		{"key": "F1", "desc": "打开 / 关闭操作指引与快捷键速查卡。"},
		{"key": "Ctrl + K", "desc": "打开快速检索定位面板（城 / 关 / 港 / 部队）。"},
		{"key": "F5 / F9", "desc": "快捷存档 / 快捷读档。"},
		{"key": "Z", "desc": "悔棋（回退上一步关键操作）。"},
		{"key": "F2 / `", "desc": "呼出神策秘籍与 PK 内置全能编辑器。"},
		{"key": "F11", "desc": "切换全屏 / 窗口显示模式。"},
	]
	grid.add_child(_make_guide_card("二、常用快捷键", InkTheme.CINNABAR, card2_items))

	# 卡片 3：RTK11 PK 核心机制
	var card3_items: Array = [
		{"key": "吸收合并 Lv.1→3", "desc": "城周相邻同类内政用地可吸收合并升级，大幅提高产出。"},
		{"key": "光环建筑 ×1.5", "desc": "造币厂提升相邻市场金钱、谷仓提升相邻农场粮草 ×1.5。"},
		{"key": "军师进言", "desc": "登庸、流言、驱虎吞狼、二虎竞食皆附军师建言与成功率参考。"},
		{"key": "1主2副三特技", "desc": "主将与最多 2 名副将的唯一特技叠加生效，战力倍增。"},
		{"key": "结义 / 赐婚支援", "desc": "义兄弟与配偶相邻出战可触发强力支援攻击。"},
		{"key": "风向连环火海", "desc": "火矢与火球沿当旬风向蔓延引爆，借风破阵事半功倍。"},
	]
	grid.add_child(_make_guide_card("三、RTK11 PK 核心机制", InkTheme.GOLD, card3_items))

	# 卡片 4：便携单目录与三层神策
	var card4_items: Array = [
		{"key": "便携 saves/ 目录", "desc": "全部存档集中于程序目录 saves/，仅只读时回退 user://saves/。"},
		{"key": "22 槽位管理", "desc": "含自动存档、快存与 20 个手动槽位，原子写盘防损坏。"},
		{"key": "独立 JSON 互通", "desc": "支持导出 / 导入单文件 JSON 存档，方便备份与迁移。"},
		{"key": "F2 神策编辑器", "desc": "随时编辑势力资源、城池属性、武将能力、特技与外交条约。"},
		{"key": "快捷神策栏", "desc": "选中部队时可从快捷栏一键补兵、回气或切换状态。"},
		{"key": "[神策] 印记", "desc": "启用神策后，通关名人堂将标注 [神策] 以区分正统通史。"},
	]
	grid.add_child(_make_guide_card("四、便携单目录与三层神策", Color("#5a6f8f"), card4_items))

	var footer_row := HBoxContainer.new()
	footer_row.alignment = BoxContainer.ALIGNMENT_CENTER
	body_vbox.add_child(footer_row)

	var ok_btn := Button.new()
	ok_btn.text = "知晓并关闭 (Esc)"
	ok_btn.custom_minimum_size = Vector2(200, 38)
	InkTheme.style_primary_button(ok_btn)
	ok_btn.pressed.connect(func():
		SoundEngine.play("click")
		closed.emit()
		queue_free()
	)
	footer_row.add_child(ok_btn)

func _make_guide_card(title: String, accent: Color, items: Array) -> PanelContainer:
	var card := PanelContainer.new()
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	card.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var sb := InkTheme.make_lacquer_panel(6, 2, InkTheme.LACQUER_CARD)
	sb.border_color = accent.lightened(0.18)
	sb.shadow_size = 3
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 7
	sb.content_margin_bottom = 7
	card.add_theme_stylebox_override("panel", sb)

	var v := VBoxContainer.new()
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.size_flags_vertical = Control.SIZE_EXPAND_FILL
	v.add_theme_constant_override("separation", 4)
	card.add_child(v)

	var title_lbl := Label.new()
	title_lbl.text = title
	title_lbl.add_theme_font_override("font", InkTheme.get_font())
	title_lbl.add_theme_font_size_override("font_size", 15)
	title_lbl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	v.add_child(title_lbl)

	var line := ColorRect.new()
	line.custom_minimum_size = Vector2(0, 1)
	line.color = accent.lightened(0.25)
	v.add_child(line)

	for item_v in items:
		var item: Dictionary = item_v
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		v.add_child(row)

		var badge := PanelContainer.new()
		badge.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		var bsb := StyleBoxFlat.new()
		bsb.bg_color = Color(accent.r * 0.45, accent.g * 0.45, accent.b * 0.45, 0.92)
		bsb.border_color = accent.lightened(0.32)
		bsb.set_border_width_all(1)
		bsb.set_corner_radius_all(3)
		bsb.content_margin_left = 6
		bsb.content_margin_right = 6
		bsb.content_margin_top = 1
		bsb.content_margin_bottom = 1
		badge.add_theme_stylebox_override("panel", bsb)
		badge.custom_minimum_size = Vector2(108, 0)
		row.add_child(badge)

		var kl := Label.new()
		kl.text = str(item.get("key", ""))
		kl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		kl.add_theme_font_override("font", InkTheme.get_font())
		kl.add_theme_font_size_override("font_size", 11)
		kl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
		badge.add_child(kl)

		var dl := Label.new()
		dl.text = str(item.get("desc", ""))
		dl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		dl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		dl.add_theme_font_override("font", InkTheme.get_font())
		dl.add_theme_font_size_override("font_size", 12)
		dl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
		row.add_child(dl)

	return card
