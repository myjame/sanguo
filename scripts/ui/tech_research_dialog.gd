class_name TechResearchDialog
extends DialogBase

## 8系32级技巧研究 & PK 4系60节点锁链能力研究（含前置连线图与授印面板）

signal state_changed

const ABILITY_BRANCHES: Array = [
	{"id": "attack",   "name": "攻击研究"},
	{"id": "defense",  "name": "防御研究"},
	{"id": "strategy", "name": "计略研究"},
	{"id": "domestic", "name": "内政研究"},
]

const STAT_CN: Dictionary = {
	"leadership": "统率",
	"might": "武力",
	"intellect": "智力",
	"politics": "政治",
	"charisma": "魅力",
}

const BRANCH_CN: Dictionary = {
	"spear": "枪",
	"halberd": "戟",
	"bow": "弓",
	"cavalry": "骑",
	"siege": "攻城",
	"navy": "水军",
}

var state: Dictionary
var data: Dictionary
var _status: Label
var _status_msg: String = ""
var _status_col: Color = InkTheme.CINNABAR
var _tabs: TabContainer
var _main_tab: int = 0
var _ability_branch: String = "attack"
var _selected_officer_id: String = ""

## 自定义锁链能力研究画布（绘制阶次标尺与前置锁链箭头连线）
class AbilityChainCanvas extends Control:
	var edges: Array = [] # Array of {"from": Vector2, "to": Vector2, "status": String}
	var col_headers: Array = [] # Array of {"x": float, "w": float, "text": String}

	func _draw() -> void:
		var font: Font = InkTheme.get_font()
		var rect := Rect2(Vector2.ZERO, size)
		draw_rect(rect, Color("#f4ecda"), true)
		draw_rect(rect, InkTheme.INK_BORDER, false, 1.0)

		# Subtle parchment column bands and tier headers
		for i in range(col_headers.size()):
			var ch: Dictionary = col_headers[i]
			var cx: float = float(ch["x"])
			var cw: float = float(ch["w"])
			if i % 2 == 1:
				draw_rect(Rect2(cx - 8.0, 4.0, cw + 16.0, size.y - 8.0), Color(0.18, 0.14, 0.10, 0.035), true)
			draw_line(Vector2(cx + cw * 0.5, 26.0), Vector2(cx + cw * 0.5, size.y - 10.0), Color(0.45, 0.38, 0.28, 0.12), 1.0)
			draw_string(font, Vector2(cx, 20.0), str(ch["text"]), HORIZONTAL_ALIGNMENT_CENTER, cw, 13, InkTheme.INK_MUTED)

		# Chain connector lines from parent requires -> child
		for e_var in edges:
			var e: Dictionary = e_var
			var p0: Vector2 = e["from"]
			var p3: Vector2 = e["to"]
			var st: String = str(e["status"])
			var col: Color = Color(0.55, 0.49, 0.40, 0.45)
			var lw: float = 2.0
			if st == "unlocked":
				col = InkTheme.JADE
				lw = 3.0
			elif st == "available":
				col = InkTheme.CINNABAR
				lw = 2.5
			elif st == "active":
				col = InkTheme.GOLD
				lw = 3.0

			var mid_x: float = (p0.x + p3.x) * 0.5
			var pts := PackedVector2Array()
			var steps: int = 12
			var c1 := Vector2(mid_x, p0.y)
			var c2 := Vector2(mid_x, p3.y)
			for s_i in range(steps + 1):
				var t: float = float(s_i) / float(steps)
				var mt: float = 1.0 - t
				var pt: Vector2 = mt * mt * mt * p0 + 3.0 * mt * mt * t * c1 + 3.0 * mt * t * t * c2 + t * t * t * p3
				pts.append(pt)
			draw_polyline(pts, col, lw, true)

			# Small origin seal dot & destination arrowhead
			draw_circle(p0, 3.2, col)
			var tip: Vector2 = p3
			var back_dir: Vector2 = (p3 - pts[maxi(0, pts.size() - 2)]).normalized()
			if back_dir.length() < 0.01:
				back_dir = Vector2.RIGHT
			var perp := Vector2(-back_dir.y, back_dir.x)
			var arrow := PackedVector2Array([
				tip,
				tip - back_dir * 8.0 + perp * 4.5,
				tip - back_dir * 8.0 - perp * 4.5,
			])
			draw_colored_polygon(arrow, col)

