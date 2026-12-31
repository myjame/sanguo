class_name MarchSetupDialog
extends DialogBase

## 1主将 + 最多2副将 RTK11 PK 出征编成台（三将肖像、五维合成雷达、兵种直选与智能配副将）

signal unit_launched(unit_id: String)

const BRANCH_DEFS: Array = [
	{"id": "spear",   "name": "枪兵", "eq_key": "spear",   "eq_lbl": "枪"},
	{"id": "halberd", "name": "戟兵", "eq_key": "halberd", "eq_lbl": "戟"},
	{"id": "bow",     "name": "弩兵", "eq_key": "bow",     "eq_lbl": "弩"},
	{"id": "cavalry", "name": "骑兵", "eq_key": "horse",   "eq_lbl": "马"},
	{"id": "siege",   "name": "兵器", "eq_key": "ram",     "eq_lbl": "械"},
	{"id": "navy",    "name": "水军", "eq_key": "ships",   "eq_lbl": "船"},
]

var sid: String
var state: Dictionary
var data: Dictionary

var _idle_officers: Array = []
var _selected_branch: String = "spear"
var _branch_btns: Dictionary = {}
var _main_opt: OptionButton
var _sub1_opt: OptionButton
var _sub2_opt: OptionButton
var _troops_spin: SpinBox
var _food_spin: SpinBox
var _gold_spin: SpinBox
var _preview_lbl: RichTextLabel
var _main_portrait: OfficerPortrait
var _sub1_portrait: OfficerPortrait
var _sub2_portrait: OfficerPortrait
var _radar: StatRadarView

func _init(p_sid: String, p_state: Dictionary, p_data: Dictionary) -> void:
	sid = p_sid
	state = p_state
	data = p_data
	var s: Dictionary = state["settlements"][sid]
	super._init("%s · 出征编成（1主将 + 2副将 · 三特技叠加）" % str(s["name"]), 880.0, 620.0)
	_build()

