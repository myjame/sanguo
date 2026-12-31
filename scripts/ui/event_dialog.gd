class_name EventDialog
extends DialogBase

## 史诗双将历史事件卷轴弹窗（顶部暗漆鎏金双将肖像画轴 + 宣纸正文 + 精确数值标签抉择卡片）

signal event_resolved

var state: Dictionary
var data: Dictionary

func _init(p_state: Dictionary, p_data: Dictionary) -> void:
	state = p_state
	data = p_data
	var ev: Dictionary = state.get("active_event", {})
	super._init("历史事件 · %s" % str(ev.get("title", "群雄风云")), 760.0, 520.0)
	_build(ev)

func _lookup_officer_by_name(off_name: String) -> Dictionary:
	if off_name == "":
		return {}
	var by_name: Dictionary = data.get("officers_by_name", {})
	if by_name.has(off_name):
		return by_name[off_name]
	var officers_dict: Dictionary = state.get("officers", {})
	for oid_v in officers_dict.keys():
		var o: Dictionary = officers_dict[oid_v]
		if str(o.get("name", "")) == off_name:
			return o
	return {}

func _officer_faction_color(off: Dictionary, fallback: Color) -> Color:
	var fid: String = str(off.get("faction", off.get("default_faction", "")))
	var f_info: Dictionary = state.get("factions", {}).get(fid, {})
	if f_info.is_empty():
		f_info = data.get("factions_by_id", {}).get(fid, {})
	if f_info.has("color"):
		return Color(str(f_info["color"]))
	return fallback

func _build(ev: Dictionary) -> void:
	var pf: String = str(state.get("player_faction", ""))
	var pfac: Dictionary = state.get("factions", {}).get(pf, {})
	var pf_col := Color(str(pfac.get("color", "#3c6e63")))

	var featured_v: Variant = ev.get("featured_officers", [])
	var featured: Array = featured_v if featured_v is Array else []
	var left_off: Dictionary = {}
	var right_off: Dictionary = {}
	if featured.size() >= 1:
		left_off = _lookup_officer_by_name(str(featured[0]))
	if featured.size() >= 2:
		right_off = _lookup_officer_by_name(str(featured[1]))
	if left_off.is_empty() and right_off.is_empty():
		left_off = _lookup_officer_by_name(str(pfac.get("leader_name", "")))

	# 顶部暗漆鎏金双将画轴区
	var scroll_card := PanelContainer.new()
	scroll_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll_card.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(8, 2, Color(0.11, 0.10, 0.09, 0.96)))
	body_vbox.add_child(scroll_card)

	var scroll_row := HBoxContainer.new()
	scroll_row.alignment = BoxContainer.ALIGNMENT_CENTER
	scroll_row.add_theme_constant_override("separation", 18)
	scroll_card.add_child(scroll_row)

	var lp := OfficerPortrait.new(Vector2(96, 118))
	if left_off.is_empty():
		lp.clear_officer()
	else:
		var l_sk: String = str(data.get("skills_by_id", {}).get(str(left_off.get("skill_id", "")), {}).get("name", ""))
		lp.set_officer(left_off, _officer_faction_color(left_off, pf_col), l_sk if l_sk != "无" else "")
	scroll_row.add_child(lp)

	var title_v := VBoxContainer.new()
	title_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title_v.alignment = BoxContainer.ALIGNMENT_CENTER
	title_v.add_theme_constant_override("separation", 6)
	scroll_row.add_child(title_v)

	var sub_lbl := Label.new()
	sub_lbl.text = "— 史 诗 演 义 · 风 云 际 会 —"
	sub_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub_lbl.add_theme_font_override("font", InkTheme.get_font())
	sub_lbl.add_theme_font_size_override("font_size", 12)
	sub_lbl.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	title_v.add_child(sub_lbl)

	var ev_title := Label.new()
	ev_title.text = str(ev.get("title", "历史事件"))
	ev_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	ev_title.add_theme_font_override("font", InkTheme.get_font())
	ev_title.add_theme_font_size_override("font_size", 28)
	ev_title.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	title_v.add_child(ev_title)

	var date_lbl := Label.new()
	date_lbl.text = GameStateBuilder.format_date(state)
	date_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	date_lbl.add_theme_font_override("font", InkTheme.get_font())
	date_lbl.add_theme_font_size_override("font_size", 13)
	date_lbl.add_theme_color_override("font_color", InkTheme.IVORY_TEXT)
	title_v.add_child(date_lbl)

	if not right_off.is_empty():
		var rp := OfficerPortrait.new(Vector2(96, 118))
		var r_sk: String = str(data.get("skills_by_id", {}).get(str(right_off.get("skill_id", "")), {}).get("name", ""))
		rp.set_officer(right_off, _officer_faction_color(right_off, InkTheme.CINNABAR), r_sk if r_sk != "无" else "")
		scroll_row.add_child(rp)

	# 宣纸描述区
	var paper_card := PanelContainer.new()
	paper_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	paper_card.add_theme_stylebox_override("panel", InkTheme.make_panel_style(InkTheme.PAPER_BG, InkTheme.INK_BORDER, 1, 6))
	body_vbox.add_child(paper_card)

	var desc_lbl := Label.new()
	desc_lbl.text = str(ev.get("description", ""))
	desc_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	desc_lbl.add_theme_font_override("font", InkTheme.get_font())
	desc_lbl.add_theme_font_size_override("font_size", 15)
	desc_lbl.add_theme_color_override("font_color", InkTheme.INK_DEEP)
	paper_card.add_child(desc_lbl)

	var hint_lbl := DialogBase.add_info(body_vbox, "请主公颁行抉择：", InkTheme.CINNABAR, 14)
	hint_lbl.add_theme_font_override("font", InkTheme.get_font())

	var choices_v: Variant = ev.get("choices", [])
	var choices: Array = choices_v if choices_v is Array else []
	for ch_v in choices:
		var ch: Dictionary = ch_v
		var cid: String = str(ch.get("id", ""))
		var delta_tag: String = _format_delta_tags(ch)
		var btn := Button.new()
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		btn.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		btn.custom_minimum_size = Vector2(0, 56)
		btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		btn.add_theme_font_size_override("font_size", 13)
		var head_line: String = "【%s】" % str(ch.get("label", cid))
		if delta_tag != "":
			head_line += "   " + delta_tag
		btn.text = "%s\n%s" % [head_line, str(ch.get("description", ""))]
		if cid == "mobilize":
			InkTheme.style_primary_button(btn)
		elif cid == "relief":
			InkTheme.style_jade_button(btn)
		else:
			InkTheme.style_gold_button(btn)
		btn.pressed.connect(func():
			TurnEngine.resolve_event(cid, state)
			SoundEngine.play("seal")
			event_resolved.emit()
			queue_free()
		)
		body_vbox.add_child(btn)