func _init(p_state: Dictionary, p_data: Dictionary) -> void:
	state = p_state
	data = p_data
	var fac: Dictionary = state["factions"][state["player_faction"]]
	super._init("技巧研究与 PK 能力研究（当前技巧P：%d）" % int(fac["tp"]), 1040.0, 680.0)
	_build()

func _set_status(msg: String, ok: bool = true) -> void:
	_status_msg = msg
	_status_col = InkTheme.JADE if ok else InkTheme.CINNABAR

func _build() -> void:
	if _tabs != null and is_instance_valid(_tabs):
		_main_tab = _tabs.current_tab
	for c in body_vbox.get_children():
		c.queue_free()

	var fid: String = str(state["player_faction"])
	var fac: Dictionary = state["factions"][fid]
	title_label.text = "技巧研究与 PK 能力研究（当前技巧P：%d）" % int(fac["tp"])

	var active_tech_name: String = str(data.get("techs_by_id", {}).get(str(fac.get("active_tech", {}).get("id", "")), {}).get("name", "无"))
	var active_ab_name: String = str(data.get("ability_by_id", {}).get(str(fac.get("active_ability", {}).get("id", "")), {}).get("name", "无"))
	var header_txt: String = "当前技巧P：%d  |  正在研究技巧：%s  |  正在研究能力：%s" % [int(fac["tp"]), active_tech_name, active_ab_name]
	if _status_msg != "":
		header_txt += "\n" + _status_msg
	_status = DialogBase.add_info(body_vbox, header_txt, _status_col, 14)
	_status.add_theme_font_override("font", InkTheme.get_font())

	_tabs = TabContainer.new()
	_tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_tabs.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_tabs.custom_minimum_size = Vector2(0, 510)
	body_vbox.add_child(_tabs)

	_build_tech_tab(_tabs, fid, fac)
	_build_ability_tab(_tabs, fid, fac)

	if _main_tab >= 0 and _main_tab < _tabs.get_tab_count():
		_tabs.current_tab = _main_tab
	_tabs.tab_changed.connect(func(idx: int): _main_tab = idx)

func _build_tech_tab(tabs: TabContainer, fid: String, fac: Dictionary) -> void:
	var tech_scroll := ScrollContainer.new()
	tech_scroll.name = "8系技巧树 (32项)"
	tabs.add_child(tech_scroll)
	var tv := VBoxContainer.new()
	tv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tv.add_theme_constant_override("separation", 8)
	tech_scroll.add_child(tv)

	var active_tid: String = str(fac.get("active_tech", {}).get("id", ""))
	var active_xuns: int = int(fac.get("active_tech", {}).get("xuns_left", 0))

	for br in ["spear", "halberd", "bow", "cavalry", "drill", "invent", "defense", "fire"]:
		var items: Array = data.get("techs_by_branch", {}).get(br, [])
		if items.is_empty():
			continue
		DialogBase.add_info(tv, "【%s】" % str(items[0]["branch_name"]), InkTheme.INK_DEEP, 16)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		tv.add_child(row)
		for t in items:
			var tid: String = str(t["id"])
			var unlocked: bool = fac.get("unlocked_techs", []).has(tid)
			var is_active: bool = (tid == active_tid)
			var prereq: String = str(t.get("prerequisite_id", ""))
			var can_start: bool = (not unlocked) and (prereq == "" or fac.get("unlocked_techs", []).has(prereq)) and active_tid == ""
			var b := Button.new()
			b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			b.custom_minimum_size = Vector2(0, 68)
			var state_txt: String = "已解锁" if unlocked else ("研究中(余%d旬)" % active_xuns if is_active else ("%d金 / %dP" % [int(t["gold_cost"]), int(t["tp_cost"])]))
			b.text = "%s Lv.%d\n%s\n%s" % [str(t["name"]), int(t["level"]), state_txt, str(t["summary"])]
			b.disabled = not can_start
			if unlocked:
				InkTheme.style_jade_button(b)
			elif is_active:
				InkTheme.style_gold_button(b)
			b.pressed.connect(func():
				var r: Dictionary = GrowthEngine.start_tech(fid, tid, state, data)
				SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
				_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
				state_changed.emit()
				_build()
			)
			row.add_child(b)