func _build() -> void:
	var s: Dictionary = state["settlements"][sid]
	var owner: String = str(s["owner"])
	var cap: int = GameStateBuilder.get_max_troops(owner, state)
	_idle_officers.clear()
	for oid in state["officers"].keys():
		var off: Dictionary = state["officers"][oid]
		if str(off["location_id"]) == sid and str(off["faction"]) == owner and str(off["in_unit_id"]) == "" and str(off["captured_by"]) == "" and bool(off["alive"]):
			_idle_officers.append(off)
	_idle_officers.sort_custom(func(a, b): return int(a["stats"]["leadership"]) > int(b["stats"]["leadership"]))

	if _idle_officers.is_empty():
		DialogBase.add_info(body_vbox, "当前城池无空闲可出征武将。", InkTheme.CINNABAR, 16)
		return

	# 1. 顶部暗漆鎏金：三将肖像 + 合成五维雷达预览带
	var strip := PanelContainer.new()
	strip.add_theme_stylebox_override("panel", InkTheme.make_lacquer_panel(8, 2, Color(0.11, 0.10, 0.09, 0.96)))
	body_vbox.add_child(strip)

	var sh := HBoxContainer.new()
	sh.add_theme_constant_override("separation", 14)
	strip.add_child(sh)

	var make_slot := func(role_lbl: String, psz: Vector2) -> OfficerPortrait:
		var v := VBoxContainer.new()
		v.add_theme_constant_override("separation", 3)
		v.alignment = BoxContainer.ALIGNMENT_CENTER
		var rl := Label.new()
		rl.text = role_lbl
		rl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		rl.add_theme_font_size_override("font_size", 12)
		rl.add_theme_color_override("font_color", InkTheme.BRASS_LIGHT)
		v.add_child(rl)
		var p := OfficerPortrait.new(psz)
		v.add_child(p)
		sh.add_child(v)
		return p

	_main_portrait = make_slot.call("★ 主 将", Vector2(106, 132))
	_sub1_portrait = make_slot.call("副将一", Vector2(88, 110))
	_sub2_portrait = make_slot.call("副将二", Vector2(88, 110))

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sh.add_child(spacer)

	var rv := VBoxContainer.new()
	rv.alignment = BoxContainer.ALIGNMENT_CENTER
	var rl_r := Label.new()
	rl_r.text = "合成部队五维 / 最高适性"
	rl_r.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	rl_r.add_theme_font_size_override("font_size", 12)
	rl_r.add_theme_color_override("font_color", InkTheme.MUTED_GOLD)
	rv.add_child(rl_r)
	_radar = StatRadarView.new(Vector2(174, 134))
	rv.add_child(_radar)
	sh.add_child(rv)

	# 2. 六系兵种直选卡片行
	var br_row := HBoxContainer.new()
	br_row.add_theme_constant_override("separation", 6)
	body_vbox.add_child(br_row)
	_branch_btns.clear()
	for bd in BRANCH_DEFS:
		var bid: String = str(bd["id"])
		var b := Button.new()
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.custom_minimum_size = Vector2(0, 48)
		b.add_theme_font_size_override("font_size", 12)
		b.pressed.connect(func():
			_selected_branch = bid
			SoundEngine.play("click")
			_refresh_preview()
		)
		br_row.add_child(b)
		_branch_btns[bid] = b

	# 3. 武将选择与智能配副将
	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 8)
	body_vbox.add_child(grid)

	_main_opt = OptionButton.new()
	_main_opt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sub1_opt = OptionButton.new()
	_sub1_opt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sub2_opt = OptionButton.new()
	_sub2_opt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sub1_opt.add_item("（无副将）", 0)
	_sub1_opt.set_item_metadata(0, "")
	_sub2_opt.add_item("（无副将）", 0)
	_sub2_opt.set_item_metadata(0, "")
	for i in range(_idle_officers.size()):
		var o: Dictionary = _idle_officers[i]
		var sk_name := str(data["skills_by_id"].get(str(o["skill_id"]), {}).get("name", "无"))
		var text := "%s  统%d 武%d 智%d [%s]" % [str(o["name"]), int(o["stats"]["leadership"]), int(o["stats"]["might"]), int(o["stats"]["intellect"]), sk_name]
		_main_opt.add_item(text, i)
		_main_opt.set_item_metadata(i, str(o["id"]))
		_sub1_opt.add_item(text, i + 1)
		_sub1_opt.set_item_metadata(i + 1, str(o["id"]))
		_sub2_opt.add_item(text, i + 1)
		_sub2_opt.set_item_metadata(i + 1, str(o["id"]))

	var smart_btn := Button.new()
	smart_btn.text = "智能配副将"
	InkTheme.style_jade_button(smart_btn)
	smart_btn.pressed.connect(_auto_pick_subs)

	var l_m := Label.new(); l_m.text = "主将："
	var l_s1 := Label.new(); l_s1.text = "副将一："
	var l_s2 := Label.new(); l_s2.text = "副将二："
	grid.add_child(l_m); grid.add_child(_main_opt); grid.add_child(smart_btn)
	grid.add_child(l_s1); grid.add_child(_sub1_opt); grid.add_child(Control.new())
	grid.add_child(l_s2); grid.add_child(_sub2_opt); grid.add_child(Control.new())

	# 4. 兵力/兵粮/工程金 + 快捷预设
	var res_grid := GridContainer.new()
	res_grid.columns = 3
	res_grid.add_theme_constant_override("h_separation", 10)
	res_grid.add_theme_constant_override("v_separation", 8)
	body_vbox.add_child(res_grid)

	_troops_spin = SpinBox.new()
	_troops_spin.min_value = 500
	_troops_spin.max_value = maxi(500, mini(int(s["troops"]), cap))
	_troops_spin.step = 500
	_troops_spin.value = mini(5000, int(_troops_spin.max_value))
	_troops_spin.size_flags_horizontal = Control.SIZE_EXPAND_FILL

	var tr_btns := HBoxContainer.new()
	tr_btns.add_theme_constant_override("separation", 6)
	var b_half := Button.new(); b_half.text = "半兵"
	b_half.pressed.connect(func(): _troops_spin.value = maxi(500, int(round(_troops_spin.max_value * 0.5 / 500.0)) * 500))
	var b_full := Button.new(); b_full.text = "满兵"
	b_full.pressed.connect(func(): _troops_spin.value = _troops_spin.max_value)
	tr_btns.add_child(b_half); tr_btns.add_child(b_full)

	_food_spin = SpinBox.new()
	_food_spin.min_value = 1000
	_food_spin.max_value = maxi(1000, int(s["food"]))
	_food_spin.step = 1000
	_food_spin.value = mini(int(s["food"]), int(_troops_spin.value) * 2)
	_food_spin.size_flags_horizontal = Control.SIZE_EXPAND_FILL

	var fd_btns := HBoxContainer.new()
	fd_btns.add_theme_constant_override("separation", 6)
	var b_15 := Button.new(); b_15.text = "15旬粮"
	b_15.pressed.connect(func(): _food_spin.value = clampf(ceilf(_troops_spin.value * 0.08 * 15.0 / 1000.0) * 1000.0, 1000.0, _food_spin.max_value))
	var b_30 := Button.new(); b_30.text = "30旬粮"
	b_30.pressed.connect(func(): _food_spin.value = clampf(ceilf(_troops_spin.value * 0.08 * 30.0 / 1000.0) * 1000.0, 1000.0, _food_spin.max_value))
	fd_btns.add_child(b_15); fd_btns.add_child(b_30)

	_gold_spin = SpinBox.new()
	_gold_spin.min_value = 0
	_gold_spin.max_value = maxi(0, int(s["gold"]))
	_gold_spin.step = 100
	_gold_spin.value = mini(int(s["gold"]), 400)
	_gold_spin.size_flags_horizontal = Control.SIZE_EXPAND_FILL

	var lt := Label.new(); lt.text = "兵力（上限%d）：" % cap
	var lf := Label.new(); lf.text = "随军兵粮："
	var lg := Label.new(); lg.text = "工程资金："
	var g_hint := Label.new(); g_hint.text = "可用于修筑火种/箭楼"
	g_hint.add_theme_color_override("font_color", InkTheme.INK_MUTED)
	g_hint.add_theme_font_size_override("font_size", 12)
	res_grid.add_child(lt); res_grid.add_child(_troops_spin); res_grid.add_child(tr_btns)
	res_grid.add_child(lf); res_grid.add_child(_food_spin); res_grid.add_child(fd_btns)
	res_grid.add_child(lg); res_grid.add_child(_gold_spin); res_grid.add_child(g_hint)

	# 5. 协同特技与补给摘要
	var p_bar := PanelContainer.new()
	p_bar.add_theme_stylebox_override("panel", InkTheme.make_panel_style(InkTheme.AMBER_BG, InkTheme.GOLD, 1, 5))
	body_vbox.add_child(p_bar)
	_preview_lbl = RichTextLabel.new()
	_preview_lbl.bbcode_enabled = true
	_preview_lbl.fit_content = true
	_preview_lbl.scroll_active = false
	_preview_lbl.add_theme_font_size_override("normal_font_size", 14)
	_preview_lbl.add_theme_color_override("default_color", InkTheme.INK_DEEP)
	p_bar.add_child(_preview_lbl)

	_main_opt.item_selected.connect(func(_i): _refresh_preview())
	_sub1_opt.item_selected.connect(func(_i): _refresh_preview())
	_sub2_opt.item_selected.connect(func(_i): _refresh_preview())
	_troops_spin.value_changed.connect(func(_v): _refresh_preview())
	_food_spin.value_changed.connect(func(_v): _refresh_preview())
	_refresh_preview()

	var go_btn := Button.new()
	go_btn.text = "击 鼓 出 征！"
	go_btn.custom_minimum_size = Vector2(0, 48)
	go_btn.add_theme_font_size_override("font_size", 18)
	InkTheme.style_primary_button(go_btn)
	go_btn.pressed.connect(func():
		var m := str(_main_opt.get_item_metadata(_main_opt.selected))
		var subs := [str(_sub1_opt.get_item_metadata(_sub1_opt.selected)), str(_sub2_opt.get_item_metadata(_sub2_opt.selected))]
		GameStateBuilder.push_undo(state)
		var res := CombatEngine.launch_unit(sid, m, subs, _selected_branch, int(_troops_spin.value), int(_food_spin.value), int(_gold_spin.value), state, data)
		if bool(res["ok"]):
			SoundEngine.play("march")
			unit_launched.emit(str(res["unit_id"]))
			closed.emit()
			queue_free()
		else:
			_preview_lbl.text = "[color=#9e3328]%s[/color]" % str(res["msg"])
	)
	body_vbox.add_child(go_btn)

