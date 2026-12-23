#!/usr/bin/env python3
"""Regenerates web/data.js and web/icons from FFXIV Collect and XIVAPI.

The plugin embeds a copy of web/data.js, so copy it there after a change. Edit SERIES below when the
game gets new relic steps, then run:  python3 tools/build_data.py
"""
import json, pathlib, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

WEB = pathlib.Path(__file__).resolve().parent.parent / "web"
XIVAPI = "https://v2.xivapi.com/api"

# Same job order as the original spreadsheet. Values are ClassJob row ids.
JOBS = dict(PLD=19, WAR=21, NIN=30, SMN=27, MCH=31, DRK=32, DRG=22, WHM=24, SCH=28, AST=33, MNK=20,
            BRD=23, BLM=25, RDM=35, SAM=34, GNB=37, DNC=38, SGE=40, RPR=39, PCT=42, VPR=41)

LUMINOUS = {f"Luminous {e} Crystal": 1 for e in ("Fire", "Wind", "Lightning", "Ice", "Earth", "Water")}
UNIDENTIFIABLE = {f"Unidentifiable {x}": 10 for x in ("Bone", "Shell", "Ore", "Seeds")}
CRAFTED = {x: 4 for x in ("Adamantite Francesca", "Titanium Alloy Mirror", "Dispelling Arrow", "Kingcake")}
MEMORIES = {f"{x} Memory of the Dying": 20 for x in ("Tortured", "Sorrowful", "Harrowing")}

# (id, tab name, FFXIV Collect type, [(stage, zone or None, {material: cost per weapon})])
# Stages must be listed in upgrade order and match FFXIV Collect's order.
SERIES = [
    ("potd", "Palace of the Dead", "Deep Dungeon Weapons", [("Padjali", None, {"Aetherpool Grip": 3})]),
    ("anima", "Anima", "Anima Weapons", [
        ("Animated", None, LUMINOUS), ("Awoken", None, {}), ("Anima", None, UNIDENTIFIABLE | CRAFTED),
        ("Hyperconductive", None, {"Aether Oil": 5}), ("Reconditioned", None, {"Crystal Sand": 60, "Umbrite": 60}),
        ("Sharpened", None, {"Singing Cluster": 50}), ("Complete", None, {"Pneumite": 15}),
        ("Lux", None, {"Archaic Enchanted Ink": 1})]),
    ("eureka", "Eureka", "Eureka Weapons", [
        ("Starter", "Anemos", {"Protean Crystal": 100}), ("Starter +1", "Anemos", {"Protean Crystal": 400}),
        ("Starter +2", "Anemos", {"Protean Crystal": 800}), ("Anemos", "Anemos", {"Pazuzu's Feather": 3}),
        ("Pagos", "Pagos", {"Frosted Protean Crystal": 5}),
        ("Pagos +1", "Pagos", {"Frosted Protean Crystal": 10, "Pagos Crystal": 500}),
        ("Elemental", "Pagos", {"Frosted Protean Crystal": 16, "Louhi's Ice": 5}),
        ("Elemental +1", "Pyros", {"Pyros Crystal": 150}), ("Elemental +2", "Pyros", {"Pyros Crystal": 200}),
        ("Pyros", "Pyros", {"Pyros Crystal": 300, "Penthesilea's Flame": 5}),
        ("Hydatos", "Hydatos", {"Hydatos Crystal": 50}), ("Hydatos +1", "Hydatos", {"Hydatos Crystal": 100}),
        ("Base Eureka", "Hydatos", {"Hydatos Crystal": 100}),
        ("Eureka", "Hydatos", {"Hydatos Crystal": 100, "Crystalline Scale": 5}),
        ("Physeos", "BA", {"Eureka Fragment": 100})]),
    ("resistance", "Resistance", "Resistance Weapons", [
        ("Resistance", None, {"Thavnairian Scalepowder": 4}), ("Augmented Resistance", None, MEMORIES),
        ("Recollection", None, {"Bitter Memory of the Dying": 6}),
        ("Law's Order", None, {"Loathsome Memory of the Dying": 15}),
        ("Augmented Law's Order", None, {"Timeworn Artifact": 15}), ("Blade's", None, {"Raw Emotion": 15})]),
    ("manderville", "Manderville", "Manderville Weapons", [
        ("Manderville", None, {"Manderium Meteorite": 3}), ("Amazing Manderville", None, {"Complementary Chondrite": 3}),
        ("Majestic Manderville", None, {"Amplifying Achondrite": 3}), ("Mandervillous", None, {"Cosmic Crystallite": 3})]),
    ("phantom", "Phantom", "Phantom Weapons", [
        ("Penumbrae", None, {"Arcanite": 3}), ("Umbrae", None, {"Waxing Arcanite": 3}),
        ("Obscurum", None, {"Waning Arcanite": 3}), ("Eclipticum", None, {"Ecliptic Arcanite": 3}),
        ("Occultum", None, {})]),
]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "relic-tracker-data/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def icon(icon_id, name):
    target = WEB / "icons" / f"{name}.webp"
    if target.exists():
        return
    path = f"ui/icon/{icon_id // 1000 * 1000:06d}/{icon_id:06d}_hr1.tex"
    data = get(f"{XIVAPI}/asset?format=webp&path={urllib.parse.quote(path, safe='')}")
    target.write_bytes(data)