func _build_ability_tab(tabs: TabContainer, fid: String, fac: Dictionary) -> void:
	var ab_wrap := VBoxContainer.new()
	ab_wrap.name = "PK能力研究与授印 (60项)"
	ab_wrap.add_theme_constant_override("separation", 8)
	tabs.add_child(ab_wrap)

	# Grant target officer selector
	var grant_bar := HBoxContainer.new()
	grant_bar.add_theme_constant_override("separation", 10)
	ab_wrap.add_child(grant_bar)
	grant_bar.add_child(_mk_lbl("授印目标武将："))

	var officer_opt := OptionButton.new()
	officer_opt.custom_minimum_size = Vector2(210, 32)
	var my_offs: Array = []
	for oid in state["officers"].keys():
		var o: Dictionary = state["officers"][oid]
		if str(o.get("faction", "")) == fid and bool(o.get("alive", true)):
			my_offs.append(o)
	var sel_off_idx: int = 0
	for i in range(my_offs.size()):
		var o: Dictionary = my_offs[i]
		officer_opt.add_item(str(o["name"]), i)
		officer_opt.set_item_metadata(i, str(o["id"]))
		if str(o["id"]) == _selected_officer_id:
			sel_off_idx = i
	if my_offs.size() > 0:
		officer_opt.selected = sel_off_idx
		_selected_officer_id = str(my_offs[sel_off_idx]["id"])
	officer_opt.item_selected.connect(func(idx: int):
		_selected_officer_id = str(officer_opt.get_item_metadata(idx))
	)
	grant_bar.add_child(officer_opt)

	var legend := _mk_lbl("图例：绿=已解锁可授印  |  金=研究中  |  红线=当前可研究  |  灰线=待前置")
	legend.add_theme_color_override("font_color", InkTheme.INK_MUTED)
	legend.add_theme_font_size_override("font_size", 13)
	grant_bar.add_child(legend)

	# 4-Branch Switcher
	var br_row := HBoxContainer.new()
	br_row.add_theme_constant_override("separation", 8)
	ab_wrap.add_child(br_row)
	for br in ABILITY_BRANCHES:
		var bid: String = str(br["id"])
		var bname: String = str(br["name"])
		var cnt_unlocked: int = 0
		for a in data.get("ability_research", []):
			if str(a.get("branch", "")) == bid and fac.get("unlocked_abilities", {}).has(str(a["id"])):
				cnt_unlocked += 1
		var bb := Button.new()
		bb.text = "%s (%d/15)" % [bname, cnt_unlocked]
		bb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		bb.custom_minimum_size = Vector2(0, 36)
		if bid == _ability_branch:
			InkTheme.style_primary_button(bb)
		elif cnt_unlocked > 0:
			InkTheme.style_jade_button(bb)
		bb.pressed.connect(func():
			_ability_branch = bid
			_build()
		)
		br_row.add_child(bb)

	# Collect nodes for the selected branch
	var nodes: Array = []
	var nodes_by_id: Dictionary = {}
	for a in data.get("ability_research", []):
		if str(a.get("branch", "")) == _ability_branch:
			nodes.append(a)
			nodes_by_id[str(a["id"])] = a

	# Compute depth (column) for every node along requires chain
	var depths: Dictionary = {}
	var compute_depth := func(self_fn: Callable, aid: String) -> int:
		if depths.has(aid):
			return int(depths[aid])
		var ad: Dictionary = nodes_by_id.get(aid, {})
		var req: String = str(ad.get("requires", ""))
		var d: int = 0
		if req != "" and nodes_by_id.has(req):
			d = int(self_fn.call(self_fn, req)) + 1
		depths[aid] = d
		return d

	var max_depth: int = 0
	var cols: Dictionary = {}
	for a in nodes:
		var aid: String = str(a["id"])
		var d: int = int(compute_depth.call(compute_depth, aid))
		if d > max_depth:
			max_depth = d
		if not cols.has(d):
			cols[d] = []
		cols[d].append(a)

	# Order rows inside each column roughly by their parent's order for minimal crossings
	var row_index: Dictionary = {}
	var max_rows: int = 1
	for d in range(max_depth + 1):
		var col_list: Array = cols.get(d, [])
		if d > 0:
			col_list.sort_custom(func(a_item: Dictionary, b_item: Dictionary) -> bool:
				var ra: int = int(row_index.get(str(a_item.get("requires", "")), 99))
				var rb: int = int(row_index.get(str(b_item.get("requires", "")), 99))
				if ra != rb:
					return ra < rb
				return str(a_item["id"]) < str(b_item["id"])
			)
		cols[d] = col_list
		for r_i in range(col_list.size()):
			row_index[str(col_list[r_i]["id"])] = r_i
		if col_list.size() > max_rows:
			max_rows = col_list.size()

	var node_w: float = 152.0
	var node_h: float = 72.0
	var col_gap: float = 34.0
	var row_gap: float = 12.0
	var pad_x: float = 16.0
	var top_pad: float = 36.0
	var canvas_w: float = pad_x * 2.0 + float(max_depth + 1) * node_w + float(max_depth) * col_gap
	var canvas_h: float = top_pad + 18.0 + float(max_rows) * node_h + float(maxi(0, max_rows - 1)) * row_gap

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.custom_minimum_size = Vector2(0, 390)
	ab_wrap.add_child(scroll)

	var canvas := AbilityChainCanvas.new()
	canvas.custom_minimum_size = Vector2(canvas_w, maxf(canvas_h, 390.0))
	scroll.add_child(canvas)

	var active_aid: String = str(fac.get("active_ability", {}).get("id", ""))
	var active_axuns: int = int(fac.get("active_ability", {}).get("xuns_left", 0))
	var unlocked_map: Dictionary = fac.get("unlocked_abilities", {})
	var pos_map: Dictionary = {}

	var col_headers: Array = []
	for d in range(max_depth + 1):
		var col_list: Array = cols.get(d, [])
		var cx: float = pad_x + float(d) * (node_w + col_gap)
		col_headers.append({"x": cx, "w": node_w, "text": "第 %d 阶" % (d + 1)})
		var col_total_h: float = float(col_list.size()) * node_h + float(maxi(0, col_list.size() - 1)) * row_gap
		var avail_h: float = maxf(canvas_h, 390.0) - top_pad - 14.0
		var start_y: float = top_pad + maxf(0.0, (avail_h - col_total_h) * 0.5)

		for r_i in range(col_list.size()):
			var a: Dictionary = col_list[r_i]
			var aid: String = str(a["id"])
			var cy: float = start_y + float(r_i) * (node_h + row_gap)
			pos_map[aid] = Rect2(cx, cy, node_w, node_h)

			var has_un: bool = unlocked_map.has(aid)
			var grants_left: int = int(unlocked_map.get(aid, 0))
			var is_active: bool = (aid == active_aid)
			var req: String = str(a.get("requires", ""))
			var can_res: bool = (not has_un) and (req == "" or unlocked_map.has(req)) and active_aid == ""
			var reward_txt: String = _format_reward(a.get("reward", {}))

			var b := Button.new()
			b.position = Vector2(cx, cy)
			b.size = Vector2(node_w, node_h)
			b.add_theme_font_override("font", InkTheme.get_font())
			b.add_theme_font_size_override("font_size", 12)
			b.alignment = HORIZONTAL_ALIGNMENT_CENTER

			if has_un:
				var g_txt: String = "余%d名额" % grants_left if grants_left > 0 else "授印已满"
				b.text = "L%d·%s\n%s\n[%s]" % [d + 1, str(a["name"]), reward_txt, g_txt]
				b.disabled = (grants_left <= 0 or officer_opt.item_count == 0)
				if grants_left > 0:
					InkTheme.style_jade_button(b)
				b.pressed.connect(func():
					var target_oid: String = str(officer_opt.get_item_metadata(officer_opt.selected))
					var r: Dictionary = GrowthEngine.grant_ability_to_officer(fid, aid, target_oid, state, data)
					SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
					_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
					state_changed.emit()
					_build()
				)
			elif is_active:
				b.text = "L%d·%s\n%s\n[研究中·%d旬]" % [d + 1, str(a["name"]), reward_txt, active_axuns]
				b.disabled = true
				InkTheme.style_gold_button(b)
			else:
				b.text = "L%d·%s\n%s\n%d金/%dP" % [d + 1, str(a["name"]), reward_txt, int(a["gold_cost"]), int(a["tp_cost"])]
				b.disabled = not can_res
				if can_res:
					InkTheme.style_bonus_plot_button(b)
				b.pressed.connect(func():
					var r: Dictionary = GrowthEngine.start_ability(fid, aid, state, data)
					SoundEngine.play("seal" if bool(r.get("ok", false)) else "click")
					_set_status(str(r.get("msg", "")), bool(r.get("ok", false)))
					state_changed.emit()
					_build()
				)
			canvas.add_child(b)

	var edges: Array = []
	for a in nodes:
		var aid: String = str(a["id"])
		var req: String = str(a.get("requires", ""))
		if req != "" and pos_map.has(req) and pos_map.has(aid):
			var pr: Rect2 = pos_map[req]
			var cr: Rect2 = pos_map[aid]
			var e_status: String = "locked"
			if unlocked_map.has(req) and unlocked_map.has(aid):
				e_status = "unlocked"
			elif aid == active_aid:
				e_status = "active"
			elif unlocked_map.has(req):
				e_status = "available"
			edges.append({
				"from": Vector2(pr.position.x + pr.size.x, pr.position.y + pr.size.y * 0.5),
				"to": Vector2(cr.position.x, cr.position.y + cr.size.y * 0.5),
				"status": e_status,
			})

	canvas.col_headers = col_headers
	canvas.edges = edges
	canvas.queue_redraw()

func _format_reward(rw: Dictionary) -> String:
	var kind: String = str(rw.get("kind", ""))
	if kind == "stat":
		var st_key: String = str(rw.get("stat", ""))
		return "%s+%d" % [str(STAT_CN.get(st_key, st_key)), int(rw.get("amount", 0))]
	elif kind == "aptitude":
		var br_key: String = str(rw.get("branch", ""))
		return "%s适性升阶" % str(BRANCH_CN.get(br_key, br_key))
	elif kind == "skill":
		var sk_id: String = str(rw.get("skill_id", ""))
		var sk_name: String = str(data.get("skills_by_id", {}).get(sk_id, {}).get("name", sk_id))
		return "特技:%s" % sk_name
	return "能力加成"

func _mk_lbl(txt: String) -> Label:
	var l := Label.new()
	l.text = txt
	l.add_theme_font_override("font", InkTheme.get_font())
	return l
