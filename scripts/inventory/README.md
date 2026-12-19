# Regenerating the feature inventory

`docs/inventory-*.md` lists every control, setting, interaction and entry point in Hearth, so a redesign or a refactor can be checked against it and nothing is lost by accident. These scripts produce its mechanical parts. Re-run them after any change to the page or the routes, and update the inventory in the same change.

| Inventory part | Script | Method |
|---|---|---|
| Server routes, settings, popup menus | `bun scripts/inventory/extract.ts > source.md` | Routes from the running app's own route table (`app.routes`, against a throwaway database); settings from the live `DEFAULTS`; menus from a string-aware scan of `popMenu(…)` calls |
| Every control in the page markup | `python3 scripts/inventory/controls.py public/index.html > controls.md` | HTML parse; includes dialogs and hidden sections a crawl cannot open |
| What each surface shows at runtime | `node scripts/inventory/crawl.cjs http://127.0.0.1:7991 crawl.json [chat-id]` | Playwright: story + tabletop × phone (390×844) + desktop (1366×900); collapsed `<details>` opened; page errors and failed requests recorded |
| Entry points, gestures, keys | — | By hand from `public/app.js` event handlers. Behaviour, not markup, so no parser finds it reliably. Check every `keydown`, `touch*`, `pointer*` and class-gated click listener. |

**The crawl changes the `mode` setting** (it restores it afterwards), so run it only against a **copy** of a library, started with the preflight script:

```sh
mkdir /tmp/inv && cp <library>/hearth.db /tmp/inv/ && cp -r <library>/uploads /tmp/inv/
scripts/test-server.sh start /tmp/inv 7991
node scripts/inventory/crawl.cjs http://127.0.0.1:7991 /tmp/inv/crawl.json
scripts/test-server.sh stop 7991
```

None of these scripts calls a model.

## Inventory coverage is not test coverage

The inventory says a control **exists** and where. It says nothing about whether the control **works**. What has been tested, and how, is in the coverage matrix in `docs/issues.md`. The crawl also sees only what one library's data makes visible: a control that appears only after an action the crawl doesn't take (an error state, a second page of results) is found only by the static parse, and a behaviour with no markup only by hand.

## Adding a route

Before adding one, run `bun scripts/inventory/extract.ts` and look for an existing route that does the job (the routes are grouped by prefix). `src/routeuniq.test.ts` fails if a method and path are registered twice, since Hono runs only the first match and the second would be silently dead. Then update the inventory in the same change.
