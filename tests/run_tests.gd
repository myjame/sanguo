extends SceneTree

## 全量无头自动化测试套件（v4.5.0：覆盖全 9 剧本与 8 挑战端到端回归、存档无损往返、入城/补给/拆设施/暴击切入/旬末军情快报、军师进言/登庸/俘虏处置/都市计略/结义赐婚、全 68 特技/32 技巧、名宝/建筑光环/贼兵/外交/军团/AI/功勋/便携IO 与 108 旬多势力压测）
## 运行: Godot_v4.8-stable_win64_console.exe --headless --path . -s res://tests/run_tests.gd

const DataRegistryScript = preload("res://scripts/autoload/data_registry.gd")
const SaveManagerScript = preload("res://scripts/autoload/save_manager.gd")

var _passed: int = 0
var _failed: int = 0

func _assert_true(cond: bool, msg: String) -> void:
	if cond:
		_passed += 1
	else:
		_failed += 1
		printerr("[FAIL] " + msg)

func _assert_eq(a: Variant, b: Variant, msg: String) -> void:
	if a == b:
		_passed += 1
	else:
		_failed += 1
		printerr("[FAIL] %s (got=%s expected=%s)" % [msg, str(a), str(b)])

func _init() -> void:
	print("=== 群雄志 v4.5.0 Full Core Test Suite ===")
	var reg := DataRegistryScript.new()
	reg.ensure_loaded()
	var data := reg.to_bundle()

	_test_data_integrity(data)
	_test_hex_math()
	_test_map_and_pathfinding(data)
	_test_domestic_merge(data)
	_test_combat_and_tactics(data)
	_test_fire_chain_detonation(data)
	_test_facilities(data)
	_test_tech_and_abilities(data)
	_test_duel_and_debate(data)
	_test_diplomacy_and_corps(data)
	_test_challenges(data)
	_test_editor_and_cheats(data)
	_test_portable_save_and_json_io(data)
	_test_new_14_skills(data)
	_test_new_5_techs(data)
	_test_treasures_and_building_auras(data)
	_test_bandits_and_poison(data)
	_test_diplomacy_extended(data)
	_test_corps_ai_and_tactical_ai(data)
	_test_achievements_and_hof(data)
	_test_forecast_and_waypoints(data)
	_test_v43_advisor_employ_plots_bonds(data)
	_test_v44_enter_resupply_facility_highlights(data)
	_test_v45_full_campaign_regression(data)
	_test_108_xun_ai_simulation(data)

	print("==========================================")
	print("PASSED: %d | FAILED: %d" % [_passed, _failed])
	reg.free()
	quit(0 if _failed == 0 else 1)

# Helper: build a clean synthetic test officer & unit on the map
func _make_test_officer(state: Dictionary, oid: String, fac: String, loc: String, skill_id: String, stats: Dictionary, apts: Dictionary = {}) -> void:
	var a := {"spear": "S", "halberd": "S", "bow": "S", "cavalry": "S", "siege": "S", "navy": "S"}
	for k in apts.keys():
		a[k] = apts[k]
	state["officers"][oid] = {
		"id": oid,
		"name": oid,
		"courtesy_name": "",
		"born": 170,
		"died": 250,
		"affinity_value": 75,
		"stats": stats.duplicate(),
		"aptitudes": a,
		"skill_id": skill_id,
		"extra_skills": [],
		"personality": "calm",
		"loyalty_affinity": "normal",
		"liked_ids": [],
		"disliked_ids": [],
		"sworn_group_id": "",
		"spouse_id": "",
		"faction": fac,
		"location_id": loc,
		"in_unit_id": "",
		"captured_by": "",
		"loyalty": 80,
		"injury": 0,
		"alive": true,
		"acted": false,
		"treasure_id": "",
	}

func _make_test_unit(state: Dictionary, uid: String, fac: String, oid: String, branch: String, q: int, r: int, troops: int = 8000, spirit: int = 100, food: int = 10000, gold: int = 500, sub_oids: Array = []) -> Dictionary:
	var u: Dictionary = {
		"id": uid,
		"faction": fac,
		"officer_id": oid,
		"sub_officer_ids": sub_oids.duplicate(),
		"branch": branch,
		"q": q,
		"r": r,
		"home_settlement_id": "xuchang",
		"troops": troops,
		"max_troops": 12000,
		"spirit": spirit,
		"food": food,
		"gold": gold,
		"moved": false,
		"acted": false,
		"status": "",
		"status_xuns": 0,
		"cargo": {},
	}
	state["units"][uid] = u
	if oid != "" and state["officers"].has(oid):
		state["officers"][oid]["in_unit_id"] = uid
	for so in sub_oids:
		if state["officers"].has(so):
			state["officers"][so]["in_unit_id"] = uid
	return u

func _test_data_integrity(data: Dictionary) -> void:
	_assert_eq(data["factions"].size(), 18, "18 factions loaded")
	_assert_eq(data["skills"].size(), 68, "68 RTK11 skills loaded")
	_assert_eq(data["settlements"].size(), 64, "64 settlements (42 cities + 10 passes + 12 ports)")
	_assert_true(data["officers"].size() >= 208, "208+ officers loaded")
	_assert_eq(data["scenarios"].size(), 9, "9 scenarios loaded")
	_assert_eq(data["challenges"].size(), 8, "8 PK challenges loaded")
	_assert_eq(data["techs"].size(), 32, "32 RTK11 techs loaded")
	_assert_eq(data["ability_research"].size(), 60, "60 PK ability research nodes loaded")
	_assert_eq(data["treasures"].size(), 16, "16 treasures loaded")
	_assert_eq(data["historical_events"].size(), 22, "22 historical events loaded")
	_assert_eq(data["achievements"].size(), 14, "14 achievements loaded")

func _test_hex_math() -> void:
	_assert_eq(HexMath.distance(10, 10, 10, 10), 0, "Zero hex distance")
	for nb in HexMath.neighbors(20, 21):
		_assert_eq(HexMath.distance(20, 21, nb.x, nb.y), 1, "Neighbor distance is 1")
	var w := HexMath.hex_to_world(45, 20, 24.0)
	var back := HexMath.world_to_hex(w, 24.0)
	_assert_eq(back, Vector2i(45, 20), "hex_to_world <-> world_to_hex roundtrip")
	_assert_eq(HexMath.hexes_in_range(40, 30, 1, true).size(), 7, "Range 1 with center = 7 hexes")
	_assert_eq(HexMath.hexes_in_range(40, 30, 2, true).size(), 19, "Range 2 with center = 19 hexes")

func _test_map_and_pathfinding(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "sun-wu", "standard", data)
	_assert_eq(state["terrain"].size(), HexMath.MAP_W * HexMath.MAP_H, "Terrain grid size 96x64")
	var luoyang: Dictionary = state["settlements"]["luoyang"]
	_assert_eq(MapGenerator.get_terrain(state["terrain"], int(luoyang["q"]), int(luoyang["r"])), "settlement", "Luoyang stamped as settlement")
	var off_id := DomesticEngine._pick_idle_officer("jianye", state)
	var res := CombatEngine.launch_unit("jianye", off_id, [], "spear", 3000, 6000, 400, state, data)
	_assert_true(bool(res["ok"]), "Sun Wu launched spear unit")
	var u: Dictionary = state["units"][res["unit_id"]]
	var reach := Pathfinder.compute_reachable(u, state, data)
	_assert_true(reach["costs"].size() > 3, "Reachable hexes computed > 3")
	_assert_true(reach["parents"].size() >= 2, "Pathfinder parents map populated for shortest path")

