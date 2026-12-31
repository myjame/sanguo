extends Node

## 便携优先本地存档管理器（原子写盘 .tmp -> rename，22 个存档位 + 自建武将 + 功勋 + 设置）

const SCHEMA_VERSION: int = 4
const SLOT_COUNT: int = 20

var saves_dir: String = ""
var is_portable: bool = true

func _ready() -> void:
	init_saves_dir()

func init_saves_dir(override_dir: String = "") -> String:
	if override_dir != "":
		if _try_prepare_dir(override_dir):
			saves_dir = override_dir
			is_portable = true
			return saves_dir
	var preferred: String = ""
	if OS.has_feature("standalone"):
		preferred = OS.get_executable_path().get_base_dir().path_join("saves")
	else:
		preferred = ProjectSettings.globalize_path("res://saves")
	if _try_prepare_dir(preferred):
		saves_dir = preferred
		is_portable = true
		return saves_dir
	var fallback := ProjectSettings.globalize_path("user://saves")
	_try_prepare_dir(fallback)
	saves_dir = fallback
	is_portable = false
	return saves_dir

func _try_prepare_dir(dir_path: String) -> bool:
	var err := DirAccess.make_dir_recursive_absolute(dir_path)
	if err != OK and not DirAccess.dir_exists_absolute(dir_path):
		return false
	var probe_path := dir_path.path_join(".write_probe.tmp")
	var f := FileAccess.open(probe_path, FileAccess.WRITE)
	if f == null:
		return false
	f.store_string("ok")
	f.close()
	DirAccess.remove_absolute(probe_path)
	return true

func get_slot_path(slot: String) -> String:
	if saves_dir == "":
		init_saves_dir()
	var safe := slot.replace("/", "_").replace("\\", "_").replace("..", "_")
	if not safe.ends_with(".json"):
		safe += ".json"
	return saves_dir.path_join(safe)

