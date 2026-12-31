class_name TurnSummaryBar
extends PanelContainer

## 旬末军情快报条（右上顶栏下方暗漆鎏金浮卡，最多展示 5 条并支持点击飞镜定位）

signal jump_to_hex(q: int, r: int)

const MAX_DISPLAY_ITEMS: int = 5

var _title_lbl: Label = null
var _items_vbox: VBoxContainer = null

func _ready() -> void:
	anchor_left = 1.0
	anchor_right = 1.0
	anchor_top = 0.0
	anchor_bottom = 0.0
	offset_left = -336.0
	offset_right = -12.0
	offset_top = 58.0
	custom_minimum_size = Vector2(324.0, 0.0)
	size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	visible = false

	var sb := InkTheme.make_lacquer_panel(6, 2, Color(0.11, 0.09, 0.08, 0.94))
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	add_theme_stylebox_override("panel", sb)

	var root_v := VBoxContainer.new()
	root_v.add_theme_constant_override("separation", 5)
	add_child(root_v)

	var header_h := HBoxContainer.new()
	header_h.add_theme_constant_override("separation", 6)
	root_v.add_child(header_h)

	_title_lbl = Label.new()
	_title_lbl.text = "★ 旬末军情快报（0条）"
	_title_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_title_lbl.add_theme_font_size_override("font_size", 13)
	_title_lbl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	header_h.add_child(_title_lbl)

	var close_btn := Button.new()
	close_btn.text = "×"
	close_btn.flat = true
	close_btn.custom_minimum_size = Vector2(22, 22)
	close_btn.add_theme_font_size_override("font_size", 15)
	close_btn.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	close_btn.add_theme_color_override("font_hover_color", InkTheme.BRASS_LIGHT)
	close_btn.pressed.connect(func():
		SoundEngine.play("click")
		visible = false
	)
	header_h.add_child(close_btn)

	var sep := HSeparator.new()
	root_v.add_child(sep)

	_items_vbox = VBoxContainer.new()
	_items_vbox.add_theme_constant_override("separation", 3)
	root_v.add_child(_items_vbox)

func _kind_prefix(kind: String) -> String:
	match kind:
		"battle", "combat", "capture":
			return "⚔ "
		"build", "merge", "facility":
			return "🏯 "
		"tech", "research":
			return "📜 "
		"bandit", "alert":
			return "⚠ "
		"harvest", "rank", "event":
			return "★ "
		_:
			return "• "

func _kind_color(kind: String) -> Color:
	match kind:
		"battle", "combat", "capture":
			return Color("#f0a090")
		"build", "merge", "facility":
			return Color("#e8d49c")
		"tech", "research":
			return Color("#88d4c4")
		"bandit", "alert":
			return Color("#ff9966")
		_:
			return InkTheme.IVORY_TEXT

func show_highlights(items: Array) -> void:
	if _items_vbox == null or _title_lbl == null:
		return
	for c in _items_vbox.get_children():
		c.queue_free()

	if items.is_empty():
		visible = false
		return

	var total: int = items.size()
	var shown_count: int = mini(total, MAX_DISPLAY_ITEMS)
	_title_lbl.text = "★ 旬末军情快报（%d条）" % total

	for i in range(shown_count):
		var raw_item: Variant = items[i]
		if not (raw_item is Dictionary):
			continue
		var it: Dictionary = raw_item
		var kind_s: String = str(it.get("kind", ""))
		var txt: String = str(it.get("text", "")).strip_edges()
		if txt == "":
			continue
		var hq: int = int(it.get("q", -1))
		var hr: int = int(it.get("r", -1))
		var has_pos: bool = (hq >= 0 and hr >= 0)

		var btn := Button.new()
		btn.text = _kind_prefix(kind_s) + txt + (" [定位]" if has_pos else "")
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		btn.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		btn.clip_text = false
		btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		btn.flat = true
		btn.add_theme_font_size_override("font_size", 12)
		btn.add_theme_color_override("font_color", _kind_color(kind_s))
		btn.add_theme_color_override("font_hover_color", InkTheme.BRASS_LIGHT)
		btn.add_theme_color_override("font_pressed_color", Color.WHITE)
		if has_pos:
			btn.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
			var jq: int = hq
			var jr: int = hr
			btn.pressed.connect(func():
				SoundEngine.play("click")
				jump_to_hex.emit(jq, jr)
			)
		else:
			btn.mouse_default_cursor_shape = Control.CURSOR_ARROW
		_items_vbox.add_child(btn)

	visible = true
	reset_size()