func _auto_pick_subs() -> void:
	if _idle_officers.size() <= 1:
		return
	var m_oid: String = str(_main_opt.get_item_metadata(_main_opt.selected))
	var main_off: Dictionary = state["officers"].get(m_oid, {})
	var main_sk: String = str(main_off.get("skill_id", ""))
	var apt_score: Dictionary = {"S": 40, "A": 25, "B": 12, "C": 0}
	var cands: Array = []
	for i in range(_idle_officers.size()):
		var o: Dictionary = _idle_officers[i]
		var oid: String = str(o["id"])
		if oid == m_oid:
			continue
		var score: int = int(apt_score.get(str(o.get("aptitudes", {}).get(_selected_branch, "C")), 0))
		score += int(o["stats"].get("leadership", 50)) * 0.4 + int(o["stats"].get("might", 50)) * 0.3 + int(o["stats"].get("intellect", 50)) * 0.4
		var sk: String = str(o.get("skill_id", ""))
		if sk != "" and sk != main_sk:
			score += 22
		if main_off.get("liked_ids", []).has(oid) or str(main_off.get("spouse_id", "")) == oid:
			score += 35
		elif str(main_off.get("sworn_group_id", "")) != "" and str(o.get("sworn_group_id", "")) == str(main_off.get("sworn_group_id", "")):
			score += 40
		cands.append({"idx": i + 1, "score": score})
	cands.sort_custom(func(a, b): return int(a["score"]) > int(b["score"]))
	_sub1_opt.select(int(cands[0]["idx"]) if cands.size() >= 1 else 0)
	_sub2_opt.select(int(cands[1]["idx"]) if cands.size() >= 2 else 0)
	SoundEngine.play("seal")
	_refresh_preview()

