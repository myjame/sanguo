class_name AdvisorBanner
extends PanelContainer

## 可复用 RTK11 PK 暗漆鎏金军师进言横条（左肖像 + 右进言台词 + 彩色估算胜率条）

var _portrait: OfficerPortrait
var _title_lbl: Label
var _verdict_lbl: Label
var _quote_lbl: Label
var _rate_bar: ProgressBar
var _pct_lbl: Label

func _init() -> void:
	custom_minimum_size = Vector2(0, 96)
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(6, 2, Color(0.11, 0.10, 0.09, 0.96)))

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	add_child(row)

	_portrait = OfficerPortrait.new(Vector2(64, 80))
	_portrait.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(_portrait)

	var rv := VBoxContainer.new()
	rv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	rv.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	rv.add_theme_constant_override("separation", 4)
	row.add_child(rv)

	var head_row := HBoxContainer.new()
	head_row.add_theme_constant_override("separation", 8)
	rv.add_child(head_row)

	_title_lbl = Label.new()
	_title_lbl.text = "军师 · 暂缺"
	_title_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_title_lbl.add_theme_font_override("font", InkTheme.get_font())
	_title_lbl.add_theme_font_size_override("font_size", 15)
	_title_lbl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	head_row.add_child(_title_lbl)

	_verdict_lbl = Label.new()
	_verdict_lbl.text = ""
	_verdict_lbl.add_theme_font_override("font", InkTheme.get_font())
	_verdict_lbl.add_theme_font_size_override("font_size", 13)
	_verdict_lbl.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	head_row.add_child(_verdict_lbl)

	_quote_lbl = Label.new()
	_quote_lbl.text = "「主公若有谋断，请先择定目标。」"
	_quote_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_quote_lbl.add_theme_font_override("font", InkTheme.get_font())
	_quote_lbl.add_theme_font_size_override("font_size", 13)
	_quote_lbl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	rv.add_child(_quote_lbl)

	var bar_row := HBoxContainer.new()
	bar_row.add_theme_constant_override("separation", 8)
	rv.add_child(bar_row)

	var bar_cap := Label.new()
	bar_cap.text = "估算胜率"
	bar_cap.add_theme_font_override("font", InkTheme.get_font())
	bar_cap.add_theme_font_size_override("font_size", 12)
	bar_cap.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	bar_row.add_child(bar_cap)

	_rate_bar = ProgressBar.new()
	_rate_bar.min_value = 0.0
	_rate_bar.max_value = 100.0
	_rate_bar.value = 0.0
	_rate_bar.show_percentage = false
	_rate_bar.custom_minimum_size = Vector2(0, 14)
	_rate_bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_rate_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_rate_bar.add_theme_stylebox_override("background", InkTheme.make_progress_style(Color("#2a241c"), InkTheme.BRASS_BORDER, 3))
	_rate_bar.add_theme_stylebox_override("fill", InkTheme.make_progress_style(InkTheme.GOLD, InkTheme.BRASS_LIGHT, 3))
	bar_row.add_child(_rate_bar)

	_pct_lbl = Label.new()
	_pct_lbl.text = "--%"
	_pct_lbl.custom_minimum_size = Vector2(46, 0)
	_pct_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_pct_lbl.add_theme_font_override("font", InkTheme.get_font())
	_pct_lbl.add_theme_font_size_override("font_size", 13)
	_pct_lbl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	bar_row.add_child(_pct_lbl)

func show_advice(advice: Dictionary, faction_color: Color = InkTheme.JADE) -> void:
	if advice.is_empty():
		_portrait.clear_officer()
		_title_lbl.text = "军师 · 暂缺"
		_verdict_lbl.text = "未委任"
		_verdict_lbl.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
		_quote_lbl.text = "「尚无在任军师，请于内政『人事与名宝』页择贤任命。」"
		_rate_bar.value = 0.0
		_pct_lbl.text = "--%"
		_pct_lbl.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
		return

	var advisor_v: Variant = advice.get("advisor", {})
	var advisor_off: Dictionary = advisor_v if advisor_v is Dictionary else {}
	var adv_name: String = str(advice.get("advisor_name", str(advisor_off.get("name", "幕僚"))))
	var adv_int: int = int(advice.get("advisor_int", 0))
	var est_pct: int = clampi(int(round(float(advice.get("est_pct", 0)))), 0, 100)
	var predicted_ok: bool = bool(advice.get("predicted_success", est_pct >= 50))
	var quote: String = str(advice.get("quote", "臣以为此事当审慎行事。"))

	if advisor_off.is_empty():
		_portrait.clear_officer()
	else:
		_portrait.set_officer(advisor_off, faction_color, "军师")

	_title_lbl.text = "军师 · %s（智%d）" % [adv_name, adv_int]
	_quote_lbl.text = quote if quote.begins_with("「") else "「%s」" % quote

	var fill_col: Color = InkTheme.JADE if est_pct >= 70 else (InkTheme.GOLD if est_pct >= 45 else InkTheme.CINNABAR)
	_rate_bar.value = float(est_pct)
	_rate_bar.add_theme_stylebox_override("fill", InkTheme.make_progress_style(fill_col, InkTheme.BRASS_LIGHT, 3))
	_pct_lbl.text = "%d%%" % est_pct
	_pct_lbl.add_theme_color_override("font_color", fill_col.lightened(0.28))

	if predicted_ok:
		_verdict_lbl.text = "● 进言：可成"
		_verdict_lbl.add_theme_color_override("font_color", Color("#7ec868"))
	else:
		_verdict_lbl.text = "▲ 进言：慎行"
		_verdict_lbl.add_theme_color_override("font_color", Color("#e58a66"))
