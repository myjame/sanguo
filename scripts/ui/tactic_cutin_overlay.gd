class_name TacticCutInOverlay
extends Control

## RTK11 PK 暴击 / 特技 / 连携刀锋横幅切入演出叠加层（全屏无阻断）

var _banner: _CutinBanner = null
var _portrait: OfficerPortrait = null
var _badge_panel: PanelContainer = null
var _badge_lbl: Label = null
var _headline_lbl: Label = null
var _quote_lbl: Label = null
var _tween: Tween = null
var _accent_color: Color = InkTheme.CINNABAR
var _faction_color: Color = InkTheme.JADE

class _CutinBanner extends Control:
	var accent_color: Color = InkTheme.CINNABAR
	var faction_color: Color = InkTheme.JADE

	func _ready() -> void:
		mouse_filter = Control.MOUSE_FILTER_IGNORE

	func _draw() -> void:
		var w: float = size.x
		var h: float = size.y
		if w < 20.0 or h < 20.0:
			return

		# 1. 暗漆半透刀锋底带（略带斜切气势，使用凸四边形避免三角化警告）
		draw_rect(Rect2(Vector2(0.0, 12.0), Vector2(w, h - 24.0)), Color(0.07, 0.06, 0.05, 0.88), true)

		# 左右渐隐边缘叠层，增强宽幅卷轴感
		var edge_w: float = minf(160.0, w * 0.16)
		draw_rect(Rect2(Vector2(0.0, 12.0), Vector2(edge_w, h - 24.0)), Color(0.03, 0.02, 0.02, 0.28), true)
		draw_rect(Rect2(Vector2(w - edge_w, 12.0), Vector2(edge_w, h - 24.0)), Color(0.03, 0.02, 0.02, 0.28), true)

		# 2. 中部朱砂/主题色与势力色微光衬带
		var mid_col := Color(accent_color.r, accent_color.g, accent_color.b, 0.24)
		draw_rect(Rect2(Vector2(0.0, h * 0.22), Vector2(w, h * 0.56)), mid_col, true)
		var fac_strip := Color(faction_color.r, faction_color.g, faction_color.b, 0.20)
		draw_rect(Rect2(Vector2(0.0, h * 0.12), Vector2(w * 0.42, h * 0.76)), fac_strip, true)

		# 3. 刀锋斜切光纹（朱砂 / 鎏金斜带）
		var cx: float = w * 0.5
		var slash_col_1 := Color(accent_color.r, accent_color.g, accent_color.b, 0.52)
		var slash_col_2 := Color(InkTheme.BRASS_LIGHT.r, InkTheme.BRASS_LIGHT.g, InkTheme.BRASS_LIGHT.b, 0.26)
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - 460.0, 12.0),
			Vector2(cx - 380.0, 12.0),
			Vector2(cx - 420.0, h - 12.0),
			Vector2(cx - 500.0, h - 12.0),
		]), slash_col_1)
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx + 210.0, 12.0),
			Vector2(cx + 260.0, 12.0),
			Vector2(cx + 205.0, h - 12.0),
			Vector2(cx + 155.0, h - 12.0),
		]), slash_col_2)
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx + 288.0, 12.0),
			Vector2(cx + 306.0, 12.0),
			Vector2(cx + 251.0, h - 12.0),
			Vector2(cx + 233.0, h - 12.0),
		]), slash_col_1)
		# 极亮细刀锋高光
		draw_line(Vector2(cx - 365.0, 14.0), Vector2(cx - 415.0, h - 14.0), Color(1.0, 0.92, 0.68, 0.55), 2.0)
		draw_line(Vector2(cx + 272.0, 14.0), Vector2(cx + 218.0, h - 14.0), Color(1.0, 0.90, 0.62, 0.45), 1.6)

		# 4. 上下双道鎏金横线 + 外缘朱砂细描
		var gold_main: Color = InkTheme.BRASS_LIGHT
		var gold_dim: Color = Color(InkTheme.BRASS_BORDER.r, InkTheme.BRASS_BORDER.g, InkTheme.BRASS_BORDER.b, 0.72)
		draw_line(Vector2(0.0, 12.0), Vector2(w, 12.0), gold_main, 2.5)
		draw_line(Vector2(0.0, 18.0), Vector2(w, 18.0), gold_dim, 1.2)
		draw_line(Vector2(0.0, h - 18.0), Vector2(w, h - 18.0), gold_dim, 1.2)
		draw_line(Vector2(0.0, h - 12.0), Vector2(w, h - 12.0), gold_main, 2.5)
		draw_line(Vector2(0.0, 9.0), Vector2(w, 9.0), Color(accent_color.r, accent_color.g, accent_color.b, 0.65), 1.4)
		draw_line(Vector2(0.0, h - 9.0), Vector2(w, h - 9.0), Color(accent_color.r, accent_color.g, accent_color.b, 0.65), 1.4)

		# 5. 肖像背衬光晕方框
		var p_left: float = maxf(24.0, cx - 392.0)
		draw_rect(Rect2(Vector2(p_left - 4.0, 6.0), Vector2(122.0, 148.0)), Color(accent_color.r, accent_color.g, accent_color.b, 0.35), true)
		draw_rect(Rect2(Vector2(p_left - 4.0, 6.0), Vector2(122.0, 148.0)), gold_main, false, 1.6)

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	visible = false
	modulate.a = 0.0
	_build_ui()

