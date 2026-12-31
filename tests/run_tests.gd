extends SceneTree

## 全量无头自动化测试套件（含 108 旬多势力 AI 确定性压测）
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
	print("=== 群雄志 v4.0.0 Core Test Suite ===")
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
	_test_portable_save(data)
	_test_108_xun_ai_simulation(data)

	print("======================================")
	print("PASSED: %d | FAILED: %d" % [_passed, _failed])
	quit(0 if _failed == 0 else 1)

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
	_assert_eq(data["historical_events"].size(), 17, "17 historical events loaded")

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
	# Launch a Sun Wu unit and compute reachability
	var off_id := DomesticEngine._pick_idle_officer("jianye", state)
	var res := CombatEngine.launch_unit("jianye", off_id, [], "spear", 3000, 6000, 400, state, data)
	_assert_true(bool(res["ok"]), "Sun Wu launched spear unit")
	var u: Dictionary = state["units"][res["unit_id"]]
	var reach := Pathfinder.compute_reachable(u, state, data)
	_assert_true(reach["costs"].size() > 3, "Reachable hexes computed > 3")

func _test_domestic_merge(data: Dictionary) -> void:
	var state := GameStateBuilder.new_campaign("red-cliffs-208", "cao-wei", "standard", data)
	var s: Dictionary = state["settlements"]["xuchang"]
	s["gold"] = 10000
	state["factions"]["cao-wei"]["ap"] = 120
	# Build two adjacent markets and absorb-merge them to Lv.2 / Lv.3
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
	# Test mint adjacency multiplier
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
	# Recruit / Patrol / Train / Search / Transport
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
	# Place adjacent and execute tactic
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
	# Wind spread xun processing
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
	var uids: Array = state["units"].keys()
	var p_uid := ""
	var e_uid := ""
	for uid in uids:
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

func _test_portable_save(data: Dictionary) -> void:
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
	# Cleanup test temp dir
	DirAccess.remove_absolute(tmp_dir.path_join("slot_01.json"))
	DirAccess.remove_absolute(tmp_dir)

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
