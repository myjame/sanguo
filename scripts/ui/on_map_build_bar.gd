class_name OnMapBuildBar
extends PanelContainer

## 大地图活地块建造与「吸收合并」快捷选择条（无需切进表格弹窗）

signal building_picked(kind: String)
signal closed

const GROUPS: Array = [
	{"id": "merge", "label": "基础合并(1→3)", "kinds": ["market", "farm", "barracks", "smithy", "stable"]},
	{"id": "aura",  "label": "光环增产(×1.5)", "kinds": ["mint", "granary", "grand_market", "fish_market", "black_market", "military_farm"]},
	{"id": "func",  "label": "功能进阶",       "kinds": ["workshop", "shipyard", "strategy_hall", "seal_hall", "diplomacy_hall", "talent_hall", "drill_ground"]},
]

var _group_idx: int = 0
var _selected_kind: String = "market"
var _city_name: String = ""
var _vbox: VBoxContainer

func _init() -> void:
	visible = false
	var sb := InkTheme.make_lacquer_panel(8, 2, Color(0.11, 0.10, 0.09, 0.95))
	add_theme_stylebox_override("panel", sb)
	_vbox = VBoxContainer.new()
	_vbox.add_theme_constant_override("separation", 6)
	add_child(_vbox)

func open_for_city(city_name: String, default_kind: String = "market") -> void:
	_city_name = city_name
	_selected_kind = default_kind
	visible = true
	_rebuild()
	building_picked.emit(_selected_kind)

func _rebuild() -> void:
	for c in _vbox.get_children():
		c.queue_free()
	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 8)
	_vbox.add_child(top)
	var title := Label.new()
	title.text = "【%s · 地图建造】点绿格动工" % _city_name
	title.add_theme_font_size_override("font_size", 13)
	title.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.clip_text = true
	top.add_child(title)

	for i in range(GROUPS.size()):
		var g: Dictionary = GROUPS[i]
		var gb := Button.new()
		gb.text = str(g["label"])
		gb.add_theme_font_size_override("font_size", 12)
		if i == _group_idx:
			InkTheme.style_lacquer_accent_button(gb)
		else:
			InkTheme.style_lacquer_button(gb)
		var gi: int = i
		gb.pressed.connect(func():
			_group_idx = gi
			var kinds: Array = GROUPS[gi]["kinds"]
			if not kinds.has(_selected_kind):
				_selected_kind = str(kinds[0])
				building_picked.emit(_selected_kind)
			_rebuild()
		)
		top.add_child(gb)

	var done_b := Button.new()
	done_b.text = "完成 (Esc)"
	done_b.add_theme_font_size_override("font_size", 12)
	InkTheme.style_lacquer_button(done_b)
	done_b.pressed.connect(func():
		visible = false
		closed.emit()
	)
	top.add_child(done_b)

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 4)
	_vbox.add_child(row)
	var kinds: Array = GROUPS[_group_idx]["kinds"]
	var btn_w: float = 114.0 if kinds.size() <= 5 else (98.0 if kinds.size() == 6 else 84.0)
	for k in kinds:
		var bk: String = str(k)
		var bd: Dictionary = DomesticEngine.BUILDINGS.get(bk, {})
		var b := Button.new()
		b.text = "[%s] %s\n%d金 · %d旬" % [str(bd.get("short", "建")), str(bd.get("name", bk)), int(bd.get("cost", 200)), int(bd.get("xuns", 1))]
		b.tooltip_text = str(bd.get("desc", ""))
		b.custom_minimum_size = Vector2(btn_w, 42)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.add_theme_font_size_override("font_size", 11)
		if bk == _selected_kind:
			InkTheme.style_lacquer_accent_button(b)
		else:
			InkTheme.style_lacquer_button(b)
		b.pressed.connect(func():
			_selected_kind = bk
			SoundEngine.play("click")
			building_picked.emit(bk)
			_rebuild()
		)
		row.add_child(b)

	var desc_l := Label.new()
	var sel_bd: Dictionary = DomesticEngine.BUILDINGS.get(_selected_kind, {})
	desc_l.text = "当前：%s — %s" % [str(sel_bd.get("name", "")), str(sel_bd.get("desc", ""))]
	desc_l.add_theme_font_size_override("font_size", 12)
	desc_l.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	desc_l.clip_text = true
	_vbox.add_child(desc_l)
