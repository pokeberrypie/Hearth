#!/usr/bin/env python3
"""Every control in the page markup, by region (inventory section 4).

    python3 scripts/inventory/controls.py public/index.html > controls.md

Parses the HTML (no browser), so it includes controls inside dialogs and hidden sections that a crawl cannot open.
Regions are the panel (<section data-panel>), dialog, drawer or stage a control sits in. See README.md.
"""
import sys, re, html
from html.parser import HTMLParser
src = open(sys.argv[1]).read()
CTRL = {"button","input","select","textarea","a","summary"}
class P(HTMLParser):
    def __init__(s):
        super().__init__(); s.region=["Main screen"]; s.stack=[]; s.out={}; s.cur=None; s.labels={}; s.lab=None; s.opt=None; s.heading=None; s.hstack=[]
    def handle_starttag(s, t, a):
        a=dict(a)
        line=s.getpos()[0]
        if a.get("data-panel") and t=="section": s.region=["Panel: "+a["data-panel"]]
        elif t=="dialog": s.region=["Dialog: #"+a.get("id","?")]
        elif t=="aside" and a.get("id")=="drawer": s.region=["Panel drawer (rail)"]
        elif t=="section" and "stage" in a.get("class",""): s.region=["Main screen (stage)"]
        if t=="label": s.lab={"for":a.get("for"),"text":""}
        if t in ("h2","h3","h4","legend") : s.heading=""
        if t in CTRL and not (t=="a" and not a.get("href")):
            if t=="input" and a.get("type")=="hidden": return
            item={"tag":t,"type":a.get("type",""),"id":a.get("id",""),"name":a.get("aria-label") or a.get("title") or a.get("placeholder") or "","text":"","data":" ".join(f"{k}={v}" for k,v in a.items() if k.startswith("data-") and k not in ("data-tip",))[:60],"opts":[]}
            if s.lab is not None and not s.lab["for"]: item["wrapped"]=s.lab
            s.out.setdefault(s.region[-1],[]).append(item)
            if t not in ("input",): s.cur=item
            if t=="select": s.opt=item
    def handle_endtag(s, t):
        if t=="label" and s.lab is not None:
            if s.lab["for"]: s.labels[s.lab["for"]]=s.lab["text"].strip()
            s.lab=None
        if t in ("h2","h3","h4","legend") and s.heading is not None:
            s.out.setdefault(s.region[-1],[]).append({"tag":"heading","text":s.heading.strip()}); s.heading=None
        if t==(s.cur or {}).get("tag"): s.cur=None
        if t=="select": s.opt=None

    def handle_data(s, d):
        if s.lab is not None: s.lab["text"]+=d
        if s.heading is not None: s.heading+=d
        if s.cur is not None and s.cur["tag"]!="select": s.cur["text"]+=d
        if s.opt is not None and d.strip(): s.opt["opts"].append(d.strip())
p=P(); p.feed(src)
n=0
for reg, items in p.out.items():
    print(f"\n### {reg}\n")
    for it in items:
        if it["tag"]=="heading":
            if it["text"]: print(f"- **{it['text']}**")
            continue
        n+=1
        label = re.sub(r"\s+"," ",(it.get("text") or "")).strip() or it["name"] or p.labels.get(it["id"],"") or (re.sub(r"\s+"," ",it["wrapped"]["text"]).strip() if it.get("wrapped") else "")
        if not label: label = p.labels.get(it["id"],"")
        kind = it["tag"]+ (":"+it["type"] if it["type"] and it["tag"]=="input" else "")
        extra = f" — options: {', '.join(it['opts'][:12])}" if it["opts"] else ""
        print(f"  - `{kind}` {('#'+it['id']) if it['id'] else ''} {label[:90]}{(' ['+it['data']+']') if it['data'] else ''}{extra}")
print(f"\n_{n} static controls._", file=sys.stderr)
