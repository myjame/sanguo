class_name CommandPaletteDialog
extends DialogBase

## Ctrl+K 快速检索定位面板（搜索42城+10关+12港与217武将）

signal jump_to_hex(q: int, r: int)

var state: Dictionary
var _input: LineEdit
var _list: ItemList

func _init(p_state: Dictionary) -> void:
	state = p_state
	super._init("快捷检索定位 (Ctrl+K)", 620.0, 460.0)
	_build()

func _build() -> void:
	_input = LineEdit.new()
	_input.placeholder_text = "输入城名、关名、港名或武将名……"
	_input.text_changed.connect(func(t): _refresh(t))
	body_vbox.add_child(_input)

	_list = ItemList.new()
	_list.custom_minimum_size = Vector2(0, 320)
	_list.item_activated.connect(func(idx):
		var meta: Vector2i = _list.get_item_metadata(idx)
		jump_to_hex.emit(meta.x, meta.y)
		closed.emit()
		queue_free()
	)
	body_vbox.add_child(_list)
	_refresh("")
	_input.call_deferred("grab_focus")

func _refresh(qstr: String) -> void:
	_list.clear()
	var kw := qstr.strip_edges()
	var i := 0
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		var name := str(s["name"])
		if kw != "" and not name.contains(kw) and not str(s["region"]).contains(kw):
			continue
		_list.add_item("[%s] %s (%s) — 兵%d" % [s["kind"], name, s["region"], int(s["troops"])], null)
		_list.set_item_metadata(i, Vector2i(int(s["q"]), int(s["r"])))
		i += 1
		if i >= 80:
			break
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		var oid := str(u.get("officer_id", ""))
		var oname := str(state["officers"].get(oid, {}).get("name", "输送队"))
		if kw != "" and not oname.contains(kw):
			continue
		_list.add_item("[部队] %s — 兵%d" % [oname, int(u["troops"])], null)
		_list.set_item_metadata(i, Vector2i(int(u["q"]), int(u["r"])))
		i += 1