func _refresh_preview() -> void:
	var s: Dictionary = state["settlements"][sid]
	var owner: String = str(s["owner"])
	var fcol := Color(str(state["factions"].get(owner, {}).get("color", "#5a8da8")))
	var m_oid: String = str(_main_opt.get_item_metadata(_main_opt.selected))
	var s1_oid: String = str(_sub1_opt.get_item_metadata(_sub1_opt.selected))
	var s2_oid: String = str(_sub2_opt.get_item_metadata(_sub2_opt.selected))
	var eq: Dictionary = s.get("equipment", {})

	var fake_u := {
		"officer_id": m_oid,
		"sub_officer_ids": [s1_oid, s2_oid],
		"branch": _selected_branch,
	}

	# 刷新三将肖像
	var sync_p := func(p: OfficerPortrait, oid: String):
		if oid != "" and state["officers"].has(oid):
			var off: Dictionary = state["officers"][oid]
			var sk_n := str(data["skills_by_id"].get(str(off.get("skill_id", "")), {}).get("name", ""))
			p.set_officer(off, fcol, sk_n)
		else:
			p.clear_officer()
	sync_p.call(_main_portrait, m_oid)
	sync_p.call(_sub1_portrait, s1_oid if s1_oid != m_oid else "")
	sync_p.call(_sub2_portrait, s2_oid if (s2_oid != m_oid and s2_oid != s1_oid) else "")

	# 合成五维与六系最高适性
	var combo_stats := {}
	for sk in ["leadership", "might", "intellect", "politics", "charisma"]:
		combo_stats[sk] = SkillHooks.get_unit_stat(fake_u, sk, state, data)
	var apt_rank := {"C": 0, "B": 1, "A": 2, "S": 3}
	var combo_apt := {}
	for br in ["spear", "halberd", "bow", "cavalry", "siege", "navy"]:
		var best := "C"
		for off in SkillHooks.get_unit_officers(fake_u, state):
			var a := str(off.get("aptitudes", {}).get(br, "C"))
			if int(apt_rank.get(a, 0)) > int(apt_rank.get(best, 0)):
				best = a
		combo_apt[br] = best
	_radar.set_stats(combo_stats, combo_apt)

	# 更新 6 系兵种按钮
	for bd in BRANCH_DEFS:
		var bid: String = str(bd["id"])
		var btn: Button = _branch_btns[bid]
		var stock: int = int(eq.get(str(bd["eq_key"]), 0))
		if bid == "siege":
			stock = int(eq.get("ram", 0)) + int(eq.get("tower", 0)) + int(eq.get("catapult", 0)) + int(eq.get("juggernaut", 0))
		var b_apt: String = str(combo_apt.get(bid, "C"))
		btn.text = "%s [%s]\n%s:%d" % [str(bd["name"]), b_apt, str(bd["eq_lbl"]), stock]
		if bid == _selected_branch:
			InkTheme.style_lacquer_accent_button(btn)
		else:
			InkTheme.style_lacquer_button(btn)

	# 协同摘要
	var apt: String = CombatEngine.get_branch_aptitude(fake_u, state)
	var skills: Array[String] = SkillHooks.get_unit_skill_ids(fake_u, state)
	var sk_names: Array[String] = []
	for sk in skills:
		sk_names.append(str(data["skills_by_id"].get(sk, {}).get("name", sk)))
	var food_xuns: int = int(floor(_food_spin.value / maxf(50.0, _troops_spin.value * 0.08)))
	_preview_lbl.text = "协同兵种：[b]%s[/b]（适性 [color=#9e3328]%s[/color]）  |  叠加特技：%s  |  预估支撑 [b]%d[/b] 旬粮草" % [
		str(CombatEngine.BRANCH_NAMES.get(_selected_branch, _selected_branch)), apt,
		"、".join(sk_names) if sk_names.size() > 0 else "无", food_xuns
	]