func _build_ui() -> void:
	_banner = _CutinBanner.new()
	_banner.anchor_left = 0.0
	_banner.anchor_right = 1.0
	_banner.offset_top = 155.0
	_banner.offset_bottom = 315.0
	_banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_banner)

	var center_row := HBoxContainer.new()
	center_row.anchor_left = 0.5
	center_row.anchor_right = 0.5
	center_row.offset_left = -388.0
	center_row.offset_right = 396.0
	center_row.offset_top = 10.0
	center_row.offset_bottom = 150.0
	center_row.add_theme_constant_override("separation", 24)
	center_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_banner.add_child(center_row)

	_portrait = OfficerPortrait.new(Vector2(114, 140))
	_portrait.mouse_filter = Control.MOUSE_FILTER_IGNORE
	center_row.add_child(_portrait)

	var text_col := VBoxContainer.new()
	text_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text_col.alignment = BoxContainer.ALIGNMENT_CENTER
	text_col.add_theme_constant_override("separation", 8)
	text_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	center_row.add_child(text_col)

	var badge_row := HBoxContainer.new()
	badge_row.add_theme_constant_override("separation", 10)
	badge_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	text_col.add_child(badge_row)

	_badge_panel = PanelContainer.new()
	_badge_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	badge_row.add_child(_badge_panel)

	_badge_lbl = Label.new()
	_badge_lbl.add_theme_font_size_override("font_size", 14)
	_badge_lbl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	_badge_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_badge_panel.add_child(_badge_lbl)

	var rule_line := ColorRect.new()
	rule_line.custom_minimum_size = Vector2(180, 2)
	rule_line.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	rule_line.color = Color(InkTheme.BRASS_LIGHT.r, InkTheme.BRASS_LIGHT.g, InkTheme.BRASS_LIGHT.b, 0.72)
	rule_line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	badge_row.add_child(rule_line)

	_headline_lbl = Label.new()
	_headline_lbl.add_theme_font_size_override("font_size", 32)
	_headline_lbl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	_headline_lbl.add_theme_color_override("font_outline_color", Color("#16100b"))
	_headline_lbl.add_theme_constant_override("outline_size", 6)
	_headline_lbl.add_theme_color_override("font_shadow_color", Color(0.0, 0.0, 0.0, 0.78))
	_headline_lbl.add_theme_constant_override("shadow_offset_x", 3)
	_headline_lbl.add_theme_constant_override("shadow_offset_y", 3)
	_headline_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	text_col.add_child(_headline_lbl)

	_quote_lbl = Label.new()
	_quote_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_quote_lbl.add_theme_font_size_override("font_size", 16)
	_quote_lbl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	_quote_lbl.add_theme_color_override("font_outline_color", Color("#1a1410"))
	_quote_lbl.add_theme_constant_override("outline_size", 3)
	_quote_lbl.add_theme_color_override("font_shadow_color", Color(0.0, 0.0, 0.0, 0.65))
	_quote_lbl.add_theme_constant_override("shadow_offset_x", 1)
	_quote_lbl.add_theme_constant_override("shadow_offset_y", 2)
	_quote_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	text_col.add_child(_quote_lbl)

func show_cutin(off: Dictionary, faction_color: Color, skill_badge: String, headline: String, quote: String, accent_color: Color = InkTheme.CINNABAR, hold_sec: float = 1.45) -> void:
	if _banner == null:
		_build_ui()
	if _tween != null and _tween.is_valid():
		_tween.kill()

	_accent_color = accent_color
	_faction_color = faction_color
	_banner.accent_color = accent_color
	_banner.faction_color = faction_color
	_banner.queue_redraw()

	_portrait.set_officer(off, faction_color, skill_badge)

	var badge_clean: String = skill_badge.strip_edges()
	_badge_panel.visible = (badge_clean != "")
	if badge_clean != "":
		var bsb := StyleBoxFlat.new()
		bsb.bg_color = accent_color
		bsb.border_color = InkTheme.BRASS_LIGHT
		bsb.set_border_width_all(1)
		bsb.set_corner_radius_all(3)
		bsb.content_margin_left = 10
		bsb.content_margin_right = 10
		bsb.content_margin_top = 2
		bsb.content_margin_bottom = 2
		_badge_panel.add_theme_stylebox_override("panel", bsb)
		_badge_lbl.text = "【 %s 】" % badge_clean

	_headline_lbl.text = headline
	var q_clean: String = quote.strip_edges()
	_quote_lbl.visible = (q_clean != "")
	_quote_lbl.text = "「%s」" % q_clean if q_clean != "" else ""

	visible = true
	modulate.a = 0.40
	_banner.offset_top = 148.0
	_banner.offset_bottom = 308.0

	_tween = create_tween()
	_tween.set_parallel(true)
	_tween.tween_property(self, "modulate:a", 1.0, 0.08)
	_tween.tween_property(_banner, "offset_top", 155.0, 0.10).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	_tween.tween_property(_banner, "offset_bottom", 315.0, 0.10).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	_tween.set_parallel(false)
	_tween.tween_interval(maxf(0.15, hold_sec))
	_tween.tween_property(self, "modulate:a", 0.0, 0.28).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	_tween.tween_callback(func():
		visible = false
	)

func hide_immediately() -> void:
	if _tween != null and _tween.is_valid():
		_tween.kill()
		_tween = null
	modulate.a = 0.0
	visible = false
