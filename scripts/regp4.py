#!/usr/bin/env python3
"""Brings a .gp4 project (as PkgTool's pkg_makegp4 writes it) back in step with its folder after files were
replaced, added or removed: <files> lists every file that is there, <rootdir> every folder.
    regp4.py Project.gp4 <project folder>
"""
import os
import sys
import xml.etree.ElementTree as ET

path, folder = sys.argv[1], os.path.abspath(sys.argv[2])
tree = ET.parse(path)
root = tree.getroot()
files = root.find("files")
rootdir = root.find("rootdir")
if files is None or rootdir is None:
    sys.exit("regp4: %s has no <files> or <rootdir>" % path)

skip = {"Project.gp4", "pkg.gp4"}
found = []
for dirpath, dirnames, filenames in os.walk(folder):
    dirnames.sort()
    for name in sorted(filenames):
        rel = os.path.relpath(os.path.join(dirpath, name), folder).replace(os.sep, "/")
        if rel not in skip:
            found.append(rel)
found_set = set(found)

before = {f.get("targ_path") for f in files.findall("file")}
for f in list(files.findall("file")):
    if f.get("orig_path") not in found_set:
        files.remove(f)
for rel in found:
    if rel not in before:
        e = ET.SubElement(files, "file")
        e.set("targ_path", rel)
        e.set("orig_path", rel)

for d in list(rootdir):
    rootdir.remove(d)
for f in files.findall("file"):
    node = rootdir
    for part in f.get("targ_path").split("/")[:-1]:
        nxt = next((d for d in node.findall("dir") if d.get("targ_name") == part), None)
        if nxt is None:
            nxt = ET.SubElement(node, "dir")
            nxt.set("targ_name", part)
        node = nxt

ET.indent(tree, space="\t")
tree.write(path, encoding="utf-8", xml_declaration=True)
now = {f.get("targ_path") for f in files.findall("file")}
print("regp4: %d files (%d added, %d removed)" % (len(now), len(now - before), len(before - now)))
