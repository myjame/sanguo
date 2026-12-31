class_name CustomHeroDialog
extends DialogBase

## 自建新武将工坊（双栏实时肖像/五维雷达预览、6兵种适性定制、保存在便携 saves/custom_officers.json）

const APT_LEVELS: Array[String] = ["S", "A", "B", "C"]
const BR_LABELS: Array = [["spear", "枪"], ["halberd", "戟"], ["bow", "弩"], ["cavalry", "骑"], ["siege", "兵"], ["navy", "水"]]

var data: Dictionary
var _name_edit: LineEdit
var _skill_opt: OptionButton
var _spins: Dictionary = {}
var _apt_opts: Dictionary = {}
var _preview_portrait: OfficerPortrait
var _preview_radar: StatRadarView

func _init(p_data: Dictionary) -> void:
	data = p_data
	super._init("自 建 新 武 将 工 坊", 880.0, 600.0)
	_build()

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()

	var cols := HBoxContainer.new()
	cols.add_theme_constant_override("separation", 16)
	body_vbox.add_child(cols)

	# 左栏：属性与兵种适性表单
	var left_v := VBoxContainer.new()
	left_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left_v.add_theme_constant_override("separation", 8)
	cols.add_child(left_v)

	var g := GridContainer.new()
	g.columns = 2
	g.add_theme_constant_override("h_separation", 10)
	g.add_theme_constant_override("v_separation", 6)
	left_v.add_child(g)

	g.add_child(_lbl("姓名："))
	_name_edit = LineEdit.new()
	_name_edit.placeholder_text = "例如：林清晏"
	_name_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	g.add_child(_name_edit)

	_spins.clear()
	for pair in [["leadership","统率"], ["might","武力"], ["intellect","智力"], ["politics","政治"], ["charisma","魅力"]]:
		g.add_child(_lbl(pair[1] + "："))
		var sp := SpinBox.new()
		sp.min_value = 30
		sp.max_value = 100
		sp.value = 88
		sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		g.add_child(sp)
		_spins[pair[0]] = sp

	g.add_child(_lbl("唯一特技："))
	_skill_opt = OptionButton.new()
	_skill_opt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var idx := 0
	for sk in data.get("skills", []):
		_skill_opt.add_item("%s — %s" % [str(sk["name"]), str(sk["summary"])], idx)
		_skill_opt.set_item_metadata(idx, str(sk["id"]))
		idx += 1
	g.add_child(_skill_opt)

	var apt_lbl := _lbl("兵种适性（六系）：")
	left_v.add_child(apt_lbl)
	var apt_grid := GridContainer.new()
	apt_grid.columns = 6
	apt_grid.add_theme_constant_override("h_separation", 6)
	apt_grid.add_theme_constant_override("v_separation", 4)
	left_v.add_child(apt_grid)
	_apt_opts.clear()
	for pair in BR_LABELS:
		var v := VBoxContainer.new()
		v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var bl := Label.new()
		bl.text = str(pair[1])
		bl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		v.add_child(bl)
		var ob := OptionButton.new()
		for j in range(APT_LEVELS.size()):
			ob.add_item(APT_LEVELS[j], j)
		ob.select(1) # A
		ob.item_selected.connect(func(_i): _refresh_preview())
		v.add_child(ob)
		apt_grid.add_child(v)
		_apt_opts[pair[0]] = ob

	# 右栏：暗漆鎏金实时肖像与五维雷达预览
	var prev_p := PanelContainer.new()
	prev_p.custom_minimum_size = Vector2(320, 0)
	prev_p.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(8, 2, Color(0.11, 0.10, 0.09, 0.96)))
	cols.add_child(prev_p)

	var pv := VBoxContainer.new()
	pv.alignment = BoxContainer.ALIGNMENT_CENTER
	pv.add_theme_constant_override("separation", 10)
	prev_p.add_child(pv)

	var ph := Label.new()
	ph.text = "— 武将实时预览 —"
	ph.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	ph.add_theme_font_size_override("font_size", 15)
	ph.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
	pv.add_child(ph)

	var pr_row := HBoxContainer.new()
	pr_row.alignment = BoxContainer.ALIGNMENT_CENTER
	pr_row.add_theme_constant_override("separation", 10)
	pv.add_child(pr_row)
	_preview_portrait = OfficerPortrait.new(Vector2(114, 142))
	pr_row.add_child(_preview_portrait)
	_preview_radar = StatRadarView.new(Vector2(174, 142))
	pr_row.add_child(_preview_radar)

	var save_b := Button.new()
	save_b.text = "创建并保存至便携武将库"
	save_b.custom_minimum_size = Vector2(0, 42)
	InkTheme.style_lacquer_accent_button(save_b)
	save_b.pressed.connect(func():
		var nm := _name_edit.text.strip_edges()
		if nm == "":
			nm = "无名侠士"
		var list := SaveManager.load_custom_officers()
		var oid := "custom-%d" % (Time.get_ticks_msec() % 100000 + list.size() + 1)
		var apts := {}
		for pair in BR_LABELS:
			var ob: OptionButton = _apt_opts[pair[0]]
			apts[pair[0]] = APT_LEVELS[ob.selected]
		list.append({
			"id": oid, "name": nm, "courtesy_name": "",
			"born": 160, "appear_year": 180, "died": 320,
			"affinity_value": 75, "default_faction": "unaffiliated",
			"stats": {
				"leadership": int(_spins["leadership"].value),
				"might": int(_spins["might"].value),
				"intellect": int(_spins["intellect"].value),
				"politics": int(_spins["politics"].value),
				"charisma": int(_spins["charisma"].value),
			},
			"aptitudes": apts,
			"skill_id": str(_skill_opt.get_item_metadata(_skill_opt.selected)),
			"personality": "bold", "loyalty_affinity": "high",
			"liked_ids": [], "disliked_ids": [], "sworn_group_id": "", "spouse_id": "",
		})
		SaveManager.save_custom_officers(list)
		SoundEngine.play("seal")
		_build()
	)
	pv.add_child(save_b)

	_name_edit.text_changed.connect(func(_t): _refresh_preview())
	for k in _spins.keys():
		(_spins[k] as SpinBox).value_changed.connect(func(_v): _refresh_preview())
	_skill_opt.item_selected.connect(func(_i): _refresh_preview())
	_refresh_preview()

	body_vbox.add_child(HSeparator.new())
	var custom_list := SaveManager.load_custom_officers()
	DialogBase.add_info(body_vbox, "已保存的自建武将（共 %d 人）：" % custom_list.size(), InkTheme.INK_DEEP, 15)
	if custom_list.is_empty():
		DialogBase.add_info(body_vbox, "暂无自建武将，填写左侧资料后点击保存即可在新战役中登场。", InkTheme.INK_MUTED, 13)
	else:
		for i in range(custom_list.size()):
			var co: Dictionary = custom_list[i]
			var st: Dictionary = co.get("stats", {})
			var row := HBoxContainer.new()
			row.add_theme_constant_override("separation", 10)
			body_vbox.add_child(row)
			var sk_n := str(data.get("skills_by_id", {}).get(str(co.get("skill_id", "")), {}).get("name", str(co.get("skill_id", ""))))
			var info_l := Label.new()
			info_l.text = "• %s  统%d 武%d 智%d 政%d 魅%d  [%s]" % [str(co["name"]), int(st.get("leadership", 0)), int(st.get("might", 0)), int(st.get("intellect", 0)), int(st.get("politics", 0)), int(st.get("charisma", 0)), sk_n]
			info_l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			info_l.add_theme_color_override("font_color", InkTheme.JADE)
			info_l.add_theme_font_size_override("font_size", 14)
			row.add_child(info_l)
			var del_b := Button.new()
			del_b.text = "删除"
			var rm_idx: int = i
			del_b.pressed.connect(func():
				var cur := SaveManager.load_custom_officers()
				if rm_idx >= 0 and rm_idx < cur.size():
					cur.remove_at(rm_idx)
					SaveManager.save_custom_officers(cur)
					SoundEngine.play("click")
					_build()
			)
			row.add_child(del_b)

func _refresh_preview() -> void:
	var nm := _name_edit.text.strip_edges()
	if nm == "":
		nm = "新武将"
	var st := {
		"leadership": int(_spins["leadership"].value),
		"might": int(_spins["might"].value),
		"intellect": int(_spins["intellect"].value),
		"politics": int(_spins["politics"].value),
		"charisma": int(_spins["charisma"].value),
	}
	var apts := {}
	for pair in BR_LABELS:
		var ob: OptionButton = _apt_opts[pair[0]]
		apts[pair[0]] = APT_LEVELS[ob.selected]
	var sk_id: String = str(_skill_opt.get_item_metadata(_skill_opt.selected))
	var sk_n: String = str(data.get("skills_by_id", {}).get(sk_id, {}).get("name", ""))
	_preview_portrait.set_officer({"name": nm, "portrait_seed": nm, "stats": st, "aptitudes": apts}, InkTheme.JADE, sk_n)
	_preview_radar.set_stats(st, apts)

func _lbl(t: String) -> Label:
	var l := Label.new()
	l.text = t
	return l
