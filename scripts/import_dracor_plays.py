#!/usr/bin/env python3
"""
Import public-domain French theatre plays from FreDraCor (Théâtre Classique TEI-XML)
into Didascaly's JSON format under API/Didascaly.Api/Data/.

Usage:
    python3 scripts/import_dracor_plays.py
"""

import base64
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path
from typing import Optional

TEI_NS = {"tei": "http://www.tei-c.org/ns/1.0"}
REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "API" / "Didascaly.Api" / "Data"

CURATED_PLAYS = [
    ("moliere-avare.xml", "L_Avare.json", "L'Avare", "Comédie en cinq actes", "Molière", 1668),
    ("moliere-fourberies-de-scapin.xml", "Les_Fourberies_de_Scapin.json", "Les Fourberies de Scapin", "Comédie en trois actes", "Molière", 1671),
    ("moliere-misanthrope.xml", "Le_Misanthrope.json", "Le Misanthrope", "Comédie en cinq actes et en vers", "Molière", 1666),
    ("racine-phedre.xml", "Phedre.json", "Phèdre", "Tragédie en cinq actes", "Jean Racine", 1677),
    ("corneillep-cid.xml", "Le_Cid.json", "Le Cid", "Tragi-comédie en cinq actes", "Pierre Corneille", 1637),
    ("marivaux-jeu-de-l-amour-et-du-hasard.xml", "Le_Jeu_de_l_Amour_et_du_Hasard.json", "Le Jeu de l'amour et du hasard", "Comédie en trois actes", "Marivaux", 1730),
    ("musset-il-faut-qu-une-porte-soit-ouverte-ou-fermee.xml", "Il_faut_qu_une_porte_soit_ouverte_ou_fermee.json", "Il faut qu'une porte soit ouverte ou fermée", "Proverbe dramatique en un acte (duo)", "Alfred de Musset", 1845),
    ("rostand-cyrano.xml", "Cyrano_de_Bergerac.json", "Cyrano de Bergerac", "Comédie héroïque en cinq actes en vers", "Edmond Rostand", 1897),
]


def collapse_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def extract_text_without_notes(elem: ET.Element) -> str:
    """Recursively extract text from an XML element, excluding editorial <note> and <stage> tags."""
    parts: list[str] = []
    if elem.text:
        parts.append(elem.text)

    for child in elem:
        tag = child.tag.split("}")[-1]
        if tag not in ("note", "stage"):
            parts.append(extract_text_without_notes(child))
        if child.tail:
            parts.append(child.tail)

    return collapse_ws("".join(parts))


def fetch_tei_xml(tei_filename: str) -> str:
    """Fetch TEI XML content from dracor-org/fredracor using gh CLI."""
    # Use git blob API for files > 1MB (like Cyrano) because /contents caps at 1MB.
    meta_proc = subprocess.run(
        ["gh", "api", f"repos/dracor-org/fredracor/contents/tei/{tei_filename}"],
        capture_output=True,
        text=True,
        check=True,
    )
    meta = json.loads(meta_proc.stdout)
    if meta.get("content"):
        return base64.b64decode(meta["content"]).decode("utf-8")

    sha = meta["sha"]
    blob_proc = subprocess.run(
        ["gh", "api", f"repos/dracor-org/fredracor/git/blobs/{sha}", "--jq", ".content"],
        capture_output=True,
        text=True,
        check=True,
    )
    return base64.b64decode(blob_proc.stdout).decode("utf-8")


def parse_characters(root: ET.Element) -> tuple[dict[str, str], dict[str, str]]:
    """
    Returns:
      - id_to_name: mapping from '#xml_id' -> canonical UPPERCASE character name
      - name_to_desc: mapping from UPPERCASE character name -> description from <castList>
    """
    id_to_name: dict[str, str] = {}
    name_to_desc: dict[str, str] = {}

    for person in root.findall(".//tei:particDesc/tei:listPerson/tei:person", TEI_NS):
        xml_id = person.attrib.get("{http://www.w3.org/XML/1998/namespace}id")
        pers_name = person.find("tei:persName", TEI_NS)
        if xml_id and pers_name is not None:
            name = collapse_ws("".join(pers_name.itertext())).upper()
            if name:
                id_to_name[f"#{xml_id}"] = name

    for cast_item in root.findall(".//tei:castList//tei:castItem", TEI_NS):
        role_el = cast_item.find(".//tei:role", TEI_NS)
        if role_el is None:
            continue
        role_name = collapse_ws("".join(role_el.itertext())).rstrip(".,;:").upper()
        if not role_name:
            continue

        corresp = role_el.attrib.get("corresp")
        if corresp:
            for ref in corresp.split():
                id_to_name[ref] = role_name

        full_text = collapse_ws("".join(cast_item.itertext()))
        desc = full_text
        # Strip leading role name and separator punctuation
        pattern = re.compile(r"^" + re.escape(collapse_ws("".join(role_el.itertext()))) + r"[\s,.:;-]*", re.IGNORECASE)
        desc = pattern.sub("", desc).strip().rstrip(".")
        if desc and role_name not in name_to_desc:
            name_to_desc[role_name] = desc

    return id_to_name, name_to_desc


