class_name DuelDialog
extends DialogBase

## 交互式武将单挑演出弹窗（3格斗志槽、4架势、必杀、副将车轮换人）

signal duel_finished

var state: Dictionary
var _info: Label
var _atk_bar: ProgressBar
var _def_bar: ProgressBar
var _log_box: RichTextLabel
var _btns: Array[Button] = []

func _init(p_state: Dictionary) -> void:
	state = p_state
	super._init("阵 前 单 挑 · 武将对决", 720.0, 500.0)
	_build()

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()
	var d: Dictionary = state.get("active_duel", {})
	if d.is_empty():
		return
	var af: Dictionary = d["atk_team"][int(d["atk_idx"])]
	var df: Dictionary = d["def_team"][int(d["def_idx"])]

	_info = DialogBase.add_info(
		body_vbox,
		"第 %d 回合  |  我方：%s (武%d·斗志%d/3)  VS  敌方：%s (武%d·斗志%d/3)" % [
			int(d["round"]), af["name"], int(af["might"]), int(d["atk_spirit"]),
			df["name"], int(df["might"]), int(d["def_spirit"])
		],
		InkTheme.CINNABAR, 17
	)

	var bars := HBoxContainer.new()
	bars.add_theme_constant_override("separation", 18)
	body_vbox.add_child(bars)

	var lv := VBoxContainer.new()
	lv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bars.add_child(lv)
	DialogBase.add_info(lv, "我方体力 %d/100" % int(d["atk_hp"]), InkTheme.JADE, 14)
	_atk_bar = ProgressBar.new()
	_atk_bar.max_value = 100
	_atk_bar.value = int(d["atk_hp"])
	_atk_bar.custom_minimum_size = Vector2(0, 22)
	lv.add_child(_atk_bar)

	var rv := VBoxContainer.new()
	rv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bars.add_child(rv)
	DialogBase.add_info(rv, "敌方体力 %d/100" % int(d["def_hp"]), InkTheme.CINNABAR, 14)
	_def_bar = ProgressBar.new()
	_def_bar.max_value = 100
	_def_bar.value = int(d["def_hp"])
	_def_bar.custom_minimum_size = Vector2(0, 22)
	rv.add_child(_def_bar)

	_log_box = RichTextLabel.new()
	_log_box.custom_minimum_size = Vector2(0, 210)
	_log_box.scroll_following = true
	var lines: Array = d.get("log", [])
	_log_box.text = "\n".join(PackedStringArray(lines))
	body_vbox.add_child(_log_box)

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	body_vbox.add_child(row)

	var finished := bool(d.get("finished", false))
	if not finished:
		for pair in [["attack", "重视攻击"], ["defense", "重视防御"], ["spirit", "积蓄斗志"], ["special", "必杀一击(1斗志)"]]:
			var b := Button.new()
			b.text = pair[1]
			b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			b.custom_minimum_size = Vector2(0, 42)
			if pair[0] == "special":
				InkTheme.style_primary_button(b)
				b.disabled = int(d["atk_spirit"]) < 1
			var st_id: String = pair[0]
			b.pressed.connect(func():
				SoundEngine.play("crit" if st_id == "special" else "hit")
				DuelEngine.play_round(st_id, state)
				_build()
			)
			row.add_child(b)
		if int(d["atk_idx"]) + 1 < d["atk_team"].size():
			var sw := Button.new()
			sw.text = "换副将"
			sw.pressed.connect(func():
				DuelEngine.switch_fighter(state)
				_build()
			)
			row.add_child(sw)
	else:
		var done := Button.new()
		done.text = "战果已定 · 返回大地图"
		InkTheme.style_primary_button(done)
		done.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		done.pressed.connect(func():
			state["active_duel"] = {}
			duel_finished.emit()
			closed.emit()
			queue_free()
		)
		row.add_child(done)
