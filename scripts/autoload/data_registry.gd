extends Node

## 静态史实与规则资料库（启动时读取 res://data/*.json，全程只读）

var factions: Array = []
var factions_by_id: Dictionary = {}

var skills: Array = []
var skills_by_id: Dictionary = {}

var settlements: Array = []
var settlements_by_id: Dictionary = {}

var officers: Array = []
var officers_by_id: Dictionary = {}
var officers_by_name: Dictionary = {}

var scenarios: Array = []
var scenarios_by_id: Dictionary = {}

var challenges: Array = []
var challenges_by_id: Dictionary = {}

var techs: Array = []
var techs_by_id: Dictionary = {}
var techs_by_branch: Dictionary = {}

var ability_research: Array = []
var ability_by_id: Dictionary = {}

var treasures: Array = []
var treasures_by_id: Dictionary = {}

var historical_events: Array = []
var events_by_title: Dictionary = {}

var achievements: Array = []
var achievements_by_id: Dictionary = {}

var _loaded: bool = false

func _ready() -> void:
	ensure_loaded()

func ensure_loaded() -> void:
	if _loaded:
		return
	factions = _load_json_array("res://data/factions.json")
	factions_by_id = _index_by(factions, "id")

	skills = _load_json_array("res://data/skills.json")
	skills_by_id = _index_by(skills, "id")

	settlements = _load_json_array("res://data/settlements.json")
	settlements_by_id = _index_by(settlements, "id")

	officers = _load_json_array("res://data/officers.json")
	officers_by_id = _index_by(officers, "id")
	officers_by_name = {}
	for o in officers:
		officers_by_name[o["name"]] = o

	scenarios = _load_json_array("res://data/scenarios.json")
	scenarios_by_id = _index_by(scenarios, "id")

	challenges = _load_json_array("res://data/challenges.json")
	challenges_by_id = _index_by(challenges, "id")

	techs = _load_json_array("res://data/techs.json")
	techs_by_id = _index_by(techs, "id")
	techs_by_branch = {}
	for t in techs:
		var br: String = t["branch"]
		if not techs_by_branch.has(br):
			techs_by_branch[br] = []
		techs_by_branch[br].append(t)

	ability_research = _load_json_array("res://data/ability_research.json")
	ability_by_id = _index_by(ability_research, "id")

	treasures = _load_json_array("res://data/treasures.json")
	treasures_by_id = _index_by(treasures, "id")

	historical_events = _load_json_array("res://data/historical_events.json")
	events_by_title = _index_by(historical_events, "title")

	achievements = _load_json_array("res://data/achievements.json")
	achievements_by_id = _index_by(achievements, "id")

	_loaded = true

func _load_json_array(path: String) -> Array:
	if not FileAccess.file_exists(path):
		push_error("DataRegistry: missing file " + path)
		return []
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_error("DataRegistry: cannot open " + path)
		return []
	var text := f.get_as_text()
	f.close()
	var parsed: Variant = JSON.parse_string(text)
	if parsed is Array:
		return parsed
	push_error("DataRegistry: invalid JSON array in " + path)
	return []

func _index_by(arr: Array, key: String) -> Dictionary:
	var out: Dictionary = {}
	for item in arr:
		if item is Dictionary and item.has(key):
			out[str(item[key])] = item
	return out

func to_bundle() -> Dictionary:
	ensure_loaded()
	return {
		"factions": factions,
		"factions_by_id": factions_by_id,
		"skills": skills,
		"skills_by_id": skills_by_id,
		"settlements": settlements,
		"settlements_by_id": settlements_by_id,
		"officers": officers,
		"officers_by_id": officers_by_id,
		"officers_by_name": officers_by_name,
		"scenarios": scenarios,
		"scenarios_by_id": scenarios_by_id,
		"challenges": challenges,
		"challenges_by_id": challenges_by_id,
		"techs": techs,
		"techs_by_id": techs_by_id,
		"techs_by_branch": techs_by_branch,
		"ability_research": ability_research,
		"ability_by_id": ability_by_id,
		"treasures": treasures,
		"treasures_by_id": treasures_by_id,
		"historical_events": historical_events,
		"events_by_title": events_by_title,
		"achievements": achievements,
		"achievements_by_id": achievements_by_id,
	}

func get_faction_color(faction_id: String) -> Color:
	if factions_by_id.has(faction_id):
		return Color(str(factions_by_id[faction_id]["color"]))
	return Color(0.55, 0.52, 0.47, 1.0)

func get_faction_name(faction_id: String) -> String:
	if faction_id == "":
		return "无主"
	if factions_by_id.has(faction_id):
		return str(factions_by_id[faction_id]["name"])
	return faction_id

func get_skill_name(skill_id: String) -> String:
	if skill_id == "":
		return "无"
	if skills_by_id.has(skill_id):
		return str(skills_by_id[skill_id]["name"])
	return skill_id

func get_skill_summary(skill_id: String) -> String:
	if skill_id == "":
		return "无特技。"
	if skills_by_id.has(skill_id):
		return str(skills_by_id[skill_id]["summary"])
	return ""
