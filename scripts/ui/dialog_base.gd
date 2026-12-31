class_name DialogBase
extends ColorRect

## 宣纸水墨居中弹窗基类（点击遮罩外侧或按关闭按钮可退出）

signal closed

var title_label: Label
var body_vbox: VBoxContainer
var panel: PanelContainer
var _center: CenterContainer

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	if _center != null:
		_center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

func _init(title_text: String = "", width: float = 820.0, height: float = 560.0) -> void:
	color = Color(0.08, 0.06, 0.04, 0.56)
	mouse_filter = Control.MOUSE_FILTER_STOP

	_center = CenterContainer.new()
	add_child(_center)
	_center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	panel = PanelContainer.new()
	panel.custom_minimum_size = Vector2(width, height)
	var outer_sb := InkTheme.make_panel_style(InkTheme.PAPER_PANEL, InkTheme.BRASS_BORDER, 2, 8)
	outer_sb.content_margin_left = 0
	outer_sb.content_margin_right = 0
	outer_sb.content_margin_top = 0
	outer_sb.content_margin_bottom = 0
	panel.add_theme_stylebox_override("panel", outer_sb)
	_center.add_child(panel)

	var outer := VBoxContainer.new()
	outer.add_theme_constant_override("separation", 0)
	panel.add_child(outer)

	# RTK11 深墨暗漆鎏金标题栏
	var header_bar := PanelContainer.new()
	var hsb := StyleBoxFlat.new()
	hsb.bg_color = InkTheme.LACQUER_BG
	hsb.border_color = InkTheme.BRASS_BORDER
	hsb.border_width_bottom = 2
	hsb.corner_radius_top_left = 6
	hsb.corner_radius_top_right = 6
	hsb.content_margin_left = 14
	hsb.content_margin_right = 14
	hsb.content_margin_top = 10
	hsb.content_margin_bottom = 10
	header_bar.add_theme_stylebox_override("panel", hsb)
	outer.add_child(header_bar)

	var header := HBoxContainer.new()
	header.add_theme_constant_override("separation", 10)
	header_bar.add_child(header)

	var seal_box := PanelContainer.new()
	var seal_sb := StyleBoxFlat.new()
	seal_sb.bg_color = InkTheme.CINNABAR
	seal_sb.border_color = InkTheme.BRASS_LIGHT
	seal_sb.set_border_width_all(1)
	seal_sb.set_corner_radius_all(3)
	seal_sb.content_margin_left = 6
	seal_sb.content_margin_right = 6
	seal_sb.content_margin_top = 2
	seal_sb.content_margin_bottom = 2
	seal_box.add_theme_stylebox_override("panel", seal_sb)
	header.add_child(seal_box)

	var seal := Label.new()
	seal.text = "印"
	seal.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	seal.add_theme_font_size_override("font_size", 16)
	seal_box.add_child(seal)

	title_label = Label.new()
	title_label.text = title_text
	title_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title_label.add_theme_font_size_override("font_size", 21)
	title_label.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	header.add_child(title_label)

	var close_btn := Button.new()
	close_btn.text = "关闭 (Esc)"
	InkTheme.style_lacquer_button(close_btn)
	close_btn.pressed.connect(func():
		SoundEngine.play("click")
		closed.emit()
		queue_free()
	)
	header.add_child(close_btn)

	# 宣纸正文容器
	var body_margin := MarginContainer.new()
	body_margin.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body_margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body_margin.add_theme_constant_override("margin_left", 14)
	body_margin.add_theme_constant_override("margin_right", 14)
	body_margin.add_theme_constant_override("margin_top", 10)
	body_margin.add_theme_constant_override("margin_bottom", 12)
	outer.add_child(body_margin)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body_margin.add_child(scroll)

	body_vbox = VBoxContainer.new()
	body_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body_vbox.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body_vbox.add_theme_constant_override("separation", 8)
	scroll.add_child(body_vbox)

func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.pressed and mb.button_index == MOUSE_BUTTON_LEFT:
			if panel != null and not panel.get_global_rect().has_point(mb.global_position):
				SoundEngine.play("click")
				closed.emit()
				queue_free()
				accept_event()

static func add_info(parent: Node, text: String, col: Color = InkTheme.INK_TEXT, font_sz: int = 15) -> Label:
	var l := Label.new()
	l.text = text
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_color_override("font_color", col)
	l.add_theme_font_size_override("font_size", font_sz)
	parent.add_child(l)
	return l