def resolve_speaker(sp: ET.Element, id_to_name: dict[str, str]) -> tuple[str, Optional[str]]:
    """Resolve character name and optional inline didascaly from <sp who=...> and <speaker>."""
    who_attr = (sp.attrib.get("who") or "").strip()
    speaker_el = sp.find("tei:speaker", TEI_NS)
    raw_speaker = collapse_ws(extract_text_without_notes(speaker_el)) if speaker_el is not None else ""
    raw_speaker_clean = raw_speaker.rstrip(".")

    inline_didascaly: Optional[str] = None
    if "," in raw_speaker_clean:
        first_part, rest = raw_speaker_clean.split(",", 1)
        inline_didascaly = rest.strip().rstrip(".")
        raw_speaker_clean = first_part.strip()

    # Prefer canonical name from who attribute when single speaker
    who_refs = [ref for ref in who_attr.split() if ref.startswith("#")]
    if len(who_refs) == 1 and who_refs[0] in id_to_name:
        canonical = id_to_name[who_refs[0]]
    elif raw_speaker_clean:
        canonical = raw_speaker_clean.upper()
    elif who_refs:
        canonical = " & ".join(id_to_name.get(r, r.lstrip("#").upper()) for r in who_refs)
    else:
        canonical = "PERSONNAGE"

    return canonical, inline_didascaly


def parse_speech(sp: ET.Element, id_to_name: dict[str, str]) -> tuple[str, Optional[str], str]:
    character, inline_didascaly = resolve_speaker(sp, id_to_name)

    stages: list[str] = []
    if inline_didascaly:
        stages.append(inline_didascaly)

    for stage in sp.findall(".//tei:stage", TEI_NS):
        st = collapse_ws(extract_text_without_notes(stage))
        if st:
            stages.append(st)

    # Check if speech is in verse (<l>) or prose (<p>)
    verse_lines = sp.findall(".//tei:l", TEI_NS)
    if verse_lines:
        lines_text = [extract_text_without_notes(l_el) for l_el in verse_lines]
        content = "\n".join(line for line in lines_text if line)
    else:
        paragraphs = sp.findall(".//tei:p", TEI_NS)
        if paragraphs:
            para_texts = [extract_text_without_notes(p_el) for p_el in paragraphs]
            content = "\n".join(p for p in para_texts if p)
        else:
            # Fallback for direct text inside <sp>
            pieces: list[str] = []
            for child in sp:
                tag = child.tag.split("}")[-1]
                if tag not in ("speaker", "stage", "note"):
                    txt = extract_text_without_notes(child)
                    if txt:
                        pieces.append(txt)
            content = "\n".join(pieces)

    didascaly = " ; ".join(dict.fromkeys(stages)) if stages else None
    return character, didascaly, content.strip()


