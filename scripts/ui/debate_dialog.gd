class_name DebateDialog
extends DialogBase

## 交互式文臣舌战弹窗（3话题×大中小牌、大喝/诡辩/无视/镇静、狂怒机制）

signal debate_finished

var state: Dictionary

func _init(p_state: Dictionary) -> void:
	state = p_state
	super._init("文 臣 舌 战 · 纵横交锋", 740.0, 500.0)
	_build()

func _build() -> void:
	for c in body_vbox.get_children():
		c.queue_free()
	var d: Dictionary = state.get("active_debate", {})
	if d.is_empty():
		return
	DialogBase.add_info(
		body_vbox,
		"当前话题：【%s】  |  第 %d 合  |  %s(智%d·怒%d/3) VS %s(智%d·怒%d/3)" % [
			d["topic"], int(d["round"]), d["player_name"], int(d["player_int"]), int(d["player_rage"]),
			d["enemy_name"], int(d["enemy_int"]), int(d["enemy_rage"])
		],
		InkTheme.CINNABAR, 16
	)

	var bars := HBoxContainer.new()
	bars.add_theme_constant_override("separation", 18)
	body_vbox.add_child(bars)
	var b1 := ProgressBar.new()
	b1.max_value = 100
	b1.value = int(d["player_hp"])
	b1.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var b2 := ProgressBar.new()
	b2.max_value = 100
	b2.value = int(d["enemy_hp"])
	b2.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bars.add_child(b1)
	bars.add_child(b2)

	var log_box := RichTextLabel.new()
	log_box.custom_minimum_size = Vector2(0, 210)
	log_box.scroll_following = true
	log_box.text = "\n".join(PackedStringArray(d.get("log", [])))
	body_vbox.add_child(log_box)

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	body_vbox.add_child(row)

	if not bool(d.get("finished", false)):
		var hand: Array = d.get("hand", [])
		for i in range(hand.size()):
			var card: Dictionary = hand[i]
			var cb := Button.new()
			cb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			cb.custom_minimum_size = Vector2(0, 62)
			var is_sp := str(card.get("special", "")) != ""
			cb.text = "%s\n[%s]" % [str(card["label"]), str(card["topic"])]
			if is_sp:
				InkTheme.style_primary_button(cb)
			elif str(card["topic"]) == str(d["topic"]):
				InkTheme.style_jade_button(cb)
			var idx := i
			cb.pressed.connect(func():
				SoundEngine.play("seal" if is_sp else "click")
				DebateEngine.play_card(idx, state)
				_build()
			)
			row.add_child(cb)
	else:
		var done := Button.new()
		done.text = "论战结束 · 返回"
		done.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		InkTheme.style_primary_button(done)
		done.pressed.connect(func():
			state["active_debate"] = {}
			debate_finished.emit()
			closed.emit()
			queue_free()
		)
		row.add_child(done)
