class_name CustomHeroDialog
extends DialogBase

## 自建新武将工坊（保存在便携 saves/custom_officers.json）

var data: Dictionary
var _name_edit: LineEdit
var _skill_opt: OptionButton
var _spins: Dictionary = {}
var _list_box: VBoxContainer

func _init(p_data: Dictionary) -> void:
	data = p_data
	super._init("自 建 新 武 将 工 坊", 760.0, 540.0)
	_build()

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()
	var g := GridContainer.new()
	g.columns = 2
	g.add_theme_constant_override("h_separation", 12)
	g.add_theme_constant_override("v_separation", 8)
	body_vbox.add_child(g)

	g.add_child(_lbl("姓名："))
	_name_edit = LineEdit.new()
	_name_edit.placeholder_text = "例如：林清晏"
	g.add_child(_name_edit)

	for pair in [["leadership","统率"], ["might","武力"], ["intellect","智力"], ["politics","政治"], ["charisma","魅力"]]:
		g.add_child(_lbl(pair[1] + "："))
		var sp := SpinBox.new()
		sp.min_value = 30
		sp.max_value = 100
		sp.value = 88
		g.add_child(sp)
		_spins[pair[0]] = sp

	g.add_child(_lbl("唯一特技："))
	_skill_opt = OptionButton.new()
	var idx := 0
	for sk in data.get("skills", []):
		_skill_opt.add_item("%s — %s" % [sk["name"], sk["summary"]], idx)
		_skill_opt.set_item_metadata(idx, str(sk["id"]))
		idx += 1
	g.add_child(_skill_opt)

	var save_b := Button.new()
	save_b.text = "创建并保存至便携武将库"
	InkTheme.style_primary_button(save_b)
	save_b.pressed.connect(func():
		var nm := _name_edit.text.strip_edges()
		if nm == "":
			return
		var list := SaveManager.load_custom_officers()
		var oid := "custom-%d" % (list.size() + 1)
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
			"aptitudes": {"spear":"A","halberd":"A","bow":"A","cavalry":"A","siege":"B","navy":"B"},
			"skill_id": str(_skill_opt.get_item_metadata(_skill_opt.selected)),
			"personality": "bold", "loyalty_affinity": "high",
			"liked_ids": [], "disliked_ids": [], "sworn_group_id": "", "spouse_id": "",
		})
		SaveManager.save_custom_officers(list)
		SoundEngine.play("seal")
		_build()
	)
	body_vbox.add_child(save_b)

	body_vbox.add_child(HSeparator.new())
	DialogBase.add_info(body_vbox, "已保存的自建武将：", InkTheme.INK_DEEP, 16)
	_list_box = VBoxContainer.new()
	body_vbox.add_child(_list_box)
	for co in SaveManager.load_custom_officers():
		var st: Dictionary = co["stats"]
		DialogBase.add_info(_list_box, "• %s  统%d 武%d 智%d 政%d 魅%d [%s]" % [co["name"], int(st["leadership"]), int(st["might"]), int(st["intellect"]), int(st["politics"]), int(st["charisma"]), str(co["skill_id"])], InkTheme.JADE, 14)

func _lbl(t: String) -> Label:
	var l := Label.new()
	l.text = t
	return l