def convert_tei_to_didascaly(
    xml_text: str,
    title: str,
    subtitle: str,
    author: str,
    year: int,
) -> dict:
    root = ET.fromstring(xml_text)
    id_to_name, name_to_desc = parse_characters(root)
    body = root.find(".//tei:text/tei:body", TEI_NS)
    if body is None:
        raise ValueError("Missing <body> in TEI XML")

    script: list[dict] = []
    line_id = 1
    role_counts: Counter[str] = Counter()

    def add_header(header_text: str, didascaly: Optional[str] = None) -> None:
        nonlocal line_id
        clean_header = collapse_ws(header_text)
        if not clean_header:
            return
        script.append({
            "lineId": line_id,
            "type": "header",
            "character": None,
            "didascaly": didascaly,
            "content": clean_header,
        })
        line_id += 1

    def process_scene_children(container: ET.Element, act_label: str = "") -> None:
        nonlocal line_id
        pending_stages: list[str] = []

        for child in container:
            tag = child.tag.split("}")[-1]
            if tag == "stage":
                st = collapse_ws(extract_text_without_notes(child))
                if st:
                    pending_stages.append(st)
            elif tag == "sp":
                character, didascaly, content = parse_speech(child, id_to_name)
                if not content and not didascaly:
                    continue
                if pending_stages:
                    prefix = " ".join(pending_stages)
                    didascaly = f"{prefix} — {didascaly}" if didascaly else prefix
                    pending_stages.clear()
                role_counts[character] += 1
                script.append({
                    "lineId": line_id,
                    "type": "dialogue",
                    "character": character,
                    "didascaly": didascaly,
                    "content": content,
                })
                line_id += 1
            elif tag == "div":
                div_type = (child.attrib.get("type") or "").lower()
                head_el = child.find("tei:head", TEI_NS)
                head_text = collapse_ws(extract_text_without_notes(head_el)) if head_el is not None else ""

                # Collect leading scene stages right after <head>
                scene_stages: list[str] = []
                for sub in child:
                    sub_tag = sub.tag.split("}")[-1]
                    if sub_tag == "head":
                        continue
                    if sub_tag == "stage":
                        st = collapse_ws(extract_text_without_notes(sub))
                        if st:
                            scene_stages.append(st)
                    else:
                        break

                if div_type in ("act", "acte"):
                    pending_stages.clear()
                    current_act = head_text or f"ACTE {child.attrib.get('n', '')}".strip()
                    has_nested_scenes = child.find("tei:div", TEI_NS) is not None
                    if not has_nested_scenes or scene_stages:
                        add_header(current_act, " ".join(scene_stages) if scene_stages else None)

                    # Process act children, skipping leading stages already emitted in act header
                    act_pending_skip = True
                    for act_sub in child:
                        act_sub_tag = act_sub.tag.split("}")[-1]
                        if act_sub_tag == "head":
                            continue
                        if act_pending_skip and act_sub_tag == "stage":
                            continue
                        act_pending_skip = False
                        if act_sub_tag == "div":
                            # Wrap single child in a temporary element-free helper call by handling directly
                            wrapper = ET.Element("wrapper")
                            wrapper.append(act_sub)
                            process_scene_children(wrapper, act_label=current_act)
                        elif act_sub_tag == "sp":
                            character, didascaly, content = parse_speech(act_sub, id_to_name)
                            if content or didascaly:
                                role_counts[character] += 1
                                script.append({
                                    "lineId": line_id,
                                    "type": "dialogue",
                                    "character": character,
                                    "didascaly": didascaly,
                                    "content": content,
                                })
                                line_id += 1
                elif div_type == "scene":
                    pending_stages.clear()
                    short_head = head_text.split(".")[0].strip() if "." in head_text else head_text
                    label = f"{act_label} — {short_head}" if act_label and short_head else (short_head or act_label)
                    scene_desc_parts: list[str] = []
                    if "." in head_text:
                        cast_in_scene = head_text.split(".", 1)[1].strip()
                        if cast_in_scene:
                            scene_desc_parts.append(cast_in_scene)
                    if scene_stages:
                        scene_desc_parts.extend(scene_stages)
                    add_header(label, " ".join(scene_desc_parts) if scene_desc_parts else None)

                    # Now process speeches (skipping the leading stages already placed in header)
                    skipped_leading = True
                    scene_pending_stages: list[str] = []
                    for sub in child:
                        sub_tag = sub.tag.split("}")[-1]
                        if sub_tag == "head":
                            continue
                        if skipped_leading and sub_tag == "stage":
                            continue
                        skipped_leading = False

                        if sub_tag == "stage":
                            st = collapse_ws(extract_text_without_notes(sub))
                            if st:
                                scene_pending_stages.append(st)
                        elif sub_tag == "sp":
                            character, didascaly, content = parse_speech(sub, id_to_name)
                            if not content and not didascaly:
                                continue
                            if scene_pending_stages:
                                prefix = " ".join(scene_pending_stages)
                                didascaly = f"{prefix} — {didascaly}" if didascaly else prefix
                                scene_pending_stages.clear()
                            role_counts[character] += 1
                            script.append({
                                "lineId": line_id,
                                "type": "dialogue",
                                "character": character,
                                "didascaly": didascaly,
                                "content": content,
                            })
                            line_id += 1
                else:
                    if head_text:
                        add_header(head_text, " ".join(scene_stages) if scene_stages else None)
                    process_scene_children(child, act_label=act_label)

    process_scene_children(body)

    # Sort characters by dialogue count descending so main roles appear first in Casting UI
    characters = [
        {
            "name": name,
            "description": name_to_desc.get(name, f"{count} répliques"),
        }
        for name, count in role_counts.most_common()
    ]

    return {
        "metadata": {
            "title": title,
            "subtitle": subtitle,
            "author": author,
            "year": year,
            "source": "Théâtre Classique / DraCor (CC BY-NC-SA 4.0)",
        },
        "characters": characters,
        "script": script,
    }


def main() -> int:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    for tei_file, out_name, title, subtitle, author, year in CURATED_PLAYS:
        print(f"Fetching {tei_file} ({title})...")
        xml_text = fetch_tei_xml(tei_file)
        play_data = convert_tei_to_didascaly(xml_text, title, subtitle, author, year)
        out_path = DATA_DIR / out_name
        out_path.write_text(json.dumps(play_data, ensure_ascii=False, indent=2), encoding="utf-8")
        print(
            f"  -> Saved {out_name}: {len(play_data['characters'])} characters, "
            f"{len(play_data['script'])} script items"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
