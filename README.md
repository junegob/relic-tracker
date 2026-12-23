# Relic Tracker

A web page that tracks FINAL FANTASY XIV relic weapons, their achievements and the materials you still need.

**Open it at https://junegob.eu/relic-tracker/**

It covers every relic weapon series from Zodiac to Phantom, plus deep dungeon, Ultimate, Figmental, Exquisite and GARO weapons. There are no accounts. Progress is saved in your browser only, so use **Export** for a backup and **Import** to restore it or move it to another browser.

The **Share** button makes a link that shows your current progress to anyone who opens it. The link holds the progress itself, nothing is uploaded, and it does not change afterwards: make a new one to share an update. It leaves out your character name.

The **Save as image** button downloads a picture of all your weapons, one row per series and one column per job.

The page follows your system's light or dark colours until you pick one with the sun or moon button.

**By job** shows each weapon with its next step and cost. The button is highlighted when you own the materials. **By step** follows the questline one step at a time for all jobs. You can complete a whole step at once, or only for the jobs you filtered. Both group the jobs by role, as the game does.

A gold trophy marks everything that gives an achievement. It is filled in once you have earned it.

The optional [game plugin](https://github.com/junegob/relic-tracker-plugin) keeps the page up to date while you play.

The **Still needed** list says where to get each material and estimates the runs, kills or tomestones it takes. Drops that vary use the average.

## Syncing

- Syncing only adds completed stages and never removes any. If you reopen a stage by hand that the game says is done, the next change in game completes it again.
- Material counts are replaced by the in-game numbers.
- The tracker belongs to the first character that syncs. Another character's data is ignored until you choose to switch.

## Development

There is no build step. Open `web/index.html` in a browser, or serve the `web` folder.

Run the tests:

    node --test tests/*.test.js

Stages, costs and weapons are in `web/data.js`. To change them, edit `SERIES` in `tools/build_data.py` and run it, then copy the new `data.js` to the plugin repository.

    python3 tools/build_data.py

Where materials come from, and how many a run gives, is in `web/sources.js`. That file is edited by hand and the plugin does not need it.

## Look

`web/formal` is an unedited copy of the shared stylesheet in `skills/ui/formal` of June's agent-config repository. Change it there, then copy it again. This page's own styles are in `web/style.css`.

## Release

Push a tag such as `v1.0.1`. GitHub Actions tests the page and attaches it to a release. Then set the version and checksum in `apps/relic-tracker/deployment.yaml` of the k8s-gitops repository, which runs it.

## License

The code is licensed under [AGPL-3.0](LICENSE). This does not cover the images in `web/icons` or the game's names and text, which are © SQUARE ENIX and used here non-commercially. The font is Hanken Grotesk, licensed under the [SIL Open Font License](web/formal/OFL.txt).

This is an unofficial fan project, not affiliated with or endorsed by Square Enix. Item data comes from [XIVAPI](https://v2.xivapi.com) and [FFXIV Collect](https://ffxivcollect.com). Sources and drop amounts come from the [FFXIV Console Games Wiki](https://ffxiv.consolegameswiki.com).