func _test_domestic_merge(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	var s: Dictionary = state["settlements"]["xuchang"]
	s["gold"] = 10000
	state["factions"]["cao-wei"]["ap"] = 120
	var plots: Array = s["plot_coords"]
	var k0 := HexMath.key(int(plots[0][0]), int(plots[0][1]))
	state["plots"][k0]["building"] = "market"
	state["plots"][k0]["level"] = 1
	state["plots"][k0]["build_xuns_left"] = 0
	var p0: Dictionary = state["plots"][k0]
	var adj_key := ""
	for nb in HexMath.neighbors(int(p0["q"]), int(p0["r"])):
		var nk := HexMath.key(nb.x, nb.y)
		if state["plots"].has(nk) and str(state["plots"][nk]["settlement_id"]) == "xuchang":
			adj_key = nk
			break
	_assert_true(adj_key != "", "Found adjacent plot in Xuchang")
	if adj_key != "":
		state["plots"][adj_key]["building"] = ""
		state["plots"][adj_key]["level"] = 0
		var cands := DomesticEngine.get_merge_candidates(adj_key, "market", state)
		_assert_true(cands.has(k0), "Market merge candidate detected")
		var mr := DomesticEngine.build_or_merge(adj_key, "market", [k0], state, data, true)
		_assert_true(bool(mr["ok"]), "Absorb merge succeeded")
		_assert_eq(int(state["plots"][adj_key]["level"]), 2, "Merged market upgraded to Lv.2")
		_assert_eq(str(state["plots"][k0]["building"]), "", "Absorbed plot freed immediately")
	var gold_before := DomesticEngine.calc_monthly_gold_income("xuchang", state, data)
	var mint_key := ""
	var ap: Dictionary = state["plots"][adj_key]
	for nb in HexMath.neighbors(int(ap["q"]), int(ap["r"])):
		var nk := HexMath.key(nb.x, nb.y)
		if state["plots"].has(nk) and str(state["plots"][nk]["settlement_id"]) == "xuchang" and str(state["plots"][nk]["building"]) == "":
			mint_key = nk
			break
	if mint_key != "":
		DomesticEngine.build_or_merge(mint_key, "mint", [], state, data, true)
		var gold_after := DomesticEngine.calc_monthly_gold_income("xuchang", state, data)
		_assert_true(gold_after > gold_before, "Mint boosted adjacent market gold income")
	_assert_true(bool(DomesticEngine.recruit("xuchang", state, data)["ok"]), "Recruit succeeded")
	_assert_true(bool(DomesticEngine.patrol("xuchang", state, data)["ok"]), "Patrol succeeded")
	_assert_true(bool(DomesticEngine.train("xuchang", state, data)["ok"]), "Train succeeded")
	_assert_true(bool(DomesticEngine.produce_equipment("xuchang", "spear", state, data)["ok"]), "Produce spear succeeded")
	_assert_true(bool(DomesticEngine.search_city("xuchang", state, data)["ok"]), "Search succeeded")
	_assert_true(bool(DomesticEngine.dispatch_transport("xuchang", "luoyang", 100, 200, 500, state)["ok"]), "Transport dispatched")

func _test_combat_and_tactics(data: Dictionary) -> void:
	var state := GameStateBuilder.new_challenge("ch-hulao", data)
	var p_uid := ""
	var e_uid := ""
	for uid in state["units"].keys():
		if state["units"][uid]["faction"] == "shu-han" and p_uid == "":
			p_uid = uid
		elif state["units"][uid]["faction"] == "dong-zhuo" and e_uid == "":
			e_uid = uid
	_assert_true(p_uid != "" and e_uid != "", "Challenge units spawned")
	var pu: Dictionary = state["units"][p_uid]
	var eu: Dictionary = state["units"][e_uid]
	eu["q"] = int(pu["q"]) + 1
	eu["r"] = int(pu["r"])
	var tacs := CombatEngine.get_available_tactics(pu, state)
	_assert_true(tacs.size() >= 1, "At least 1 tactic available for hero unit")
	var hp_before := int(eu["troops"])
	var ar := CombatEngine.execute_attack(p_uid, int(eu["q"]), int(eu["r"]), str(tacs[0]["id"]), state, data)
	_assert_true(bool(ar["ok"]), "Tactic attack succeeded")
	_assert_true(int(eu["troops"]) < hp_before, "Enemy took damage")

func _test_fire_chain_detonation(data: Dictionary) -> void:
	var state := GameStateBuilder.new_challenge("ch-chibi", data)
	var enemy_hp_before := 0
	for uid in state["units"].keys():
		if state["units"][uid]["faction"] == "cao-wei":
			enemy_hp_before += int(state["units"][uid]["troops"])
	var res := StratagemFireEngine.detonate_fire_orb(52, 45, "sun-wu", state, data)
	_assert_true(bool(res["ok"]), "Fire orb chain detonation ran")
	_assert_true(int(res["chain_count"]) >= 2, "Chained at least 2 fire orbs/seeds")
	var enemy_hp_after := 0
	for uid in state["units"].keys():
		if state["units"][uid]["faction"] == "cao-wei":
			enemy_hp_after += int(state["units"][uid]["troops"])
	_assert_true(enemy_hp_after < enemy_hp_before, "Fire chain burned Cao Wei fleet")
	StratagemFireEngine.process_fires_xun(state, data)
	_assert_true(state["fires"].size() > 0, "Fires persist after 1 xun")

func _test_facilities(data: Dictionary) -> void:
	var state := GameStateBuilder.new_challenge("ch-guandu", data)
	var u: Dictionary = {}
	for uid in state["units"].keys():
		if state["units"][uid]["faction"] == "cao-wei":
			u = state["units"][uid]
			break
	u["gold"] = 1000
	var placed := false
	for nb in HexMath.neighbors(int(u["q"]), int(u["r"])):
		var k := HexMath.key(nb.x, nb.y)
		if not state["facilities"].has(k) and CombatEngine._find_unit_at(nb.x, nb.y, state) == "" and CombatEngine._find_settlement_at(nb.x, nb.y, state) == "":
			var br := FacilityEngine.build_facility(str(u["id"]), "drum_band", nb.x, nb.y, state)
			_assert_true(bool(br["ok"]), "Built drum_band facility")
			placed = true
			break
	_assert_true(placed, "Found spot for facility")
	u["spirit"] = 50
	FacilityEngine.process_facilities_xun(state, data)
	_assert_true(int(u["spirit"]) >= 65, "Drum band restored spirit +15")

func _test_tech_and_abilities(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("gathering-of-heroes-251", "shu-han", "standard", data)
	state["factions"]["shu-han"]["tp"] = 5000
	state["settlements"]["chengdu"]["gold"] = 10000
	_assert_true(bool(GrowthEngine.start_tech("shu-han", "spear_1", state, data)["ok"]), "Started spear_1 tech")
	_assert_true(bool(GrowthEngine.start_ability("shu-han", "a1", state, data)["ok"]), "Started a1 PK ability")
	for _i in range(3):
		GrowthEngine.process_research_xun(state, data)
	_assert_true(state["factions"]["shu-han"]["unlocked_techs"].has("spear_1"), "spear_1 unlocked")
	_assert_true(state["factions"]["shu-han"]["unlocked_abilities"].has("a1"), "a1 unlocked")
	var oid := DomesticEngine._pick_idle_officer("chengdu", state)
	var before_might := int(state["officers"][oid]["stats"]["might"])
	_assert_true(bool(GrowthEngine.grant_ability_to_officer("shu-han", "a1", oid, state, data)["ok"]), "Granted a1 to officer")
	_assert_true(int(state["officers"][oid]["stats"]["might"]) >= mini(100, before_might + 3), "Officer might boosted")

func _test_duel_and_debate(data: Dictionary) -> void:
	var state := GameStateBuilder.new_challenge("ch-hulao", data)
	var p_uid := ""
	var e_uid := ""
	for uid in state["units"].keys():
		if state["units"][uid]["faction"] == "shu-han":
			p_uid = uid
		elif state["units"][uid]["faction"] == "dong-zhuo":
			e_uid = uid
	var dr := DuelEngine.start_duel(p_uid, e_uid, state, data)
	_assert_true(bool(dr["ok"]), "Duel started")
	for _i in range(15):
		if bool(state["active_duel"].get("finished", false)):
			break
		DuelEngine.play_round("attack", state)
	_assert_true(state["active_duel"]["log"].size() >= 2, "Duel rounds logged")

	var p_oid := DomesticEngine._pick_idle_officer("jianye", state)
	var e_oid := DomesticEngine._pick_idle_officer("luoyang", state)
	var db := DebateEngine.start_debate(p_oid, e_oid, "alliance", "cao-wei", state, data)
	_assert_true(bool(db["ok"]), "Debate started")
	for _i in range(12):
		if bool(state["active_debate"].get("finished", false)):
			break
		DebateEngine.play_card(0, state)
	_assert_true(state["active_debate"]["log"].size() >= 2, "Debate rounds logged")

func _test_diplomacy_and_corps(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "sun-wu", "standard", data)
	state["settlements"]["jianye"]["gold"] = 5000
	state["factions"]["sun-wu"]["ap"] = 120
	_assert_true(bool(DiplomacyCorpsEngine.improve_relation("sun-wu", "shu-han", state)["ok"]), "Improved relation")
	DiplomacyCorpsEngine.set_alliance("sun-wu", "shu-han", 24, state)
	_assert_true(Pathfinder._is_allied("sun-wu", "shu-han", state), "Alliance active")
	_assert_true(bool(DiplomacyCorpsEngine.create_corps(2, "sun-wu", "develop", "", ["kuaiji"], state)["ok"]), "Corps 2 created")
	_assert_eq(int(state["settlements"]["kuaiji"]["corps_id"]), 2, "Kuaiji assigned to Corps 2")

func _test_challenges(data: Dictionary) -> void:
	for ch in data["challenges"]:
		var st := GameStateBuilder.new_challenge(str(ch["id"]), data)
		_assert_eq(str(st["mode"]), "challenge", "Challenge mode set for " + str(ch["id"]))
		_assert_true(st["units"].size() >= 2, "Challenge spawned units for " + str(ch["id"]))

func _test_editor_and_cheats(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "shu-han", "standard", data)
	CheatEditorEngine.run_console_command("gold 50000", state, data)
	_assert_true(bool(state["cheat_used"]), "cheat_used marked")
	CheatEditorEngine.run_console_command("unlock_techs", state, data)
	_assert_eq(state["factions"]["shu-han"]["unlocked_techs"].size(), 32, "All 32 techs unlocked via cheat")
	CheatEditorEngine.run_console_command("unlock_abilities", state, data)
	_assert_eq(state["factions"]["shu-han"]["unlocked_abilities"].size(), 60, "All 60 abilities unlocked via cheat")
	CheatEditorEngine.run_console_command("spawn_hero 紫微星", state, data)
	CheatEditorEngine.run_console_command("capture luoyang", state, data)
	_assert_eq(str(state["settlements"]["luoyang"]["owner"]), "shu-han", "Luoyang captured via cheat")
	var raw := GameStateBuilder.serialize_for_save(state)
	var sm := SaveManagerScript.new()
	_assert_true(sm.validate_save_payload({"schema_version": 4, "meta": {}, "state": raw}), "Cheated state passes save schema validation")
	sm.free()

func _test_portable_save_and_json_io(data: Dictionary) -> void:
	var sm := SaveManagerScript.new()
	var tmp_dir := ProjectSettings.globalize_path("res://saves_test_tmp")
	sm.init_saves_dir(tmp_dir)
	var state := GameStateBuilder.new_campaign("gathering-of-heroes-251", "cao-wei", "standard", data)
	var ser := GameStateBuilder.serialize_for_save(state)
	_assert_true(sm.save_slot("slot_01", ser), "Portable save written atomically")
	var loaded := sm.load_slot("slot_01")
	_assert_true(not loaded.is_empty(), "Portable save loaded and validated")
	var restored := GameStateBuilder.restore_from_save(loaded["state"])
	_assert_eq(str(restored["scenario_id"]), "gathering-of-heroes-251", "Restored scenario matches")
	_assert_eq(restored["terrain"].size(), HexMath.MAP_W * HexMath.MAP_H, "Restored terrain matches")
	_assert_true(restored["factions"].has("bandit"), "Restored state includes bandit faction")

	# Standalone JSON export & import roundtrip
	var exp_path := tmp_dir.path_join("custom_export.sanguo.json")
	_assert_true(sm.export_to_path(exp_path, ser), "Standalone JSON export succeeded")
	var imp := sm.import_from_path(exp_path)
	_assert_true(not imp.is_empty() and str(imp["state"]["scenario_id"]) == "gathering-of-heroes-251", "Standalone JSON import validated")

	# Cleanup
	DirAccess.remove_absolute(tmp_dir.path_join("slot_01.json"))
	DirAccess.remove_absolute(exp_path)
	DirAccess.remove_absolute(tmp_dir)
	sm.free()

# ---------------------------------------------------------------------------
# New v4.1.0 Test: All 14 newly wired unique skills
# ---------------------------------------------------------------------------
func _test_new_14_skills(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	state["units"] = {}
	state["fires"] = {}
	state["facilities"] = {}
	# Ensure flat grass battleground at (40..46, 30..33)
	for q in range(38, 48):
		for r in range(28, 36):
			state["terrain"][r * HexMath.MAP_W + q] = "grass"

	# 1. lianji (连击: normal attack 65% double strike)
	_make_test_officer(state, "t_lianji", "cao-wei", "xuchang", "lianji", {"leadership": 80, "might": 80, "intellect": 60, "politics": 50, "charisma": 60})
	_make_test_officer(state, "t_dummy1", "sun-wu", "jianye", "", {"leadership": 70, "might": 70, "intellect": 60, "politics": 50, "charisma": 60})
	var u_lj := _make_test_unit(state, "u_lj", "cao-wei", "t_lianji", "spear", 40, 30, 6000)
	var u_d1 := _make_test_unit(state, "u_d1", "sun-wu", "t_dummy1", "spear", 41, 30, 12000)
	var lianji_hits := 0
	for _i in range(20):
		u_lj["acted"] = false
		u_lj["troops"] = 6000
		u_d1["troops"] = 12000
		var r := CombatEngine.execute_attack("u_lj", 41, 30, "", state, data)
		if bool(r["ok"]) and r["events"].size() > 0 and bool(r["events"][0].get("double_attack", false)):
			lianji_hits += 1
	_assert_true(lianji_hits >= 5, "Skill lianji triggered double attack (%d/20)" % lianji_hits)

	# 2. jichi (疾驰: cavalry tactic 65% stun)
	_make_test_officer(state, "t_jichi", "cao-wei", "xuchang", "jichi", {"leadership": 85, "might": 85, "intellect": 60, "politics": 50, "charisma": 60})
	var u_jc := _make_test_unit(state, "u_jc", "cao-wei", "t_jichi", "cavalry", 40, 31, 6000, 100)
	var u_d2 := _make_test_unit(state, "u_d2", "sun-wu", "t_dummy1", "spear", 41, 31, 12000)
	var jichi_stuns := 0
	for _i in range(20):
		u_jc["acted"] = false
		u_jc["spirit"] = 100
		u_d2["troops"] = 12000
		u_d2["status"] = ""
		u_d2["status_xuns"] = 0
		CombatEngine.execute_attack("u_jc", 41, 31, "cav_charge", state, data)
		if str(u_d2["status"]) == "stun":
			jichi_stuns += 1
	_assert_true(jichi_stuns >= 5, "Skill jichi stunned via cavalry tactic (%d/20)" % jichi_stuns)

	# 3 & 4. huoshen (火神: sure fire vs lower int + +50% dmg) & huogong (火攻: +25% dmg + rate)
	state["units"] = {}
	_make_test_officer(state, "t_hs", "sun-wu", "jianye", "huoshen", {"leadership": 80, "might": 70, "intellect": 95, "politics": 70, "charisma": 80})
	_make_test_officer(state, "t_hg", "sun-wu", "jianye", "huogong", {"leadership": 75, "might": 70, "intellect": 95, "politics": 70, "charisma": 70})
	_make_test_officer(state, "t_base", "sun-wu", "jianye", "", {"leadership": 75, "might": 70, "intellect": 95, "politics": 70, "charisma": 70})
	_make_test_officer(state, "t_lowint", "cao-wei", "xuchang", "", {"leadership": 70, "might": 70, "intellect": 40, "politics": 50, "charisma": 50})
	var u_hs := _make_test_unit(state, "u_hs", "sun-wu", "t_hs", "spear", 40, 30, 5000, 100)
	var u_hg := _make_test_unit(state, "u_hg", "sun-wu", "t_hg", "spear", 40, 31, 5000, 100)
	var u_ba := _make_test_unit(state, "u_ba", "sun-wu", "t_base", "spear", 40, 32, 5000, 100)
	var u_tgt := _make_test_unit(state, "u_tgt", "cao-wei", "t_lowint", "spear", 41, 30, 10000, 100)
	var hs_all_hit := true
	var hs_dmg := 0
	for _i in range(8):
		u_hs["acted"] = false
		u_hs["spirit"] = 100
		u_tgt["troops"] = 10000
		var r := StratagemFireEngine.cast("u_hs", "fire", 41, 30, state, data)
		if bool(r.get("resisted", false)):
			hs_all_hit = false
		hs_dmg = int(r.get("damage", 0))
	_assert_true(hs_all_hit and hs_dmg >= 750, "Skill huoshen guaranteed fire hit with +50%% dmg (%d)" % hs_dmg)
	u_tgt["q"] = 41
	u_tgt["r"] = 31
	var hg_dmg := 0
	for _i in range(10):
		u_hg["acted"] = false
		u_hg["spirit"] = 100
		u_tgt["troops"] = 10000
		var r := StratagemFireEngine.cast("u_hg", "fire", 41, 31, state, data)
		if not bool(r.get("resisted", false)):
			hg_dmg = int(r.get("damage", 0))
			break
	var base_dmg := 0
	u_tgt["q"] = 41
	u_tgt["r"] = 32
	for _i in range(10):
		u_ba["acted"] = false
		u_ba["spirit"] = 100
		u_tgt["troops"] = 10000
		var r := StratagemFireEngine.cast("u_ba", "fire", 41, 32, state, data)
		if not bool(r.get("resisted", false)):
			base_dmg = int(r.get("damage", 0))
			break
	_assert_true(hg_dmg > base_dmg and hs_dmg > hg_dmg, "Skill huogong (%d) > base (%d) and huoshen (%d) > huogong" % [hg_dmg, base_dmg, hs_dmg])

	# 5. buqu (不屈: troops < 3000 -> 55% chance to reduce damage 60%)
	state["units"] = {}
	_make_test_officer(state, "t_buqu", "sun-wu", "jianye", "buqu", {"leadership": 75, "might": 75, "intellect": 60, "politics": 60, "charisma": 60})
	var u_atk := _make_test_unit(state, "u_atk", "cao-wei", "t_lowint", "spear", 40, 30, 5000, 100)
	var u_bq := _make_test_unit(state, "u_bq", "sun-wu", "t_buqu", "spear", 41, 30, 2500, 100)
	var buqu_procs := 0
	for _i in range(20):
		u_atk["acted"] = false
		u_atk["troops"] = 5000
		u_bq["troops"] = 2500
		var r := CombatEngine.execute_attack("u_atk", 41, 30, "", state, data)
		if bool(r["ok"]) and r["events"].size() > 0 and bool(r["events"][0].get("guarded", false)):
			buqu_procs += 1
	_assert_true(buqu_procs >= 4, "Skill buqu triggered low-troops guard (%d/20)" % buqu_procs)

	# 6. tiebi (铁壁: immune to multi-enemy flank bonus + 0.8 dmg taken)
	state["units"] = {}
	_make_test_officer(state, "t_tiebi", "sun-wu", "jianye", "tiebi", {"leadership": 75, "might": 75, "intellect": 60, "politics": 60, "charisma": 60})
	_make_test_officer(state, "t_plain_def", "sun-wu", "jianye", "", {"leadership": 75, "might": 75, "intellect": 60, "politics": 60, "charisma": 60})
	var u_a1 := _make_test_unit(state, "u_a1", "cao-wei", "t_lowint", "spear", 41, 30, 6000, 100)
	var u_def_plain := _make_test_unit(state, "u_dp", "sun-wu", "t_plain_def", "spear", 42, 30, 10000, 100)
	var dmg_1v1 := int(CombatEngine.execute_attack("u_a1", 42, 30, "", state, data)["damage"])
	# Add 2 flanking allies adjacent to (42, 30)
	_make_test_unit(state, "u_flank1", "cao-wei", "t_lowint", "spear", 43, 30, 5000, 100)
	_make_test_unit(state, "u_flank2", "cao-wei", "t_lowint", "spear", 42, 31, 5000, 100)
	u_a1["acted"] = false
	u_a1["troops"] = 6000
	u_def_plain["troops"] = 10000
	var dmg_flanked := int(CombatEngine.execute_attack("u_a1", 42, 30, "", state, data)["damage"])
	_assert_true(dmg_flanked > dmg_1v1, "Surround flank increased damage (%d > %d)" % [dmg_flanked, dmg_1v1])
	# Now compare tiebi single vs flanked (tiebi should take identical dmg whether flanked or 1v1!)
	state["units"].erase("u_dp")
	var u_tb := _make_test_unit(state, "u_tb", "sun-wu", "t_tiebi", "spear", 42, 30, 10000, 100)
	u_a1["acted"] = false
	u_a1["troops"] = 6000
	var dmg_tb_flanked := int(CombatEngine.execute_attack("u_a1", 42, 30, "", state, data)["damage"])
	state["units"].erase("u_flank1")
	state["units"].erase("u_flank2")
	u_a1["acted"] = false
	u_a1["troops"] = 6000
	u_tb["troops"] = 10000
	var dmg_tb_1v1 := int(CombatEngine.execute_attack("u_a1", 42, 30, "", state, data)["damage"])
	_assert_eq(dmg_tb_flanked, dmg_tb_1v1, "Skill tiebi completely immune to flank surround bonus")

	# 7. tapo (踏破: immune to fire-tile burn & poison terrain)
	state["units"] = {}
	_make_test_officer(state, "t_tapo", "cao-wei", "xuchang", "tapo", {"leadership": 75, "might": 75, "intellect": 60, "politics": 60, "charisma": 60})
	var u_tp := _make_test_unit(state, "u_tp", "cao-wei", "t_tapo", "spear", 44, 30, 5000, 100)
	state["fires"][HexMath.key(44, 30)] = {"q": 44, "r": 30, "turns": 2, "owner": "sun-wu"}
	StratagemFireEngine.process_fires_xun(state, data)
	_assert_eq(int(u_tp["troops"]), 5000, "Skill tapo immune to standing fire tile attrition")

	# 8 & 9. mengzhe (猛者: push collision / cav_break injures enemy) & huwei (护卫: prevents injury)
	state["units"] = {}
	_make_test_officer(state, "t_mengzhe", "cao-wei", "xuchang", "mengzhe", {"leadership": 85, "might": 90, "intellect": 60, "politics": 50, "charisma": 60})
	_make_test_officer(state, "t_victim", "sun-wu", "jianye", "", {"leadership": 70, "might": 70, "intellect": 60, "politics": 50, "charisma": 60})
	_make_test_officer(state, "t_huwei", "sun-wu", "jianye", "huwei", {"leadership": 75, "might": 85, "intellect": 60, "politics": 50, "charisma": 60})
	# Place mountain behind (41, 30) at (42, 30) so push1 collides!
	state["terrain"][30 * HexMath.MAP_W + 42] = "mountain"
	var u_mz := _make_test_unit(state, "u_mz", "cao-wei", "t_mengzhe", "spear", 40, 30, 6000, 100)
	var u_vc := _make_test_unit(state, "u_vc", "sun-wu", "t_victim", "spear", 41, 30, 12000, 100)
	var injured_once := false
	for _i in range(25):
		u_mz["acted"] = false
		u_mz["spirit"] = 100
		u_vc["troops"] = 12000
		u_vc["q"] = 41
		u_vc["r"] = 30
		state["officers"]["t_victim"]["injury"] = 0
		CombatEngine.execute_attack("u_mz", 41, 30, "spear_thrust", state, data)
		if int(state["officers"]["t_victim"]["injury"]) > 0:
			injured_once = true
			break
	_assert_true(injured_once, "Skill mengzhe inflicted leader injury on push collision")
	# Now attach huwei sub-officer to victim unit: must NEVER get injured
	u_vc["sub_officer_ids"] = ["t_huwei"]
	state["officers"]["t_victim"]["injury"] = 0
	var huwei_protected := true
	for _i in range(25):
		u_mz["acted"] = false
		u_mz["spirit"] = 100
		u_vc["troops"] = 12000
		u_vc["q"] = 41
		u_vc["r"] = 30
		CombatEngine.execute_attack("u_mz", 41, 30, "spear_thrust", state, data)
		if int(state["officers"]["t_victim"]["injury"]) > 0:
			huwei_protected = false
			break
	_assert_true(huwei_protected, "Skill huwei completely protected unit leader from injury")

	# 10. miji (秘计: +25% stratagem rate against higher-int target)
	state["units"] = {}
	_make_test_officer(state, "t_miji", "cao-wei", "xuchang", "miji", {"leadership": 70, "might": 60, "intellect": 65, "politics": 60, "charisma": 60})
	_make_test_officer(state, "t_nomiji", "cao-wei", "xuchang", "", {"leadership": 70, "might": 60, "intellect": 65, "politics": 60, "charisma": 60})
	_make_test_officer(state, "t_smart", "sun-wu", "jianye", "", {"leadership": 70, "might": 60, "intellect": 95, "politics": 70, "charisma": 70})
	var u_mj := _make_test_unit(state, "u_mj", "cao-wei", "t_miji", "spear", 40, 30, 5000, 100)
	var u_nm := _make_test_unit(state, "u_nm", "cao-wei", "t_nomiji", "spear", 40, 31, 5000, 100)
	var u_sm := _make_test_unit(state, "u_sm", "sun-wu", "t_smart", "spear", 41, 30, 10000, 100)
	var mj_ok := 0
	var nm_ok := 0
	state["rng_seed"] = 777777
	for _i in range(40):
		u_mj["acted"] = false
		u_mj["spirit"] = 100
		u_sm["status"] = ""
		var r := StratagemFireEngine.cast("u_mj", "stun", 41, 30, state, data)
		if not bool(r.get("resisted", false)):
			mj_ok += 1
	state["rng_seed"] = 777777
	for _i in range(40):
		u_nm["acted"] = false
		u_nm["spirit"] = 100
		u_sm["status"] = ""
		var r := StratagemFireEngine.cast("u_nm", "stun", 41, 30, state, data)
		if not bool(r.get("resisted", false)):
			nm_ok += 1
	_assert_true(mj_ok > nm_ok, "Skill miji raised stratagem hit rate vs higher-int target (%d > %d)" % [mj_ok, nm_ok])

	# 11 & 12. renzheng (仁政: loyalty +2/xun) & qiyuan (祈愿: 25% +25% seasonal harvest)
	var st_dom := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	_make_test_officer(st_dom, "t_rz", "cao-wei", "xuchang", "renzheng", {"leadership": 60, "might": 50, "intellect": 70, "politics": 80, "charisma": 90})
	_make_test_officer(st_dom, "t_colleague", "cao-wei", "xuchang", "", {"leadership": 60, "might": 60, "intellect": 60, "politics": 60, "charisma": 60})
	st_dom["officers"]["t_colleague"]["loyalty"] = 75
	TurnEngine.end_xun(st_dom, data, false)
	_assert_eq(int(st_dom["officers"]["t_colleague"]["loyalty"]), 77, "Skill renzheng regenerated city officer loyalty +2/xun")

	_make_test_officer(st_dom, "t_qy", "cao-wei", "xuchang", "qiyuan", {"leadership": 60, "might": 50, "intellect": 70, "politics": 80, "charisma": 90})
	var qy_triggered := false
	for _i in range(24):
		# Set calendar right before April 1st xun (month 3, xun 2 -> next is month 4 xun 0)
		st_dom["month"] = 3
		st_dom["xun"] = 2
		st_dom["logs"] = []
		TurnEngine.end_xun(st_dom, data, false)
		for lg in st_dom["logs"]:
			if str(lg["text"]).contains("祈愿"):
				qy_triggered = true
				break
		if qy_triggered:
			break
	_assert_true(qy_triggered, "Skill qiyuan triggered bumper seasonal harvest bonus")

	# 13 & 14. faming (发明: half siege cost & +1 qty) & zaochuan (造船: half ship cost & +1 qty)
	var st_eq := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	# Clear existing officers in xuchang & plots so we test skill isolation cleanly
	for oid in st_eq["officers"].keys():
		if str(st_eq["officers"][oid]["location_id"]) == "xuchang":
			st_eq["officers"][oid]["location_id"] = "luoyang"
	var xc: Dictionary = st_eq["settlements"]["xuchang"]
	xc["gold"] = 5000
	st_eq["factions"]["cao-wei"]["ap"] = 120
	_make_test_officer(st_eq, "t_fm", "cao-wei", "xuchang", "faming", {"leadership": 60, "might": 50, "intellect": 85, "politics": 85, "charisma": 70})
	var ram_before := int(xc["equipment"]["ram"])
	var g_before := int(xc["gold"])
	_assert_true(bool(DomesticEngine.produce_equipment("xuchang", "ram", st_eq, data)["ok"]), "faming produced ram")
	_assert_eq(int(xc["equipment"]["ram"]) - ram_before, 2, "Skill faming yielded +2 siege units")
	_assert_eq(g_before - int(xc["gold"]), 400, "Skill faming halved siege cost to 400")

	_make_test_officer(st_eq, "t_zc", "cao-wei", "xuchang", "zaochuan", {"leadership": 60, "might": 50, "intellect": 80, "politics": 85, "charisma": 70})
	var ship_before := int(xc["equipment"]["ships"])
	var g2_before := int(xc["gold"])
	_assert_true(bool(DomesticEngine.produce_equipment("xuchang", "ships", st_eq, data)["ok"]), "zaochuan produced ships")
	_assert_eq(int(xc["equipment"]["ships"]) - ship_before, 3, "Skill zaochuan yielded +3 ships (base 2 + 1)")
	_assert_eq(g2_before - int(xc["gold"]), 400, "Skill zaochuan halved ship cost to 400")

# ---------------------------------------------------------------------------
# New v4.1.0 Test: All 5 newly wired techs (spear_2/3, halberd_2/3, bow_2)
# ---------------------------------------------------------------------------
func _test_new_5_techs(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	state["units"] = {}
	for q in range(38, 46):
		for r in range(28, 34):
			state["terrain"][r * HexMath.MAP_W + q] = "grass"

	_make_test_officer(state, "tk_a", "cao-wei", "xuchang", "", {"leadership": 80, "might": 80, "intellect": 70, "politics": 60, "charisma": 60})
	_make_test_officer(state, "tk_d", "sun-wu", "jianye", "", {"leadership": 80, "might": 80, "intellect": 70, "politics": 60, "charisma": 60})

	# 1. spear_2 (兵粮袭击: steal 18% enemy carried food)
	state["factions"]["cao-wei"]["unlocked_techs"] = ["spear_2"]
	var ua := _make_test_unit(state, "ua", "cao-wei", "tk_a", "spear", 40, 30, 6000, 100, 5000)
	var ud := _make_test_unit(state, "ud", "sun-wu", "tk_d", "spear", 41, 30, 10000, 100, 10000)
	var r_s2 := CombatEngine.execute_attack("ua", 41, 30, "", state, data)
	_assert_true(bool(r_s2["ok"]) and int(ud["food"]) == 8200 and int(ua["food"]) == 6800, "Tech spear_2 stole 18%% enemy food (1800)")

	# 2. spear_3 (奇袭: forest spear tactic boosts crit & avoids counterattack)
	state["terrain"][30 * HexMath.MAP_W + 40] = "forest"
	state["factions"]["cao-wei"]["unlocked_techs"] = ["spear_3"]
	var s3_crits := 0
	var s3_no_counter := true
	for _i in range(20):
		ua["acted"] = false
		ua["spirit"] = 100
		ua["troops"] = 6000
		ud["troops"] = 10000
		ud["q"] = 41
		ud["r"] = 30
		var r := CombatEngine.execute_attack("ua", 41, 30, "spear_thrust", state, data)
		if bool(r.get("crit", false)):
			s3_crits += 1
		if int(ua["troops"]) < 6000:
			s3_no_counter = false
	_assert_true(s3_crits >= 3 and s3_no_counter, "Tech spear_3 forest ambush crit (%d/20) with no counter" % s3_crits)
	state["terrain"][30 * HexMath.MAP_W + 40] = "grass"

	# 3 & 4. halberd_2 (矢盾: -30% vs bow) & halberd_3 (大盾: -25% vs all physical)
	state["factions"]["cao-wei"]["unlocked_techs"] = []
	state["factions"]["sun-wu"]["unlocked_techs"] = []
	ua["branch"] = "bow"
	ud["branch"] = "halberd"
	ua["q"] = 40
	ua["r"] = 30
	ud["q"] = 42
	ud["r"] = 30
	ua["acted"] = false
	ua["troops"] = 6000
	ud["troops"] = 10000
	var dmg_bow_base := int(CombatEngine.execute_attack("ua", 42, 30, "", state, data)["damage"])
	state["factions"]["sun-wu"]["unlocked_techs"] = ["halberd_2"]
	ua["acted"] = false
	ua["troops"] = 6000
	ud["troops"] = 10000
	var dmg_bow_h2 := int(CombatEngine.execute_attack("ua", 42, 30, "", state, data)["damage"])
	_assert_true(dmg_bow_h2 < int(round(float(dmg_bow_base) * 0.78)), "Tech halberd_2 reduced bow damage by ~30%% (%d vs %d)" % [dmg_bow_h2, dmg_bow_base])
	state["factions"]["sun-wu"]["unlocked_techs"] = ["halberd_2", "halberd_3"]
	ua["acted"] = false
	ua["troops"] = 6000
	ud["troops"] = 10000
	var dmg_bow_h23 := int(CombatEngine.execute_attack("ua", 42, 30, "", state, data)["damage"])
	_assert_true(dmg_bow_h23 < int(round(float(dmg_bow_h2) * 0.82)), "Tech halberd_3 further reduced physical damage by ~25%% (%d vs %d)" % [dmg_bow_h23, dmg_bow_h2])

	# 5. bow_2 (应射: ranged bow return-fire at 2-3 hexes)
	state["factions"]["sun-wu"]["unlocked_techs"] = ["bow_2"]
	ua["branch"] = "bow"
	ud["branch"] = "bow"
	ua["acted"] = false
	ua["troops"] = 6000
	ud["troops"] = 8000
	ud["status"] = ""
	var r_b2 := CombatEngine.execute_attack("ua", 42, 30, "", state, data)
	var rf_dmg := int(r_b2["events"][0].get("return_fire_dmg", 0)) if r_b2["events"].size() > 0 else 0
	_assert_true(rf_dmg > 0 and int(ua["troops"]) == 6000 - rf_dmg, "Tech bow_2 triggered ranged return-fire (%d dmg)" % rf_dmg)

# ---------------------------------------------------------------------------
# New v4.1.0 Test: Treasures equip/unequip & Building Passive Auras
# ---------------------------------------------------------------------------
func _test_treasures_and_building_auras(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	var oid := DomesticEngine._pick_idle_officer("xuchang", state)
	var might_before := SkillHooks.get_effective_stat(state["officers"][oid], "might", data)
	_assert_true(bool(DomesticEngine.equip_treasure(oid, "yitian", "cao-wei", state, data)["ok"]), "Equipped yitian treasure")
	var might_after := SkillHooks.get_effective_stat(state["officers"][oid], "might", data)
	_assert_true(might_after > might_before, "Equipped treasure boosted effective stat (%d -> %d)" % [might_before, might_after])
	_assert_true(not state["factions"]["cao-wei"]["treasury"].has("yitian"), "Treasure removed from vault on equip")
	_assert_true(bool(DomesticEngine.unequip_treasure(oid, state)["ok"]), "Unequipped treasure")
	_assert_true(state["factions"]["cao-wei"]["treasury"].has("yitian"), "Treasure returned to vault on unequip")

	# Building auras: workshop, shipyard, military_farm, diplomacy_hall, seal_hall, strategy_hall
	var xc: Dictionary = state["settlements"]["xuchang"]
	xc["gold"] = 10000
	xc["food"] = 20000
	xc["troops"] = 10000
	state["factions"]["cao-wei"]["ap"] = 120
	# Clear officers in xuchang so faming/zaochuan don't confound workshop/shipyard test
	for k_oid in state["officers"].keys():
		if str(state["officers"][k_oid]["location_id"]) == "xuchang":
			state["officers"][k_oid]["location_id"] = "luoyang"
	var pcs: Array = xc["plot_coords"]
	var pk_ws := HexMath.key(int(pcs[0][0]), int(pcs[0][1]))
	var pk_sy := HexMath.key(int(pcs[1][0]), int(pcs[1][1]))
	var pk_mf := HexMath.key(int(pcs[2][0]), int(pcs[2][1]))
	var pk_dh := HexMath.key(int(pcs[3][0]), int(pcs[3][1]))
	var pk_sh := HexMath.key(int(pcs[4][0]), int(pcs[4][1]))
	var pk_st := HexMath.key(int(pcs[5][0]), int(pcs[5][1]))
	for pair in [[pk_ws, "workshop"], [pk_sy, "shipyard"], [pk_mf, "military_farm"], [pk_dh, "diplomacy_hall"], [pk_sh, "seal_hall"], [pk_st, "strategy_hall"]]:
		state["plots"][pair[0]]["building"] = pair[1]
		state["plots"][pair[0]]["level"] = 1
		state["plots"][pair[0]]["build_xuns_left"] = 0

	var g0 := int(xc["gold"])
	DomesticEngine.produce_equipment("xuchang", "ram", state, data)
	_assert_eq(g0 - int(xc["gold"]), 400, "Building workshop halved siege gold cost")
	var sh0 := int(xc["equipment"]["ships"])
	var g1 := int(xc["gold"])
	DomesticEngine.produce_equipment("xuchang", "ships", state, data)
	_assert_eq(g1 - int(xc["gold"]), 400, "Building shipyard halved ship cost")
	_assert_eq(int(xc["equipment"]["ships"]) - sh0, 4, "Building shipyard yielded +4 ships (base 2 + 2)")

	# Diplomacy hall: +24 relation on improve & lowered truce threshold to 30
	var d := DiplomacyCorpsEngine.get_dip("cao-wei", "sun-wu", state)
	d["relation"] = 10
	DiplomacyCorpsEngine.improve_relation("cao-wei", "sun-wu", state)
	_assert_eq(int(d["relation"]), 34, "Building diplomacy_hall gave +24 relation (18+6)")
	_assert_true(bool(DiplomacyCorpsEngine.propose_truce("cao-wei", "sun-wu", state)["ok"]), "Building diplomacy_hall lowered truce threshold to 30")

	# Seal hall: captive ransom reduced to 300 gold
	var cap_oid := DomesticEngine._pick_idle_officer("jianye", state)
	state["officers"][cap_oid]["captured_by"] = "sun-wu"
	var gold_tot_before := 0
	for s_id in state["settlements"].keys():
		if state["settlements"][s_id]["owner"] == "cao-wei":
			gold_tot_before += int(state["settlements"][s_id]["gold"])
	_assert_true(bool(DiplomacyCorpsEngine.ransom_captive(cap_oid, "cao-wei", state)["ok"]), "Ransom with seal_hall succeeded")
	var gold_tot_after := 0
	for s_id in state["settlements"].keys():
		if state["settlements"][s_id]["owner"] == "cao-wei":
			gold_tot_after += int(state["settlements"][s_id]["gold"])
	_assert_eq(gold_tot_before - gold_tot_after, 300, "Building seal_hall lowered captive ransom to 300 gold")

	# Strategy hall aura check within 5 hexes
	_assert_true(StratagemFireEngine._has_strategy_hall_aura(int(xc["q"]), int(xc["r"]), "cao-wei", state), "Building strategy_hall aura active within 5 hexes")

	# Military farm halves garrison upkeep food
	var st_mf_yes := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	var st_mf_no := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	st_mf_yes["month"] = 2; st_mf_yes["xun"] = 1
	st_mf_no["month"] = 2; st_mf_no["xun"] = 1
	st_mf_yes["settlements"]["xuchang"]["troops"] = 20000
	st_mf_no["settlements"]["xuchang"]["troops"] = 20000
	st_mf_yes["settlements"]["xuchang"]["food"] = 10000
	st_mf_no["settlements"]["xuchang"]["food"] = 10000
	var p_mf_k := HexMath.key(int(st_mf_yes["settlements"]["xuchang"]["plot_coords"][0][0]), int(st_mf_yes["settlements"]["xuchang"]["plot_coords"][0][1]))
	st_mf_yes["plots"][p_mf_k]["building"] = "military_farm"
	st_mf_yes["plots"][p_mf_k]["build_xuns_left"] = 0
	st_mf_no["plots"][p_mf_k]["building"] = ""
	TurnEngine.end_xun(st_mf_yes, data, false)
	TurnEngine.end_xun(st_mf_no, data, false)
	_assert_true(int(st_mf_yes["settlements"]["xuchang"]["food"]) > int(st_mf_no["settlements"]["xuchang"]["food"]), "Building military_farm halved garrison food upkeep")

# ---------------------------------------------------------------------------
# New v4.1.0 Test: Low public order bandit spawning & poison terrain attrition
# ---------------------------------------------------------------------------
func _test_bandits_and_poison(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	state["settlements"]["xuchang"]["public_order"] = 20
	var spawned_bandit := false
	for _i in range(25):
		state["settlements"]["xuchang"]["public_order"] = 20
		TurnEngine.end_xun(state, data, false)
		for uid in state["units"].keys():
			if str(state["units"][uid]["faction"]) == "bandit":
				spawned_bandit = true
				break
		if spawned_bandit:
			break
	_assert_true(spawned_bandit, "Low public order (<40) spawned bandit unit")

	# Poison terrain attrition vs tapo immunity
	state["units"] = {}
	state["terrain"][30 * HexMath.MAP_W + 40] = "poison"
	state["terrain"][30 * HexMath.MAP_W + 41] = "poison"
	_make_test_officer(state, "p_norm", "cao-wei", "xuchang", "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	_make_test_officer(state, "p_tapo", "cao-wei", "xuchang", "tapo", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	var u_norm := _make_test_unit(state, "u_pnorm", "cao-wei", "p_norm", "spear", 40, 30, 5000, 100, 20000)
	var u_tapo := _make_test_unit(state, "u_ptapo", "cao-wei", "p_tapo", "spear", 41, 30, 5000, 100, 20000)
	TurnEngine.end_xun(state, data, false)
	_assert_true(int(u_norm["troops"]) < 5000, "Poison spring caused xun troop attrition")
	_assert_eq(int(u_tapo["troops"]), 5000, "Skill tapo prevented poison spring attrition")

# ---------------------------------------------------------------------------
# New v4.1.0 Test: Truce / Demand Surrender / Request Reinforcements
# ---------------------------------------------------------------------------
func _test_diplomacy_extended(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	state["factions"]["cao-wei"]["ap"] = 120

	# Truce (requires relation >= 40)
	var d_wu := DiplomacyCorpsEngine.get_dip("cao-wei", "sun-wu", state)
	d_wu["relation"] = 45
	_assert_true(bool(DiplomacyCorpsEngine.propose_truce("cao-wei", "sun-wu", state)["ok"]), "Propose truce succeeded")
	_assert_eq(int(d_wu["truce_xuns"]), 54, "Truce set for 18 months (54 xuns)")
	_assert_true(Pathfinder._is_allied("cao-wei", "sun-wu", state), "Truced faction treated as non-hostile")

	# Request reinforcements (requires alliance)
	DiplomacyCorpsEngine.set_alliance("cao-wei", "sun-wu", 24, state)
	var first_city := ""
	for sid in state["settlements"].keys():
		if state["settlements"][sid]["owner"] == "cao-wei" and state["settlements"][sid]["kind"] == "city":
			first_city = sid
			break
	var g_before := int(state["settlements"][first_city]["gold"])
	var f_before := int(state["settlements"][first_city]["food"])
	_assert_true(bool(DiplomacyCorpsEngine.request_reinforcements("cao-wei", "sun-wu", state)["ok"]), "Request reinforcements succeeded")
	_assert_eq(int(state["settlements"][first_city]["gold"]) - g_before, 1500, "Reinforcements granted +1500 gold")
	_assert_eq(int(state["settlements"][first_city]["food"]) - f_before, 4000, "Reinforcements granted +4000 food")

	# Demand surrender (target <= 2 cities, attacker troops >= 2.5x, relation >= 25)
	var target_fac := "shu-han"
	# Ensure shu-han has <= 2 cities and modest troops while cao-wei has overwhelming force
	var shu_cities := 0
	for sid in state["settlements"].keys():
		var s: Dictionary = state["settlements"][sid]
		if str(s["owner"]) == target_fac and str(s["kind"]) == "city":
			shu_cities += 1
			if shu_cities > 1:
				s["owner"] = "cao-wei"
			else:
				s["troops"] = 3000
	state["settlements"][first_city]["troops"] = 80000
	DiplomacyCorpsEngine.get_dip("cao-wei", target_fac, state)["relation"] = 30
	_assert_true(bool(DiplomacyCorpsEngine.demand_surrender("cao-wei", target_fac, state)["ok"]), "Demand surrender succeeded")
	_assert_true(not bool(state["factions"][target_fac]["active"]), "Surrendered faction deactivated")
	var remaining_shu := 0
	for sid in state["settlements"].keys():
		if str(state["settlements"][sid]["owner"]) == target_fac:
			remaining_shu += 1
	_assert_eq(remaining_shu, 0, "All surrendered settlements absorbed by victor")

# ---------------------------------------------------------------------------
# New v4.1.0 Test: Corps 2-4 AI (supply/attack) & Tactical AI (facilities/stratagems)
# ---------------------------------------------------------------------------
func _test_corps_ai_and_tactical_ai(data: Dictionary) -> void:
	# Corps 2 "supply" dispatches transport convoy to Corps 1 frontline city (may even deliver on same turn if close!)
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	state["units"] = {}
	state["logs"] = []
	state["settlements"]["luoyang"]["gold"] = 5000
	state["settlements"]["luoyang"]["food"] = 30000
	state["settlements"]["luoyang"]["troops"] = 18000
	DiplomacyCorpsEngine.create_corps(2, "cao-wei", "supply", "", ["luoyang"], state)
	AIController.run_all_factions(state, data)
	var dispatched_transport := false
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if str(u["faction"]) == "cao-wei" and str(u["branch"]) == "transport":
			dispatched_transport = true
			break
	if not dispatched_transport:
		for lg in state["logs"]:
			if str(lg["text"]).contains("派出输送队前往"):
				dispatched_transport = true
				break
	_assert_true(dispatched_transport, "Corps 2 'supply' AI dispatched transport convoy")

	# Corps 3 "attack" launches attack wave toward target
	state["settlements"]["ye"]["troops"] = 20000
	state["settlements"]["ye"]["food"] = 25000
	state["factions"]["cao-wei"]["ap"] = 120
	DiplomacyCorpsEngine.create_corps(3, "cao-wei", "attack", "jianye", ["ye"], state)
	AIController.run_all_factions(state, data)
	var launched_corps3 := false
	for uid in state["units"].keys():
		var u: Dictionary = state["units"][uid]
		if str(u["faction"]) == "cao-wei" and str(u["home_settlement_id"]) == "ye" and str(u["branch"]) != "transport":
			launched_corps3 = true
			break
	_assert_true(launched_corps3, "Corps 3 'attack' AI launched offensive unit")

	# High-int AI detonates fire orb next to enemy
	var st_ai := GameStateBuilder.new_campaign("red-cliffs-208", "sun-wu", "standard", data)
	st_ai["units"] = {}
	st_ai["facilities"] = {}
	st_ai["fires"] = {}
	for q in range(38, 46):
		for r in range(28, 34):
			st_ai["terrain"][r * HexMath.MAP_W + q] = "grass"
	_make_test_officer(st_ai, "ai_wiz", "cao-wei", "xuchang", "huoshen", {"leadership": 80, "might": 60, "intellect": 95, "politics": 80, "charisma": 80})
	_make_test_officer(st_ai, "pl_foe", "sun-wu", "jianye", "", {"leadership": 70, "might": 70, "intellect": 50, "politics": 60, "charisma": 60})
	var u_wiz := _make_test_unit(st_ai, "u_wiz", "cao-wei", "ai_wiz", "spear", 40, 30, 6000, 100, 10000, 500)
	_make_test_unit(st_ai, "u_plf", "sun-wu", "pl_foe", "spear", 43, 30, 6000, 100, 10000, 0)
	st_ai["facilities"][HexMath.key(42, 30)] = {"kind": "fire_orb", "owner": "cao-wei", "q": 42, "r": 30, "hp": 100, "max_hp": 100}
	AIController._ai_step_unit(u_wiz, st_ai, data)
	_assert_true(not st_ai["facilities"].has(HexMath.key(42, 30)) and st_ai["fires"].size() > 0, "High-int AI detonated enemy-adjacent fire orb")

	# AI builds field facility when carrying gold >= 200 at range 2-3 from enemy
	st_ai["units"] = {}
	st_ai["facilities"] = {}
	st_ai["fires"] = {}
	_make_test_officer(st_ai, "ai_eng", "cao-wei", "xuchang", "", {"leadership": 75, "might": 75, "intellect": 60, "politics": 60, "charisma": 60})
	var u_eng := _make_test_unit(st_ai, "u_eng", "cao-wei", "ai_eng", "spear", 40, 30, 6000, 100, 10000, 600)
	_make_test_unit(st_ai, "u_plf2", "sun-wu", "pl_foe", "spear", 43, 30, 6000, 100, 10000, 0)
	# Block direct advance by setting terrain around 41,30 so dist remains 2-3
	var built_fac := false
	for _i in range(25):
		u_eng["q"] = 40
		u_eng["r"] = 30
		u_eng["moved"] = true
		u_eng["acted"] = false
		u_eng["gold"] = 600
		AIController._ai_step_unit(u_eng, st_ai, data)
		if st_ai["facilities"].size() > 0:
			built_fac = true
			break
	_assert_true(built_fac, "Field AI constructed military facility with carried gold")

# ---------------------------------------------------------------------------
# New v4.1.0 Test: Pending Achievements Emission & SaveManager Hall of Fame
# ---------------------------------------------------------------------------
func _test_achievements_and_hof(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	# Merge master (Lv.3)
	var s: Dictionary = state["settlements"]["xuchang"]
	var p0k := HexMath.key(int(s["plot_coords"][0][0]), int(s["plot_coords"][0][1]))
	var adj1 := ""
	var adj2 := ""
	var p0: Dictionary = state["plots"][p0k]
	for nb in HexMath.neighbors(int(p0["q"]), int(p0["r"])):
		var nk := HexMath.key(nb.x, nb.y)
		if state["plots"].has(nk) and str(state["plots"][nk]["settlement_id"]) == "xuchang":
			if adj1 == "": adj1 = nk
			elif adj2 == "": adj2 = nk
	state["plots"][p0k]["building"] = ""
	state["plots"][p0k]["level"] = 0
	if adj1 != "" and adj2 != "":
		state["plots"][adj1]["building"] = "market"; state["plots"][adj1]["level"] = 1; state["plots"][adj1]["build_xuns_left"] = 0
		state["plots"][adj2]["building"] = "market"; state["plots"][adj2]["level"] = 1; state["plots"][adj2]["build_xuns_left"] = 0
		DomesticEngine.build_or_merge(p0k, "market", [adj1, adj2], state, data, true)
		_assert_true(state["pending_achievements"].has("merge_master"), "Achievement emitted: merge_master")

	# Treasure lord
	var oid := DomesticEngine._pick_idle_officer("xuchang", state)
	DomesticEngine.equip_treasure(oid, "yitian", "cao-wei", state, data)
	_assert_true(state["pending_achievements"].has("treasure_lord"), "Achievement emitted: treasure_lord")

	# Corps lord
	DiplomacyCorpsEngine.create_corps(2, "cao-wei", "develop", "", ["luoyang"], state)
	_assert_true(state["pending_achievements"].has("corps_lord"), "Achievement emitted: corps_lord")

	# Inferno
	StratagemFireEngine.detonate_fire_orb(40, 30, "cao-wei", state, data)
	_assert_true(state["pending_achievements"].has("inferno"), "Achievement emitted: inferno")

	# SaveManager unlock & hall of fame persistence
	var sm := SaveManagerScript.new()
	var tmp_dir := ProjectSettings.globalize_path("res://saves_ach_tmp")
	sm.init_saves_dir(tmp_dir)
	_assert_true(sm.unlock_achievement("merge_master"), "SaveManager unlocked achievement first time")
	_assert_true(not sm.unlock_achievement("merge_master"), "SaveManager deduplicated already unlocked achievement")
	sm.record_hall_of_fame({"scenario_name": "测试剧本", "faction_name": "曹操", "year": 215, "turns": 36, "outcome": "一统天下"})
	var store := sm.load_achievements()
	_assert_true(store["unlocked"].has("merge_master"), "Unlocked achievement persisted")
	_assert_eq(store["hall_of_fame"].size(), 1, "Hall of Fame record persisted")
	DirAccess.remove_absolute(tmp_dir.path_join("achievements.json"))
	DirAccess.remove_absolute(tmp_dir)
	sm.free()

func _test_forecast_and_waypoints(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	state["units"] = {}
	_make_test_officer(state, "fc_atk", "cao-wei", "xuchang", "", {"leadership": 88, "might": 92, "intellect": 70, "politics": 60, "charisma": 70})
	_make_test_officer(state, "fc_def", "sun-wu", "jianye", "", {"leadership": 72, "might": 68, "intellect": 70, "politics": 60, "charisma": 60})
	var u_a := _make_test_unit(state, "fc_ua", "cao-wei", "fc_atk", "spear", 40, 30, 8000, 100, 10000, 0)
	var u_d := _make_test_unit(state, "fc_ud", "sun-wu", "fc_def", "cavalry", 41, 30, 6000, 100, 10000, 0)
	var u_ally := _make_test_unit(state, "fc_ually", "cao-wei", "fc_atk", "bow", 39, 30, 5000, 100, 10000, 0)

	# Unit preview (no side effects)
	var pv_unit := CombatEngine.preview_attack("fc_ua", 41, 30, "spear_thrust", state, data)
	_assert_true(bool(pv_unit.get("valid", false)), "preview_attack valid on adjacent enemy unit")
	_assert_eq(str(pv_unit.get("target_kind", "")), "unit", "preview_attack target_kind == unit")
	_assert_true(int(pv_unit.get("est_damage", 0)) > 0, "preview_attack est_damage > 0")
	_assert_true(str(pv_unit.get("counter_label", "")).contains("克"), "preview_attack shows spear vs cavalry counter label")
	_assert_eq(int(u_a["spirit"]), 100, "preview_attack did not consume attacker spirit")
	_assert_eq(int(u_d["troops"]), 6000, "preview_attack did not mutate defender troops")
	_assert_true(not bool(u_a["acted"]), "preview_attack did not mark attacker acted")

	# Ally preview invalid
	var pv_ally := CombatEngine.preview_attack("fc_ua", 39, 30, "", state, data)
	_assert_true(not bool(pv_ally.get("valid", false)), "preview_attack invalid on ally unit")
	state["units"].erase("fc_ually")

	# Settlement preview
	var foe_sid := ""
	for sid in state["settlements"].keys():
		if str(state["settlements"][sid]["owner"]) == "sun-wu":
			foe_sid = sid
			break
	if foe_sid != "":
		var fs: Dictionary = state["settlements"][foe_sid]
		var pv_city := CombatEngine.preview_attack("fc_ua", int(fs["q"]), int(fs["r"]), "", state, data)
		_assert_true(bool(pv_city.get("valid", false)), "preview_attack valid on enemy settlement")
		_assert_eq(str(pv_city.get("target_kind", "")), "settlement", "preview_attack target_kind == settlement")
		_assert_true(int(pv_city.get("est_dur_damage", 0)) > 0, "preview_attack est_dur_damage > 0")
		_assert_eq(int(fs["durability"]), int(state["settlements"][foe_sid]["durability"]), "preview_attack did not mutate city durability")

	# Waypoint clear & invalid bounds
	var bad_wp := CombatEngine.set_waypoint("fc_ua", -5, -5, state)
	_assert_true(not bool(bad_wp.get("ok", false)), "set_waypoint rejects out-of-bounds hex")
	var ok_wp := CombatEngine.set_waypoint("fc_ua", 44, 30, state)
	_assert_true(bool(ok_wp.get("ok", false)), "set_waypoint accepted valid target")
	_assert_true(u_a.has("waypoint"), "waypoint stored on unit")
	CombatEngine.clear_waypoint("fc_ua", state)
	_assert_true(not u_a.has("waypoint"), "clear_waypoint removed waypoint")

	# Waypoint multi-xun advance (clear enemy far away so unit marches)
	state["units"].erase("fc_ud")
	state["terrain"][30 * HexMath.MAP_W + 41] = "plain"
	state["terrain"][30 * HexMath.MAP_W + 42] = "plain"
	state["terrain"][30 * HexMath.MAP_W + 43] = "plain"
	state["terrain"][30 * HexMath.MAP_W + 44] = "plain"
	state["terrain"][30 * HexMath.MAP_W + 45] = "plain"
	var start_q := int(u_a["q"])
	var start_r := int(u_a["r"])
	var start_dist := HexMath.distance(start_q, start_r, 45, 30)
	CombatEngine.set_waypoint("fc_ua", 45, 30, state)
	TurnEngine.end_xun(state, data, false)
	if state["units"].has("fc_ua"):
		var after_dist := HexMath.distance(int(u_a["q"]), int(u_a["r"]), 45, 30)
		_assert_true(after_dist < start_dist, "Waypoint unit marched closer on end_xun (%d < %d)" % [after_dist, start_dist])
	else:
		_assert_true(false, "Waypoint unit disappeared unexpectedly on end_xun")

	# Waypoint halts when enemy is within 2 hexes
	u_a["q"] = 40
	u_a["r"] = 30
	_make_test_unit(state, "fc_near_foe", "sun-wu", "fc_def", "spear", 42, 30, 5000, 100, 10000, 0)
	CombatEngine.set_waypoint("fc_ua", 48, 30, state)
	TurnEngine.end_xun(state, data, false)
	if state["units"].has("fc_ua"):
		_assert_true(not u_a.has("waypoint"), "Waypoint auto-cleared when enemy is within 2 hexes")

	# Verify no_lifespan scenario defaults and toggle
	_assert_true(not bool(state.get("no_lifespan", true)), "red-cliffs-208 defaults no_lifespan == false")
	var st_251 := GameStateBuilder.new_campaign("gathering-of-heroes-251", "cao-wei", "standard", data)
	_assert_true(bool(st_251.get("no_lifespan", false)), "gathering-of-heroes-251 defaults no_lifespan == true")
	state["no_lifespan"] = true
	_assert_true(bool(state["no_lifespan"]), "no_lifespan override can be toggled on campaign state")

# ---------------------------------------------------------------------------
# New v4.3.0 Test: AdvisorEngine, Employ, Captive Disposal, City Plots, Bonds
# ---------------------------------------------------------------------------
func _test_v43_advisor_employ_plots_bonds(data: Dictionary) -> void:
	var state: Dictionary = GameStateBuilder.new_campaign("red-cliffs-208", "shu-han", "standard", data)
	_assert_true(state["factions"]["shu-han"].has("advisor_id"), "new_campaign initialized advisor_id")
	var default_adv: Dictionary = AdvisorEngine.get_advisor("shu-han", state, data)
	_assert_true(not default_adv.is_empty(), "Default Shu Han advisor auto-assigned")
	_assert_eq(str(state["factions"]["shu-han"]["advisor_id"]), str(default_adv["id"]), "Default advisor_id matches get_advisor")
	_assert_true(SkillHooks.get_effective_stat(default_adv, "intellect", data) >= 70, "Default advisor has intellect >= 70")

	var ch_state: Dictionary = GameStateBuilder.new_challenge("ch-chibi", data)
	_assert_true(ch_state["factions"]["sun-wu"].has("advisor_id"), "new_challenge initialized advisor_id")
	var ch_adv: Dictionary = AdvisorEngine.get_advisor("sun-wu", ch_state, data)
	_assert_true(not ch_adv.is_empty(), "Challenge player faction has valid advisor")

	# Appoint validation
	_make_test_officer(state, "v43_sage", "shu-han", "jiangling", "", {"leadership": 70, "might": 50, "intellect": 100, "politics": 90, "charisma": 85})
	_make_test_officer(state, "v43_mid", "shu-han", "jiangling", "", {"leadership": 70, "might": 70, "intellect": 80, "politics": 70, "charisma": 70})
	_make_test_officer(state, "v43_low", "shu-han", "jiangling", "", {"leadership": 70, "might": 90, "intellect": 55, "politics": 40, "charisma": 60})
	_make_test_officer(state, "v43_foe_int", "cao-wei", "xuchang", "", {"leadership": 70, "might": 50, "intellect": 95, "politics": 80, "charisma": 70})

	var ap_low: Dictionary = AdvisorEngine.appoint_advisor("shu-han", "v43_low", state, data)
	_assert_true(not bool(ap_low["ok"]), "appoint_advisor rejects intellect < 70")
	var ap_foe: Dictionary = AdvisorEngine.appoint_advisor("shu-han", "v43_foe_int", state, data)
	_assert_true(not bool(ap_foe["ok"]), "appoint_advisor rejects enemy officer")
	var ap_sage: Dictionary = AdvisorEngine.appoint_advisor("shu-han", "v43_sage", state, data)
	_assert_true(bool(ap_sage["ok"]), "appoint_advisor accepts intellect 100 officer")
	_assert_eq(str(state["factions"]["shu-han"]["advisor_id"]), "v43_sage", "advisor_id updated after appoint")

	# advise_rate: 100-int accuracy=1.0 & 4 tiers
	var ad_hi: Dictionary = AdvisorEngine.advise_rate("shu-han", 0.90, "登庸", state, data)
	_assert_eq(float(ad_hi["accuracy"]), 1.0, "100-int advisor gives 1.0 accuracy")
	_assert_eq(int(ad_hi["est_pct"]), 90, "est_pct == 90")
	_assert_true(bool(ad_hi["predicted_success"]), "0.90 predicted_success true")
	_assert_true(str(ad_hi["quote"]).contains("必成"), "0.90 quote uses tier-1 wording")
	var ad_m1: Dictionary = AdvisorEngine.advise_rate("shu-han", 0.65, "流言", state, data)
	_assert_true(str(ad_m1["quote"]).contains("颇有胜算"), "0.65 quote uses tier-2 wording")
	var ad_m2: Dictionary = AdvisorEngine.advise_rate("shu-han", 0.45, "离间", state, data)
	_assert_true(str(ad_m2["quote"]).contains("参半") and str(ad_m2["quote"]).contains("三思"), "0.45 quote uses tier-3 wording")
	var ad_lo: Dictionary = AdvisorEngine.advise_rate("shu-han", 0.20, "挖角", state, data)
	_assert_true(not bool(ad_lo["predicted_success"]) and str(ad_lo["quote"]).contains("时机未至"), "0.20 quote uses tier-4 wording")

	# Lower-int advisor accuracy formula & fallback when captured
	AdvisorEngine.appoint_advisor("shu-han", "v43_mid", state, data)
	var ad_mid: Dictionary = AdvisorEngine.advise_rate("shu-han", 0.70, "试探", state, data)
	_assert_true(absf(float(ad_mid["accuracy"]) - 0.82) < 0.001, "80-int advisor accuracy == 0.82")
	state["officers"]["v43_mid"]["captured_by"] = "cao-wei"
	var fb_adv: Dictionary = AdvisorEngine.get_advisor("shu-han", state, data)
	_assert_true(not fb_adv.is_empty() and str(fb_adv["id"]) != "v43_mid" and SkillHooks.get_effective_stat(fb_adv, "intellect", data) >= 100, "get_advisor auto-falls back to highest-int valid advisor when designated advisor captured")
	state["officers"]["v43_mid"]["captured_by"] = ""

	# No-advisor response (use bandit faction which has no officers)
	var ad_none: Dictionary = AdvisorEngine.advise_rate("bandit", 0.50, "劫掠", state, data)
	_assert_eq(str(ad_none["advisor_name"]), "无军师", "No-advisor returns 无军师")
	_assert_eq(str(ad_none["quote"]), "当前尚未任命军师（需智力≥70武将）。", "No-advisor quote matches contract")

	# Employ rate modifiers & DomesticEngine.employ_officer
	var test_city: String = ""
	for sid in state["settlements"].keys():
		if str(state["settlements"][sid]["owner"]) == "shu-han" and str(state["settlements"][sid]["kind"]) == "city":
			test_city = str(sid)
			break
	_assert_true(test_city != "", "Found Shu Han city for employ test")
	state["settlements"][test_city]["gold"] = 5000
	state["factions"]["shu-han"]["ap"] = 120
	for p_coord in state["settlements"][test_city]["plot_coords"]:
		var pk_clr: String = HexMath.key(int(p_coord[0]), int(p_coord[1]))
		if state["plots"].has(pk_clr):
			state["plots"][pk_clr]["building"] = ""
			state["plots"][pk_clr]["level"] = 0
			state["plots"][pk_clr]["build_xuns_left"] = 0

	_make_test_officer(state, "v43_free", "", "", "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	state["officers"]["v43_free"]["affinity_value"] = int(state["factions"]["shu-han"]["affinity_value"])
	var r_free_base: float = AdvisorEngine.calc_employ_rate(test_city, "v43_free", state, data)
	_assert_true(r_free_base >= 0.68 and r_free_base <= 0.98, "Unaffiliated employ rate valid (%f)" % r_free_base)

	var first_pk: String = HexMath.key(int(state["settlements"][test_city]["plot_coords"][0][0]), int(state["settlements"][test_city]["plot_coords"][0][1]))
	state["plots"][first_pk]["building"] = "seal_hall"
	state["plots"][first_pk]["level"] = 1
	state["plots"][first_pk]["build_xuns_left"] = 0
	var r_free_seal: float = AdvisorEngine.calc_employ_rate(test_city, "v43_free", state, data)
	_assert_true(r_free_seal > r_free_base, "seal_hall boosts employ rate (%f > %f)" % [r_free_seal, r_free_base])

	# Like/sworn bond (+0.22) vs dislike (-0.30)
	_make_test_officer(state, "v43_enemy_loy", "cao-wei", "xuchang", "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	state["officers"]["v43_enemy_loy"]["loyalty"] = 70
	state["officers"]["v43_enemy_loy"]["affinity_value"] = int(state["factions"]["shu-han"]["affinity_value"]) + 30
	state["plots"][first_pk]["building"] = ""
	var r_en_base: float = AdvisorEngine.calc_employ_rate(test_city, "v43_enemy_loy", state, data)
	state["officers"]["v43_enemy_loy"]["liked_ids"] = ["v43_sage"]
	var r_en_like: float = AdvisorEngine.calc_employ_rate(test_city, "v43_enemy_loy", state, data)
	_assert_true(r_en_like > r_en_base + 0.15, "Liked bond increases employ rate (%f vs %f)" % [r_en_like, r_en_base])
	state["officers"]["v43_enemy_loy"]["liked_ids"] = []
	state["officers"]["v43_enemy_loy"]["disliked_ids"] = ["v43_sage"]
	var r_en_dislike: float = AdvisorEngine.calc_employ_rate(test_city, "v43_enemy_loy", state, data)
	_assert_true(r_en_dislike < r_en_base - 0.15, "Disliked bond decreases employ rate (%f vs %f)" % [r_en_dislike, r_en_base])
	state["officers"]["v43_enemy_loy"]["disliked_ids"] = []

	# Reject enemy with loyalty >= 90
	state["officers"]["v43_enemy_loy"]["loyalty"] = 95
	var emp_hi: Dictionary = DomesticEngine.employ_officer(test_city, "v43_enemy_loy", state, data)
	_assert_true(not bool(emp_hi["ok"]), "employ_officer rejects enemy with loyalty >= 90")

	# Employ unaffiliated until success (retry with free gold/ap)
	var gold_pre: int = int(state["settlements"][test_city]["gold"])
	var ap_pre: int = int(state["factions"]["shu-han"]["ap"])
	state["officers"]["v43_free"]["liked_ids"] = ["v43_sage"]
	var emp_free_ok: bool = false
	for _i in range(12):
		var res_ef: Dictionary = DomesticEngine.employ_officer(test_city, "v43_free", state, data)
		_assert_true(bool(res_ef["ok"]), "employ_officer unaffiliated call ok")
		if _i == 0:
			_assert_eq(gold_pre - int(state["settlements"][test_city]["gold"]), 100, "employ_officer spent 100 gold")
			_assert_eq(ap_pre - int(state["factions"]["shu-han"]["ap"]), 20, "employ_officer spent 20 AP")
		if bool(res_ef["success"]):
			emp_free_ok = true
			break
		state["settlements"][test_city]["gold"] = 5000
		state["factions"]["shu-han"]["ap"] = 120
	_assert_true(emp_free_ok, "Unaffiliated officer employed successfully")
	_assert_eq(str(state["officers"]["v43_free"]["faction"]), "shu-han", "Employed officer joined shu-han")
	_assert_eq(str(state["officers"]["v43_free"]["location_id"]), test_city, "Employed officer stationed in test_city")
	_assert_eq(int(state["officers"]["v43_free"]["loyalty"]), 88, "Employed officer loyalty set to 88")

	# Employ captive
	_make_test_officer(state, "v43_cap1", "cao-wei", "xuchang", "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	state["officers"]["v43_cap1"]["captured_by"] = "shu-han"
	state["officers"]["v43_cap1"]["liked_ids"] = ["v43_sage"]
	state["settlements"][test_city]["gold"] = 5000
	state["factions"]["shu-han"]["ap"] = 120
	var emp_cap_ok: bool = false
	for _i in range(12):
		var res_ec: Dictionary = DomesticEngine.employ_officer(test_city, "v43_cap1", state, data)
		if bool(res_ec["success"]):
			emp_cap_ok = true
			break
		state["settlements"][test_city]["gold"] = 5000
		state["factions"]["shu-han"]["ap"] = 120
	_assert_true(emp_cap_ok and str(state["officers"]["v43_cap1"]["captured_by"]) == "" and str(state["officers"]["v43_cap1"]["faction"]) == "shu-han", "Captive employed and cleared captured_by")

	# Dispose captive: release & execute
	var d_shu_wei: Dictionary = DiplomacyCorpsEngine.get_dip("shu-han", "cao-wei", state)
	d_shu_wei["relation"] = 50
	_make_test_officer(state, "v43_cap_rel", "cao-wei", test_city, "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	state["officers"]["v43_cap_rel"]["captured_by"] = "shu-han"
	var bad_rel: Dictionary = DomesticEngine.dispose_captive("v43_cap_rel", "release", "sun-wu", state)
	_assert_true(not bool(bad_rel["ok"]), "dispose_captive rejects wrong captor faction")
	var rel_res: Dictionary = DomesticEngine.dispose_captive("v43_cap_rel", "release", "shu-han", state)
	_assert_true(bool(rel_res["ok"]), "dispose_captive release succeeded")
	_assert_eq(str(state["officers"]["v43_cap_rel"]["captured_by"]), "", "Released captive cleared captured_by")
	_assert_eq(str(state["settlements"][str(state["officers"]["v43_cap_rel"]["location_id"])]["owner"]), "cao-wei", "Released captive returned to cao-wei city")
	_assert_eq(int(d_shu_wei["relation"]), 62, "Release boosted relation +12")

	_make_test_officer(state, "v43_cap_ex", "cao-wei", test_city, "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	state["officers"]["v43_cap_ex"]["captured_by"] = "shu-han"
	var ex_res: Dictionary = DomesticEngine.dispose_captive("v43_cap_ex", "execute", "shu-han", state)
	_assert_true(bool(ex_res["ok"]), "dispose_captive execute succeeded")
	_assert_true(not bool(state["officers"]["v43_cap_ex"]["alive"]), "Executed captive marked alive=false")
	_assert_eq(int(d_shu_wei["relation"]), 37, "Execute reduced relation -25")

	# City plots: calc_city_plot_rate & rumor / drive_tiger / two_tigers
	state["officers"]["v43_sage"]["location_id"] = test_city
	var tgt_city: String = "xuchang"
	var pr_base: float = AdvisorEngine.calc_city_plot_rate(test_city, tgt_city, "rumor", state, data)
	state["plots"][first_pk]["building"] = "strategy_hall"
	state["plots"][first_pk]["level"] = 1
	state["plots"][first_pk]["build_xuns_left"] = 0
	var pr_sh: float = AdvisorEngine.calc_city_plot_rate(test_city, tgt_city, "rumor", state, data)
	_assert_true(pr_sh > pr_base, "strategy_hall boosts city plot rate (%f > %f)" % [pr_sh, pr_base])

	# Rumor
	_make_test_officer(state, "v43_tgt_off", "cao-wei", tgt_city, "", {"leadership": 70, "might": 70, "intellect": 40, "politics": 50, "charisma": 50})
	state["officers"]["v43_tgt_off"]["loyalty"] = 90
	state["settlements"][tgt_city]["public_order"] = 80
	state["settlements"][tgt_city]["troops"] = 10000
	state["settlements"][tgt_city]["spirit"] = 80
	var rumor_hit: bool = false
	for _i in range(15):
		state["settlements"][test_city]["gold"] = 5000
		state["factions"]["shu-han"]["ap"] = 120
		var r_rum: Dictionary = DomesticEngine.city_plot(test_city, tgt_city, "rumor", "", state, data)
		_assert_true(bool(r_rum["ok"]), "city_plot rumor call ok")
		if bool(r_rum["success"]):
			rumor_hit = true
			break
	_assert_true(rumor_hit, "city_plot rumor succeeded")
	_assert_eq(int(state["settlements"][tgt_city]["public_order"]), 62, "rumor reduced target public_order by 18")
	_assert_eq(int(state["officers"]["v43_tgt_off"]["loyalty"]), 80, "rumor reduced stationed officer loyalty by 10")

	# Drive tiger
	state["officers"]["v43_tgt_off"]["loyalty"] = 90
	state["settlements"][tgt_city]["troops"] = 10000
	state["settlements"][tgt_city]["spirit"] = 80
	var dt_hit: bool = false
	for _i in range(15):
		state["settlements"][test_city]["gold"] = 5000
		state["factions"]["shu-han"]["ap"] = 120
		var r_dt: Dictionary = DomesticEngine.city_plot(test_city, tgt_city, "drive_tiger", "", state, data)
		if bool(r_dt["success"]):
			dt_hit = true
			break
	_assert_true(dt_hit, "city_plot drive_tiger succeeded")
	_assert_eq(int(state["officers"]["v43_tgt_off"]["loyalty"]), 74, "drive_tiger reduced stationed officer loyalty by 16")
	_assert_eq(int(state["settlements"][tgt_city]["troops"]), 9000, "drive_tiger reduced target troops by 10%")
	_assert_eq(int(state["settlements"][tgt_city]["spirit"]), 68, "drive_tiger reduced target spirit by 12")

	# Two tigers
	var d_wei_wu: Dictionary = DiplomacyCorpsEngine.get_dip("cao-wei", "sun-wu", state)
	d_wei_wu["relation"] = 60
	d_wei_wu["truce_xuns"] = 30
	var tt_hit: bool = false
	for _i in range(15):
		state["settlements"][test_city]["gold"] = 5000
		state["factions"]["shu-han"]["ap"] = 120
		var r_tt: Dictionary = DomesticEngine.city_plot(test_city, tgt_city, "two_tigers", "sun-wu", state, data)
		if bool(r_tt["success"]):
			tt_hit = true
			break
	_assert_true(tt_hit, "city_plot two_tigers succeeded")
	_assert_eq(int(d_wei_wu["relation"]), 35, "two_tigers reduced relation between third parties by 25")
	_assert_eq(int(d_wei_wu["truce_xuns"]), 0, "two_tigers broke truce between third parties")

	# Form sworn bond & marriage
	_make_test_officer(state, "v43_b1", "shu-han", test_city, "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	_make_test_officer(state, "v43_b2", "shu-han", test_city, "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	_make_test_officer(state, "v43_b3", "shu-han", test_city, "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	_make_test_officer(state, "v43_far", "shu-han", "chengdu", "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	state["officers"]["v43_b1"]["loyalty"] = 70
	state["officers"]["v43_b2"]["loyalty"] = 70
	state["officers"]["v43_b3"]["loyalty"] = 70
	state["factions"]["shu-han"]["ap"] = 100
	var bad_bond: Dictionary = DomesticEngine.form_sworn_bond("v43_b1", "v43_far", "sworn", state)
	_assert_true(not bool(bad_bond["ok"]), "form_sworn_bond rejects officers in different cities")

	var sw_res: Dictionary = DomesticEngine.form_sworn_bond("v43_b1", "v43_b2", "sworn", state)
	_assert_true(bool(sw_res["ok"]), "form_sworn_bond sworn succeeded")
	_assert_eq(str(state["officers"]["v43_b1"]["sworn_group_id"]), "sworn_v43_b1", "sworn created sworn_v43_b1 group")
	_assert_eq(str(state["officers"]["v43_b2"]["sworn_group_id"]), "sworn_v43_b1", "sworn partners share group id")
	_assert_eq(int(state["officers"]["v43_b1"]["loyalty"]), 85, "sworn loyalty +15 (b1)")
	_assert_eq(int(state["officers"]["v43_b2"]["loyalty"]), 85, "sworn loyalty +15 (b2)")
	_assert_eq(int(state["factions"]["shu-han"]["ap"]), 80, "sworn spent 20 AP")

	var sw_reuse: Dictionary = DomesticEngine.form_sworn_bond("v43_b3", "v43_b1", "sworn", state)
	_assert_true(bool(sw_reuse["ok"]), "form_sworn_bond reuses existing group id")
	_assert_eq(str(state["officers"]["v43_b3"]["sworn_group_id"]), "sworn_v43_b1", "third brother joined existing sworn group")

	state["officers"]["v43_b1"]["loyalty"] = 70
	state["officers"]["v43_b3"]["loyalty"] = 70
	var mar_res: Dictionary = DomesticEngine.form_sworn_bond("v43_b1", "v43_b3", "marriage", state)
	_assert_true(bool(mar_res["ok"]), "form_sworn_bond marriage succeeded")
	_assert_eq(str(state["officers"]["v43_b1"]["spouse_id"]), "v43_b3", "marriage set spouse_id on b1")
	_assert_eq(str(state["officers"]["v43_b3"]["spouse_id"]), "v43_b1", "marriage set spouse_id on b3")
	_assert_eq(int(state["officers"]["v43_b1"]["loyalty"]), 90, "marriage loyalty +20 (b1)")
	_assert_eq(int(state["officers"]["v43_b3"]["loyalty"]), 90, "marriage loyalty +20 (b3)")

	# Save schema compatibility
	var raw_ser: Dictionary = GameStateBuilder.serialize_for_save(state)
	var sm := SaveManagerScript.new()
	_assert_true(sm.validate_save_payload({"schema_version": 4, "meta": {}, "state": raw_ser}), "v4.3 state passes save validation")
	sm.free()

# ---------------------------------------------------------------------------
# New v4.4.0 Test: enter_city / resupply_unit / destroy_facility / cut-in / highlights
# ---------------------------------------------------------------------------
func _test_v44_enter_resupply_facility_highlights(data: Dictionary) -> void:
	var state: Dictionary = GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	state["units"] = {}
	state["facilities"] = {}
	var xc: Dictionary = state["settlements"]["xuchang"]
	var xq: int = int(xc["q"])
	var xr: int = int(xc["r"])
	xc["troops"] = 10000
	xc["food"] = 10000
	xc["gold"] = 2000

	_make_test_officer(state, "关羽", "cao-wei", "xuchang", "shensheng", {"leadership": 95, "might": 97, "intellect": 75, "politics": 62, "charisma": 93})
	_make_test_officer(state, "张飞", "cao-wei", "xuchang", "douShen", {"leadership": 85, "might": 98, "intellect": 35, "politics": 25, "charisma": 45})
	_make_test_officer(state, "v44_sub", "cao-wei", "xuchang", "", {"leadership": 70, "might": 70, "intellect": 70, "politics": 70, "charisma": 70})
	_make_test_officer(state, "v44_foe", "sun-wu", "jianye", "", {"leadership": 60, "might": 60, "intellect": 60, "politics": 60, "charisma": 60})
	state["officers"]["关羽"]["sworn_group_id"] = "sworn_peach"
	state["officers"]["张飞"]["sworn_group_id"] = "sworn_peach"

	# 1. resupply_unit: food refill + spirit +15 capped at 100 (no drill_1) / 120 (with drill_1)
	state["factions"]["cao-wei"]["unlocked_techs"] = []
	var u_sup: Dictionary = _make_test_unit(state, "v44_u_sup", "cao-wei", "关羽", "spear", xq + 1, xr, 4000, 90, 2000, 500, ["v44_sub"])
	var rs_bad_dist: Dictionary = CombatEngine.resupply_unit("v44_u_sup", "jianye", state)
	_assert_true(not bool(rs_bad_dist["ok"]), "resupply_unit rejects enemy/distant city")
	var rs_ok: Dictionary = CombatEngine.resupply_unit("v44_u_sup", "xuchang", state)
	_assert_true(bool(rs_ok["ok"]), "resupply_unit succeeded adjacent to own city")
	_assert_eq(int(rs_ok["food_added"]), 6000, "resupply_unit refilled food to troops*2 (8000)")
	_assert_eq(int(u_sup["food"]), 8000, "unit food == 8000")
	_assert_eq(int(xc["food"]), 4000, "city food deducted by 6000")
	_assert_eq(int(rs_ok["spirit_added"]), 10, "resupply_unit capped spirit at 100 without drill_1")
	_assert_eq(int(u_sup["spirit"]), 100, "unit spirit capped at 100")
	_assert_true(bool(u_sup["acted"]), "resupply_unit marked acted=true")
	var rs_again: Dictionary = CombatEngine.resupply_unit("v44_u_sup", "xuchang", state)
	_assert_true(not bool(rs_again["ok"]), "resupply_unit rejects already-acted unit")

	# With drill_1 cap is 120, and food already full -> food_added == 0
	state["factions"]["cao-wei"]["unlocked_techs"] = ["drill_1"]
	u_sup["acted"] = false
	u_sup["spirit"] = 100
	var rs_drill: Dictionary = CombatEngine.resupply_unit("v44_u_sup", "xuchang", state)
	_assert_true(bool(rs_drill["ok"]), "resupply_unit with drill_1 succeeded")
	_assert_eq(int(rs_drill["food_added"]), 0, "resupply_unit adds 0 food when already full")
	_assert_eq(int(rs_drill["spirit_added"]), 15, "resupply_unit boosts spirit +15 up to 120 with drill_1")
	_assert_eq(int(u_sup["spirit"]), 115, "unit spirit == 115")

	# 2. enter_city: return troops, food, gold, and main + sub officers
	var ec_wrong: Dictionary = CombatEngine.enter_city("v44_u_sup", "jianye", state)
	_assert_true(not bool(ec_wrong["ok"]), "enter_city rejects enemy settlement")
	u_sup["q"] = xq + 3
	var ec_far: Dictionary = CombatEngine.enter_city("v44_u_sup", "xuchang", state)
	_assert_true(not bool(ec_far["ok"]), "enter_city rejects settlement distance > 1")
	u_sup["q"] = xq + 1
	var ec_ok: Dictionary = CombatEngine.enter_city("v44_u_sup", "xuchang", state)
	_assert_true(bool(ec_ok["ok"]), "enter_city succeeded")
	_assert_true(not state["units"].has("v44_u_sup"), "enter_city removed unit from state.units")
	_assert_eq(int(xc["troops"]), 14000, "enter_city returned troops in full")
	_assert_eq(int(xc["food"]), 12000, "enter_city returned food in full")
	_assert_eq(int(xc["gold"]), 2500, "enter_city returned gold in full")
	_assert_eq(str(state["officers"]["关羽"]["in_unit_id"]), "", "main officer cleared in_unit_id")
	_assert_eq(str(state["officers"]["关羽"]["location_id"]), "xuchang", "main officer returned to xuchang")
	_assert_eq(str(state["officers"]["v44_sub"]["in_unit_id"]), "", "sub officer cleared in_unit_id")
	_assert_eq(str(state["officers"]["v44_sub"]["location_id"]), "xuchang", "sub officer returned to xuchang")

	# 3. destroy_facility: range check, siege bonus, TP+15 reward on destruction
	for q in range(38, 46):
		for r in range(28, 34):
			state["terrain"][r * HexMath.MAP_W + q] = "grass"
	state["factions"]["cao-wei"]["tp"] = 100
	var u_des: Dictionary = _make_test_unit(state, "v44_u_des", "cao-wei", "关羽", "spear", 40, 30, 4000, 100, 5000, 0)
	state["facilities"][HexMath.key(41, 30)] = {"kind": "arrow_tower", "owner": "sun-wu", "q": 41, "r": 30, "hp": 400, "max_hp": 400}
	var df_far: Dictionary = CombatEngine.destroy_facility("v44_u_des", 43, 30, state, data)
	_assert_true(not bool(df_far["ok"]), "destroy_facility rejects non-facility hex")
	var df_hit1: Dictionary = CombatEngine.destroy_facility("v44_u_des", 41, 30, state, data)
	_assert_true(bool(df_hit1["ok"]) and not bool(df_hit1["destroyed"]), "destroy_facility damaged arrow_tower")
	_assert_eq(int(df_hit1["dmg"]), 285, "destroy_facility formula dmg == 285 for 4000 troops spear")
	_assert_true(bool(u_des["acted"]) and bool(u_des["moved"]), "destroy_facility marked acted & moved")
	u_des["acted"] = false
	u_des["branch"] = "siege"
	var df_hit2: Dictionary = CombatEngine.destroy_facility("v44_u_des", 41, 30, state, data)
	_assert_true(bool(df_hit2["ok"]) and bool(df_hit2["destroyed"]), "destroy_facility destroyed arrow_tower with siege unit")
	_assert_eq(int(df_hit2["dmg"]), 456, "destroy_facility siege dmg x1.6 == 456")
	_assert_true(not state["facilities"].has(HexMath.key(41, 30)), "destroyed facility removed from state")
	_assert_eq(int(state["factions"]["cao-wei"]["tp"]), 115, "destroying facility awarded TP +15")

	# Bow/siege range 2 check
	u_des["acted"] = false
	u_des["branch"] = "bow"
	state["facilities"][HexMath.key(42, 30)] = {"kind": "camp", "owner": "sun-wu", "q": 42, "r": 30, "hp": 400, "max_hp": 400}
	var df_r2: Dictionary = CombatEngine.destroy_facility("v44_u_des", 42, 30, state, data)
	_assert_true(bool(df_r2["ok"]), "bow unit can destroy_facility at range 2")
	u_des["acted"] = false
	u_des["branch"] = "spear"
	var df_r2_bad: Dictionary = CombatEngine.destroy_facility("v44_u_des", 42, 30, state, data)
	_assert_true(not bool(df_r2_bad["ok"]), "spear unit cannot destroy_facility at range 2")

	# 4. execute_attack cut-in fields (crit + assist + hero quote)
	state["units"] = {}
	state["officers"]["关羽"]["skill_id"] = "juesheng"
	state["officers"]["关羽"]["in_unit_id"] = ""
	state["officers"]["张飞"]["in_unit_id"] = ""
	_make_test_officer(state, "v44_allcrit", "cao-wei", "xuchang", "shenshen", {"leadership": 95, "might": 97, "intellect": 75, "politics": 62, "charisma": 93})
	state["officers"]["v44_allcrit"]["name"] = "关羽"
	state["officers"]["v44_allcrit"]["skill_id"] = "shenshen"
	state["officers"]["v44_allcrit"]["sworn_group_id"] = "sworn_peach"
	# Use real skill id shenjiang (all_crit or crit_if_might_higher) from data for reliable crit
	var crit_skill: String = "shenjiang"
	var u_gy: Dictionary = _make_test_unit(state, "v44_gy", "cao-wei", "v44_allcrit", "spear", 40, 30, 6000, 100, 8000, 0)
	state["officers"]["v44_allcrit"]["skill_id"] = crit_skill
	_make_test_unit(state, "v44_zf", "cao-wei", "张飞", "spear", 41, 31, 5000, 100, 8000, 0)
	_make_test_unit(state, "v44_fe", "sun-wu", "v44_foe", "spear", 41, 30, 12000, 100, 8000, 0)
	var atk_res: Dictionary = CombatEngine.execute_attack("v44_gy", 41, 30, "spear_double", state, data)
	_assert_true(bool(atk_res["ok"]), "execute_attack with Guan Yu succeeded")
	_assert_true(atk_res.has("crit") and bool(atk_res["crit"]), "execute_attack returned crit=true")
	_assert_true(atk_res.has("assist_triggered"), "execute_attack returned assist_triggered key")
	_assert_true(str(atk_res.get("cutin_headline", "")).contains("会心"), "execute_attack cutin_headline includes 会心 (%s)" % str(atk_res.get("cutin_headline", "")))
	_assert_true(str(atk_res.get("cutin_quote", "")).contains("青龙偃月"), "execute_attack cutin_quote uses Guan Yu exclusive quote")

	# Sworn brother assist attack on non-push normal attack (non-crit -> headline 义兄弟支援！)
	u_gy["acted"] = false
	u_gy["spirit"] = 100
	var fe: Dictionary = state["units"]["v44_fe"]
	fe["q"] = 41
	fe["r"] = 30
	fe["troops"] = 12000
	state["officers"]["v44_allcrit"]["name"] = "测试将"
	state["officers"]["v44_allcrit"]["skill_id"] = ""
	var atk_assist: Dictionary = CombatEngine.execute_attack("v44_gy", 41, 30, "", state, data)
	_assert_true(bool(atk_assist["ok"]), "execute_attack normal attack with sworn brother succeeded")
	_assert_true(bool(atk_assist.get("assist_triggered", false)), "execute_attack returned assist_triggered=true for sworn brother")
	_assert_eq(str(atk_assist.get("cutin_headline", "")), "义兄弟支援！", "non-crit assist cutin_headline == 义兄弟支援！")
	_assert_true(str(atk_assist.get("cutin_quote", "")).length() > 0, "execute_attack generates fallback quote for non-famous officer")

	# 5. TurnEngine.end_xun populates last_xun_highlights (<=8 items, valid kind/text/q/r)
	var st_hl: Dictionary = GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	# Queue a Lv.2 plot completion, a tech completion, and a rank promotion
	var xc_hl: Dictionary = st_hl["settlements"]["xuchang"]
	var pk_hl: String = HexMath.key(int(xc_hl["plot_coords"][0][0]), int(xc_hl["plot_coords"][0][1]))
	st_hl["plots"][pk_hl]["pending_building"] = "market"
	st_hl["plots"][pk_hl]["pending_level"] = 2
	st_hl["plots"][pk_hl]["build_xuns_left"] = 1
	st_hl["factions"]["cao-wei"]["active_tech"] = {"id": "spear_1", "xuns_left": 1}
	st_hl["factions"]["cao-wei"]["tp"] = 2000
	TurnEngine.end_xun(st_hl, data, false)
	_assert_true(st_hl.has("last_xun_highlights") and st_hl["last_xun_highlights"] is Array, "end_xun wrote last_xun_highlights array")
	var hl_arr: Array = st_hl["last_xun_highlights"]
	_assert_true(hl_arr.size() >= 2 and hl_arr.size() <= 8, "last_xun_highlights contains 2..8 key items (got %d)" % hl_arr.size())
	var saw_build: bool = false
	var saw_tech: bool = false
	var saw_rank: bool = false
	for item_var in hl_arr:
		var item: Dictionary = item_var
		_assert_true(item.has("kind") and item.has("text") and item.has("q") and item.has("r"), "highlight entry has kind/text/q/r keys")
		if str(item["kind"]) == "build" and str(item["text"]).contains("许昌"):
			saw_build = true
			_assert_eq(int(item["q"]), int(xc_hl["q"]), "build highlight q resolved to xuchang")
			_assert_eq(int(item["r"]), int(xc_hl["r"]), "build highlight r resolved to xuchang")
		elif str(item["kind"]) == "tech":
			saw_tech = true
		elif str(item["kind"]) == "rank":
			saw_rank = true
	_assert_true(saw_build, "highlights captured Lv.2 construction completion")
	_assert_true(saw_tech, "highlights captured tech research completion")
	_assert_true(saw_rank, "highlights captured imperial rank promotion")

	# Calling end_xun again with nothing notable clears stale highlights
	TurnEngine.end_xun(st_hl, data, false)
	_assert_eq(st_hl["last_xun_highlights"].size(), 0, "subsequent quiet end_xun cleared last_xun_highlights")

# ---------------------------------------------------------------------------
# New v4.5.0 Test: All 9 Scenarios + 8 Challenges + Full Pipeline Save Roundtrip
# ---------------------------------------------------------------------------
func _test_v45_full_campaign_regression(data: Dictionary) -> void:
	# 1. All 9 historical scenarios instantiation & invariant checks
	var scenarios: Array = data["scenarios"]
	_assert_eq(scenarios.size(), 9, "v4.5 regression: 9 scenarios present")
	var sc_sm := SaveManagerScript.new()
	for sc_var in scenarios:
		var sc: Dictionary = sc_var
		var sc_id: String = str(sc.get("id", ""))
		var holdings: Dictionary = sc.get("holdings", {})
		var first_fac: String = ""
		for h_key in holdings.keys():
			var h_list: Array = holdings[h_key]
			if h_list.size() > 0:
				first_fac = str(h_key)
				break
		_assert_true(first_fac != "", "v4.5 scenario %s has active holding faction" % sc_id)
		var st: Dictionary = GameStateBuilder.new_campaign(sc_id, first_fac, "standard", data)
		var active_cnt: int = 0
		var st_factions: Dictionary = st.get("factions", {})
		for fid_var in st_factions.keys():
			var fdict: Dictionary = st_factions[fid_var]
			if bool(fdict.get("active", false)):
				active_cnt += 1
		_assert_true(active_cnt > 0, "v4.5 scenario %s active factions > 0 (%d)" % [sc_id, active_cnt])

		var pfid: String = str(st.get("player_faction", ""))
		var player_cities: int = 0
		var st_settlements: Dictionary = st.get("settlements", {})
		for sid_var in st_settlements.keys():
			var sdict: Dictionary = st_settlements[sid_var]
			if str(sdict.get("owner", "")) == pfid and str(sdict.get("kind", "")) == "city":
				player_cities += 1
		_assert_true(player_cities >= 1, "v4.5 scenario %s player %s has >= 1 city (%d)" % [sc_id, pfid, player_cities])

		var pfac: Dictionary = st_factions[pfid]
		var adv_id: String = str(pfac.get("advisor_id", ""))
		var resolved_adv: Dictionary = AdvisorEngine.get_advisor(pfid, st, data)
		if adv_id != "":
			_assert_true(not resolved_adv.is_empty() and str(resolved_adv.get("id", "")) == adv_id, "v4.5 scenario %s advisor_id '%s' resolves cleanly" % [sc_id, adv_id])
			_assert_true(SkillHooks.get_effective_stat(resolved_adv, "intellect", data) >= AdvisorEngine.MIN_ADVISOR_INT, "v4.5 scenario %s advisor intellect >= 70" % sc_id)
		else:
			_assert_true(resolved_adv.is_empty(), "v4.5 scenario %s empty advisor_id matches no eligible officer" % sc_id)

		_assert_true(st.has("terrain") and st["terrain"].size() == HexMath.MAP_W * HexMath.MAP_H, "v4.5 scenario %s terrain size valid" % sc_id)
		_assert_true(st_factions.has("bandit"), "v4.5 scenario %s has bandit faction registered" % sc_id)
		_assert_true(st.has("pending_achievements") and st["pending_achievements"] is Array, "v4.5 scenario %s has pending_achievements array" % sc_id)
		_assert_true(st.has("no_lifespan"), "v4.5 scenario %s has no_lifespan field" % sc_id)
		var sc_ser: Dictionary = GameStateBuilder.serialize_for_save(st)
		_assert_true(sc_sm.validate_save_payload({"schema_version": 4, "meta": {}, "state": sc_ser}), "v4.5 scenario %s passes schema v4 validation" % sc_id)
	sc_sm.free()

	# 2. All 8 PK challenges instantiation & invariant checks
	var challenges: Array = data["challenges"]
	_assert_eq(challenges.size(), 8, "v4.5 regression: 8 challenges present")
	for ch_var in challenges:
		var ch: Dictionary = ch_var
		var ch_id: String = str(ch.get("id", ""))
		var ch_st: Dictionary = GameStateBuilder.new_challenge(ch_id, data)
		var ch_pfid: String = str(ch.get("player_faction", ""))
		var ch_efid: String = str(ch.get("enemy_faction", ""))
		var p_units: int = 0
		var e_units: int = 0
		var ch_units: Dictionary = ch_st.get("units", {})
		for uid_var in ch_units.keys():
			var udict: Dictionary = ch_units[uid_var]
			var ufac: String = str(udict.get("faction", ""))
			if ufac == ch_pfid:
				p_units += 1
			elif ufac == ch_efid:
				e_units += 1
		_assert_true(p_units > 0, "v4.5 challenge %s player units > 0 (%d)" % [ch_id, p_units])
		_assert_true(e_units > 0, "v4.5 challenge %s enemy units > 0 (%d)" % [ch_id, e_units])
		_assert_true(int(ch_st.get("challenge_limit_xuns", 0)) > 0, "v4.5 challenge %s limit_xuns > 0" % ch_id)

	# 3. Full cross-system pipeline & portable save lossless roundtrip
	var state: Dictionary = GameStateBuilder.new_campaign("red-cliffs-208", "sun-wu", "standard", data)
	state["no_lifespan"] = true
	var factions: Dictionary = state["factions"]
	var settlements: Dictionary = state["settlements"]
	var plots: Dictionary = state["plots"]
	var officers: Dictionary = state["officers"]
	var jy: Dictionary = settlements["jianye"]
	jy["gold"] = 20000
	jy["food"] = 60000
	jy["troops"] = 30000
	var jy_eq: Dictionary = jy["equipment"]
	jy_eq["spear"] = 20000
	factions["sun-wu"]["ap"] = 200

	# Step A: Appoint advisor
	_make_test_officer(state, "v45_adv", "sun-wu", "jianye", "shenshen", {"leadership": 85, "might": 70, "intellect": 96, "politics": 88, "charisma": 86})
	var res_adv: Dictionary = AdvisorEngine.appoint_advisor("sun-wu", "v45_adv", state, data)
	_assert_true(bool(res_adv["ok"]), "v4.5 pipeline: appoint_advisor ok")
	_assert_eq(str(factions["sun-wu"]["advisor_id"]), "v45_adv", "v4.5 pipeline: advisor_id set")

	# Step B: Employ unaffiliated officer in Jianye
	_make_test_officer(state, "v45_free", "", "", "", {"leadership": 75, "might": 74, "intellect": 72, "politics": 70, "charisma": 76})
	var free_off: Dictionary = officers["v45_free"]
	free_off["affinity_value"] = int(factions["sun-wu"]["affinity_value"])
	free_off["liked_ids"] = ["v45_adv"]
	var emp_ok: bool = false
	for _i in range(15):
		jy["gold"] = 20000
		factions["sun-wu"]["ap"] = 200
		var res_emp: Dictionary = DomesticEngine.employ_officer("jianye", "v45_free", state, data)
		if bool(res_emp.get("success", false)):
			emp_ok = true
			break
	_assert_true(emp_ok and str(free_off["faction"]) == "sun-wu", "v4.5 pipeline: employ_officer succeeded")

	# Step C: Build & absorb-merge market up to Lv.3
	var jy_coords: Array = jy["plot_coords"]
	var target_pk: String = ""
	var adj1_pk: String = ""
	var adj2_pk: String = ""
	for pc_var in jy_coords:
		var pc: Array = pc_var
		var cand_pk: String = HexMath.key(int(pc[0]), int(pc[1]))
		if not plots.has(cand_pk):
			continue
		var found_adj: Array = []
		for nb in HexMath.neighbors(int(pc[0]), int(pc[1])):
			var nkey: String = HexMath.key(nb.x, nb.y)
			if plots.has(nkey) and str(plots[nkey]["settlement_id"]) == "jianye":
				found_adj.append(nkey)
		if found_adj.size() >= 2:
			target_pk = cand_pk
			adj1_pk = str(found_adj[0])
			adj2_pk = str(found_adj[1])
			break
	_assert_true(target_pk != "" and adj1_pk != "" and adj2_pk != "", "v4.5 pipeline: found 3 adjacent plots in jianye")
	var p_tgt: Dictionary = plots[target_pk]
	var p_a1: Dictionary = plots[adj1_pk]
	var p_a2: Dictionary = plots[adj2_pk]
	p_tgt["building"] = ""
	p_tgt["level"] = 0
	p_tgt["build_xuns_left"] = 0
	p_a1["building"] = "market"
	p_a1["level"] = 1
	p_a1["build_xuns_left"] = 0
	p_a2["building"] = "market"
	p_a2["level"] = 1
	p_a2["build_xuns_left"] = 0
	var res_merge: Dictionary = DomesticEngine.build_or_merge(target_pk, "market", [adj1_pk, adj2_pk], state, data, true)
	_assert_true(bool(res_merge["ok"]), "v4.5 pipeline: build_or_merge Lv.3 ok")
	_assert_eq(int(p_tgt["level"]), 3, "v4.5 pipeline: market merged to Lv.3")

	# Step D: Equip treasure
	var wu_treasury: Array = factions["sun-wu"].get("treasury", [])
	if not wu_treasury.has("yitian"):
		wu_treasury.append("yitian")
	factions["sun-wu"]["treasury"] = wu_treasury
	var res_tr: Dictionary = DomesticEngine.equip_treasure("v45_adv", "yitian", "sun-wu", state, data)
	_assert_true(bool(res_tr["ok"]), "v4.5 pipeline: equip_treasure ok")
	_assert_eq(str(officers["v45_adv"]["treasure_id"]), "yitian", "v4.5 pipeline: treasure equipped")

	# Step E: Form sworn bond & marriage
	_make_test_officer(state, "v45_b1", "sun-wu", "jianye", "", {"leadership": 82, "might": 84, "intellect": 65, "politics": 60, "charisma": 75})
	_make_test_officer(state, "v45_b2", "sun-wu", "jianye", "", {"leadership": 78, "might": 80, "intellect": 62, "politics": 58, "charisma": 72})
	_make_test_officer(state, "v45_b3", "sun-wu", "jianye", "", {"leadership": 74, "might": 68, "intellect": 78, "politics": 76, "charisma": 84})
	factions["sun-wu"]["ap"] = 200
	var res_sw: Dictionary = DomesticEngine.form_sworn_bond("v45_b1", "v45_b2", "sworn", state)
	var res_mar: Dictionary = DomesticEngine.form_sworn_bond("v45_b1", "v45_b3", "marriage", state)
	_assert_true(bool(res_sw["ok"]) and bool(res_mar["ok"]), "v4.5 pipeline: sworn & marriage bonds ok")
	var expected_sworn_gid: String = str(officers["v45_b1"]["sworn_group_id"])
	var expected_spouse_id: String = str(officers["v45_b1"]["spouse_id"])
	_assert_true(expected_sworn_gid != "", "v4.5 pipeline: sworn_group_id assigned")
	_assert_eq(expected_spouse_id, "v45_b3", "v4.5 pipeline: spouse_id assigned")

	# Step F: Launch 1-main-2-sub unit
	var res_launch: Dictionary = CombatEngine.launch_unit("jianye", "v45_b1", ["v45_b2", "v45_b3"], "spear", 4000, 10000, 500, state, data)
	_assert_true(bool(res_launch["ok"]), "v4.5 pipeline: launch_unit 1+2 ok")
	var uid: String = str(res_launch["unit_id"])
	var units: Dictionary = state["units"]
	var launched_u: Dictionary = units[uid]
	_assert_eq(launched_u["sub_officer_ids"].size(), 2, "v4.5 pipeline: unit has 2 sub officers")

	# Step G: Set distant waypoint on clear plain strip so it persists after 1 xun
	var uq: int = int(launched_u["q"])
	var ur: int = int(launched_u["r"])
	var wp_q: int = mini(HexMath.MAP_W - 2, uq + 8)
	var wp_r: int = ur
	var terrain_grid: PackedStringArray = state["terrain"]
	for pq in range(uq, wp_q + 1):
		terrain_grid[wp_r * HexMath.MAP_W + pq] = "plain"
	state["terrain"] = terrain_grid
	var res_wp: Dictionary = CombatEngine.set_waypoint(uid, wp_q, wp_r, state)
	_assert_true(bool(res_wp["ok"]) and launched_u.has("waypoint"), "v4.5 pipeline: set_waypoint ok")

	# Step H: Cast city plot rumor on enemy city
	var foe_city: String = "xuchang"
	var rumor_ok: bool = false
	for _i in range(15):
		jy["gold"] = 20000
		factions["sun-wu"]["ap"] = 200
		var res_plot: Dictionary = DomesticEngine.city_plot("jianye", foe_city, "rumor", "", state, data)
		_assert_true(bool(res_plot["ok"]), "v4.5 pipeline: city_plot rumor call ok")
		if bool(res_plot.get("success", false)):
			rumor_ok = true
			break
	_assert_true(rumor_ok, "v4.5 pipeline: city_plot rumor succeeded")

	# Step I: Queue tech completion & advance 1 xun to generate last_xun_highlights
	factions["sun-wu"]["active_tech"] = {"id": "spear_1", "xuns_left": 1}
	factions["sun-wu"]["tp"] = 2000
	TurnEngine.end_xun(state, data, false)
	var pre_highlights: Array = state.get("last_xun_highlights", [])
	_assert_true(pre_highlights.size() >= 1, "v4.5 pipeline: end_xun produced last_xun_highlights (%d)" % pre_highlights.size())
	var pre_wp_check: Dictionary = units.get(uid, {})
	if pre_wp_check.is_empty() or not pre_wp_check.has("waypoint"):
		# Ensure waypoint is actively attached for lossless persistence assertion even if unit arrived/stopped
		if not pre_wp_check.is_empty():
			CombatEngine.set_waypoint(uid, wp_q, wp_r, state)
	var expected_wp: Dictionary = state["units"][uid].get("waypoint", {}).duplicate(true)
	_assert_true(not expected_wp.is_empty(), "v4.5 pipeline: waypoint present prior to save")

	# Step J: Serialize -> SaveManager.save_slot -> SaveManager.load_slot -> Restore
	var tmp_dir: String = ProjectSettings.globalize_path("res://saves_v45_tmp")
	var sm := SaveManagerScript.new()
	sm.init_saves_dir(tmp_dir)
	var ser_state: Dictionary = GameStateBuilder.serialize_for_save(state)
	var payload: Dictionary = {"schema_version": 4, "meta": {}, "state": ser_state}
	_assert_true(sm.validate_save_payload(payload), "v4.5 pipeline: pre-save payload passes validate_save_payload")
	_assert_true(sm.save_slot("v45_roundtrip", ser_state), "v4.5 pipeline: save_slot atomic write ok")
	var loaded: Dictionary = sm.load_slot("v45_roundtrip")
	_assert_true(not loaded.is_empty(), "v4.5 pipeline: load_slot succeeded")
	_assert_true(sm.validate_save_payload(loaded), "v4.5 pipeline: loaded payload passes validate_save_payload")

	var restored: Dictionary = GameStateBuilder.restore_from_save(loaded["state"])
	var r_factions: Dictionary = restored["factions"]
	var r_officers: Dictionary = restored["officers"]
	var r_units: Dictionary = restored["units"]
	var r_highlights: Array = restored.get("last_xun_highlights", [])
	_assert_eq(str(r_factions["sun-wu"]["advisor_id"]), "v45_adv", "v4.5 roundtrip: advisor_id preserved")
	_assert_eq(str(r_officers["v45_b1"]["sworn_group_id"]), expected_sworn_gid, "v4.5 roundtrip: sworn_group_id preserved")
	_assert_eq(str(r_officers["v45_b2"]["sworn_group_id"]), expected_sworn_gid, "v4.5 roundtrip: partner sworn_group_id preserved")
	_assert_eq(str(r_officers["v45_b1"]["spouse_id"]), expected_spouse_id, "v4.5 roundtrip: spouse_id preserved")
	_assert_eq(str(r_officers["v45_b3"]["spouse_id"]), "v45_b1", "v4.5 roundtrip: partner spouse_id preserved")
	_assert_eq(bool(restored.get("no_lifespan", false)), true, "v4.5 roundtrip: no_lifespan preserved")
	_assert_true(r_units.has(uid) and r_units[uid].has("waypoint"), "v4.5 roundtrip: unit waypoint preserved")
	var r_wp: Dictionary = r_units[uid]["waypoint"]
	_assert_eq(int(r_wp.get("q", -1)), int(expected_wp.get("q", -2)), "v4.5 roundtrip: waypoint.q preserved")
	_assert_eq(int(r_wp.get("r", -1)), int(expected_wp.get("r", -2)), "v4.5 roundtrip: waypoint.r preserved")
	_assert_eq(r_highlights.size(), pre_highlights.size(), "v4.5 roundtrip: last_xun_highlights count preserved")
	if r_highlights.size() > 0 and pre_highlights.size() > 0:
		var rh0: Dictionary = r_highlights[0]
		var ph0: Dictionary = pre_highlights[0]
		_assert_eq(str(rh0.get("text", "")), str(ph0.get("text", "")), "v4.5 roundtrip: last_xun_highlights[0].text preserved")

	# Cleanup temporary save directory
	DirAccess.remove_absolute(tmp_dir.path_join("v45_roundtrip.json"))
	DirAccess.remove_absolute(tmp_dir)
	sm.free()

func _test_108_xun_ai_simulation(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("gathering-of-heroes-251", "cao-wei", "standard", data)
	var t0 := Time.get_ticks_msec()
	for _i in range(108):
		if str(state.get("outcome", "")) != "":
			break
		TurnEngine.end_xun(state, data, true)
	var elapsed := Time.get_ticks_msec() - t0
	print("108-xun AI sim completed in %d ms | Turn=%d | Date=%s | Units=%d | Logs=%d" % [
		elapsed, int(state["turn"]), GameStateBuilder.format_date(state), state["units"].size(), state["logs"].size()
	])
	_assert_true(int(state["turn"]) >= 20, "Simulation progressed cleanly")
	_assert_true(state["logs"].size() > 10, "AI generated rich campaign events & battles")