func _atomic_write_json(path: String, data: Variant) -> bool:
	var dir_path := path.get_base_dir()
	DirAccess.make_dir_recursive_absolute(dir_path)
	var tmp_path := path + ".tmp"
	var f := FileAccess.open(tmp_path, FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(JSON.stringify(data, "\t"))
	f.flush()
	f.close()
	if FileAccess.file_exists(path):
		DirAccess.remove_absolute(path)
	var err := DirAccess.rename_absolute(tmp_path, path)
	if err != OK:
		# Fallback copy
		var rf := FileAccess.open(tmp_path, FileAccess.READ)
		if rf == null:
			return false
		var text := rf.get_as_text()
		rf.close()
		var wf := FileAccess.open(path, FileAccess.WRITE)
		if wf == null:
			return false
		wf.store_string(text)
		wf.flush()
		wf.close()
		DirAccess.remove_absolute(tmp_path)
	return true

func _read_json(path: String) -> Variant:
	if not FileAccess.file_exists(path):
		return null
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		return null
	var text := f.get_as_text()
	f.close()
	return JSON.parse_string(text)

func validate_save_payload(payload: Variant) -> bool:
	if not (payload is Dictionary):
		return false
	var d: Dictionary = payload
	if int(d.get("schema_version", 0)) != SCHEMA_VERSION:
		return false
	var state: Variant = d.get("state", null)
	if not (state is Dictionary):
		return false
	var s: Dictionary = state
	for req_key in ["scenario_id", "year", "month", "xun", "player_faction", "factions", "settlements", "officers", "units"]:
		if not s.has(req_key):
			return false
	if int(s.get("year", 0)) < 150 or int(s.get("year", 0)) > 999:
		return false
	if int(s.get("month", 0)) < 1 or int(s.get("month", 0)) > 12:
		return false
	if int(s.get("xun", 0)) < 0 or int(s.get("xun", 0)) > 2:
		return false
	if not (s["factions"] is Dictionary) or not (s["settlements"] is Dictionary):
		return false
	if not (s["officers"] is Dictionary) or not (s["units"] is Dictionary):
		return false
	return true

func save_slot(slot: String, state_dict: Dictionary, meta_extra: Dictionary = {}) -> bool:
	var meta := {
		"slot": slot,
		"saved_at": Time.get_datetime_string_from_system(false, true),
		"scenario_name": str(state_dict.get("scenario_name", "")),
		"mode": str(state_dict.get("mode", "campaign")),
		"year": int(state_dict.get("year", 184)),
		"month": int(state_dict.get("month", 1)),
		"xun": int(state_dict.get("xun", 0)),
		"turn": int(state_dict.get("turn", 1)),
		"player_faction": str(state_dict.get("player_faction", "")),
		"cheat_used": bool(state_dict.get("cheat_used", false)),
	}
	for k in meta_extra.keys():
		meta[k] = meta_extra[k]
	var payload := {
		"schema_version": SCHEMA_VERSION,
		"meta": meta,
		"state": state_dict,
	}
	return _atomic_write_json(get_slot_path(slot), payload)

func load_slot(slot: String) -> Dictionary:
	var raw: Variant = _read_json(get_slot_path(slot))
	if not validate_save_payload(raw):
		return {}
	return raw

func delete_slot(slot: String) -> bool:
	var p := get_slot_path(slot)
	if FileAccess.file_exists(p):
		return DirAccess.remove_absolute(p) == OK
	return false

func list_slots() -> Array:
	var names: Array = ["autosave", "quicksave"]
	for i in range(1, SLOT_COUNT + 1):
		names.append("slot_%02d" % i)
	var out: Array = []
	for slot in names:
		var p := get_slot_path(slot)
		if FileAccess.file_exists(p):
			var raw: Variant = _read_json(p)
			if raw is Dictionary and raw.has("meta"):
				out.append(raw["meta"])
			else:
				out.append({"slot": slot, "empty": true})
		else:
			out.append({"slot": slot, "empty": true})
	return out

func get_latest_save_slot() -> String:
	var best_slot := ""
	var best_ts := ""
	for info in list_slots():
		if info.get("empty", false):
			continue
		var ts := str(info.get("saved_at", ""))
		if ts > best_ts:
			best_ts = ts
			best_slot = str(info.get("slot", ""))
	return best_slot

func export_to_path(abs_path: String, state_dict: Dictionary) -> bool:
	var payload := {
		"schema_version": SCHEMA_VERSION,
		"meta": {
			"slot": "export",
			"saved_at": Time.get_datetime_string_from_system(false, true),
			"scenario_name": str(state_dict.get("scenario_name", "")),
			"year": int(state_dict.get("year", 184)),
			"month": int(state_dict.get("month", 1)),
			"xun": int(state_dict.get("xun", 0)),
			"player_faction": str(state_dict.get("player_faction", "")),
			"cheat_used": bool(state_dict.get("cheat_used", false)),
		},
		"state": state_dict,
	}
	return _atomic_write_json(abs_path, payload)

func import_from_path(abs_path: String) -> Dictionary:
	var raw: Variant = _read_json(abs_path)
	if not validate_save_payload(raw):
		return {}
	return raw

# --- Settings / Custom Officers / Achievements ---

func load_settings() -> Dictionary:
	var raw: Variant = _read_json(get_slot_path("settings"))
	var defaults := {
		"sfx_enabled": true,
		"sfx_volume": 0.65,
		"bgm_enabled": true,
		"bgm_volume": 0.28,
		"scroll_speed": 1.0,
		"show_grid": true,
		"show_plot_hints": true,
		"ai_anim_fast": false,
		"default_difficulty": "standard",
	}
	if raw is Dictionary:
		for k in raw.keys():
			defaults[k] = raw[k]
	return defaults

func save_settings(settings: Dictionary) -> bool:
	return _atomic_write_json(get_slot_path("settings"), settings)

func load_custom_officers() -> Array:
	var raw: Variant = _read_json(get_slot_path("custom_officers"))
	if raw is Array:
		return raw
	return []

func save_custom_officers(list: Array) -> bool:
	return _atomic_write_json(get_slot_path("custom_officers"), list)

func load_achievements() -> Dictionary:
	var raw: Variant = _read_json(get_slot_path("achievements"))
	if raw is Dictionary:
		return raw
	return {"unlocked": {}, "hall_of_fame": []}

func save_achievements(store: Dictionary) -> bool:
	return _atomic_write_json(get_slot_path("achievements"), store)

func unlock_achievement(ach_id: String) -> bool:
	var store := load_achievements()
	var unlocked: Dictionary = store.get("unlocked", {})
	if unlocked.has(ach_id):
		return false
	unlocked[ach_id] = Time.get_datetime_string_from_system(false, true)
	store["unlocked"] = unlocked
	save_achievements(store)
	return true

func record_hall_of_fame(entry: Dictionary) -> void:
	var store := load_achievements()
	var hof: Array = store.get("hall_of_fame", [])
	hof.push_front(entry)
	if hof.size() > 30:
		hof.resize(30)
	store["hall_of_fame"] = hof
	save_achievements(store)