def material(name):
    q = urllib.parse.urlencode({"sheets": "Item", "query": f'Name="{name}"', "fields": "Name,Icon"})
    rows = json.loads(get(f"{XIVAPI}/search?{q}"))["results"]
    assert len(rows) == 1, f"{name}: expected one item, got {rows}"
    icon(rows[0]["fields"]["Icon"]["id"], rows[0]["row_id"])
    return name, rows[0]["row_id"]


def main():
    (WEB / "icons" / "weapons").mkdir(parents=True, exist_ok=True)
    relics = json.loads(get("https://ffxivcollect.com/api/relics"))["results"]
    names = sorted({m for s in SERIES for _, _, cost in s[3] for m in cost})
    with ThreadPoolExecutor(4) as pool:
        ids = dict(pool.map(material, names))
        list(pool.map(lambda j: icon(62100 + j[1], j[0]), JOBS.items()))

    series_out = []
    for sid, name, kind, stages in SERIES:
        rows = sorted((r for r in relics if r["type"]["name"] == kind), key=lambda r: r["order"])
        n = rows[0]["type"]["jobs"]
        rows = rows[: n * len(stages)]
        assert len(rows) == n * len(stages), f"{name}: unexpected number of weapons"
        cats, icons = {}, {}
        for i in range(0, len(rows), 100):
            q = ",".join(str(r["id"]) for r in rows[i:i + 100])
            for r in json.loads(get(f"{XIVAPI}/sheet/Item?rows={q}&fields=ClassJobCategory.Name,Icon"))["rows"]:
                cats[r["row_id"]] = r["fields"]["ClassJobCategory"]["fields"]["Name"].split()
                icons[r["row_id"]] = r["fields"]["Icon"]["id"]
        out = []
        for i, (stage, zone, cost) in enumerate(stages):
            weapons, achievements = {}, {}
            for r in rows[i * n:(i + 1) * n]:
                job = [j for j in JOBS if j in cats[r["id"]]]
                assert len(job) == 1 and job[0] not in weapons, (r["name"], cats[r["id"]])
                weapons[job[0]] = {"id": r["id"], "name": r["name"], "icon": icons[r["id"]]}
                if r["achievement_id"]:
                    achievements[job[0]] = r["achievement_id"]
            out.append({"name": stage, "zone": zone, "cost": {str(ids[m]): c for m, c in cost.items()},
                        "weapons": weapons, "achievements": achievements})
        # Achievements that FFXIV Collect lists on several stages are awarded for the last of them.
        for a, b in zip(out, out[1:]):
            a["achievements"] = {j: x for j, x in a["achievements"].items() if b["achievements"].get(j) != x}
        series_out.append({"id": sid, "name": name, "jobs": [j for j in JOBS if j in out[0]["weapons"]], "stages": out})

    weapon_icons = {w["icon"] for s in series_out for st in s["stages"] for w in st["weapons"].values()}
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(lambda i: icon(i, f"weapons/{i}"), sorted(weapon_icons)))

    data = {"materials": {str(i): n for n, i in sorted(ids.items(), key=lambda x: x[1])}, "series": series_out}
    (WEB / "data.js").write_text("// Generated by tools/build_data.py\nwindow.RELIC_DATA = "
                                 + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    for s in series_out:
        print(s["name"], len(s["jobs"]), "jobs,", len(s["stages"]), "stages")


if __name__ == "__main__":
    main()