func _format_delta_tags(ch: Dictionary) -> String:
	var parts: Array[String] = []
	var gold_cost: int = int(ch.get("gold_cost", 0))
	var gold_gain: int = int(ch.get("gold_gain", 0))
	var food_cost: int = int(ch.get("food_cost", 0))
	var food_gain: int = int(ch.get("food_gain", 0))
	var troops_gain: int = int(ch.get("troops_gain", 0))
	var troops_cost: int = int(ch.get("troops_cost", 0))
	var order_gain: int = int(ch.get("order_gain", 0))
	var order_cost: int = int(ch.get("order_cost", 0))
	var spirit_gain: int = int(ch.get("spirit_gain", 0))
	var spirit_cost: int = int(ch.get("spirit_cost", 0))
	var rel_gain: int = int(ch.get("relation_gain", 0))
	var tp_gain: int = int(ch.get("tp_gain", 0))
	if gold_cost > 0:
		parts.append("金-%d" % gold_cost)
	if gold_gain > 0:
		parts.append("金+%d" % gold_gain)
	if food_cost > 0:
		parts.append("粮-%d" % food_cost)
	if food_gain > 0:
		parts.append("粮+%d" % food_gain)
	if troops_cost > 0:
		parts.append("兵-%d" % troops_cost)
	if troops_gain > 0:
		parts.append("兵+%d" % troops_gain)
	if order_gain > 0:
		parts.append("治安+%d" % order_gain)
	if order_cost > 0:
		parts.append("治安-%d" % order_cost)
	if spirit_gain > 0:
		parts.append("气力+%d" % spirit_gain)
	if spirit_cost > 0:
		parts.append("气力-%d" % spirit_cost)
	if rel_gain > 0:
		parts.append("关系+%d" % rel_gain)
	if tp_gain > 0:
		parts.append("技巧P+%d" % tp_gain)
	if parts.is_empty():
		return ""
	return "[%s]" % " | ".join(parts)
