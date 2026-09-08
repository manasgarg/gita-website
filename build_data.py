#!/usr/bin/env python3
"""Bundle per-verse JSONs into per-chapter JSONs and a manifest."""
import json
import re
from pathlib import Path

SRC = Path("/mnt/HC_Volume_105510862/data/gita/json")
DST = Path(__file__).parent / "data"
CHAPTERS_DIR = DST / "chapters"

CHAPTER_VERSE_COUNTS = {
    1: 47, 2: 72, 3: 43, 4: 42, 5: 29, 6: 47, 7: 30, 8: 28, 9: 34,
    10: 42, 11: 55, 12: 20, 13: 35, 14: 27, 15: 20, 16: 24, 17: 28, 18: 78,
}

CHAPTER_TITLES = {
    1: "Arjuna Vishada Yoga",
    2: "Sankhya Yoga",
    3: "Karma Yoga",
    4: "Jnana Karma Sannyasa Yoga",
    5: "Karma Sannyasa Yoga",
    6: "Dhyana Yoga",
    7: "Jnana Vijnana Yoga",
    8: "Akshara Brahma Yoga",
    9: "Raja Vidya Raja Guhya Yoga",
    10: "Vibhuti Yoga",
    11: "Vishvarupa Darshana Yoga",
    12: "Bhakti Yoga",
    13: "Kshetra Kshetrajna Vibhaga Yoga",
    14: "Gunatraya Vibhaga Yoga",
    15: "Purushottama Yoga",
    16: "Daivasura Sampad Vibhaga Yoga",
    17: "Shraddhatraya Vibhaga Yoga",
    18: "Moksha Sannyasa Yoga",
}

# (key, short_label, language, type, order)
FIELD_META = [
    ("mool_shloka",                                          "Sanskrit (Mool Shloka)",                "sa", "verse",      0),
    ("hindi_translation_ramsukhdas",                         "Hindi: Swami Ramsukhdas",               "hi", "translation", 10),
    ("hindi_translation_tejomayananda",                      "Hindi: Swami Tejomayananda",            "hi", "translation", 11),
    ("hindi_translation_shankaracharya_goenka",              "Hindi: Shankara via Goenka",            "hi", "translation", 12),
    ("english_translation_sivananda",                        "English: Swami Sivananda",              "en", "translation", 20),
    ("english_translation_purohit",                          "English: Purohit Swami",                "en", "translation", 21),
    ("english_translation_gambirananda",                     "English: Swami Gambirananda",           "en", "translation", 22),
    ("english_translation_sankaranarayan",                   "English: Dr. S. Sankaranarayan",        "en", "translation", 23),
    ("english_translation_adidevananda",                     "English: Swami Adidevananda",           "en", "translation", 24),
    ("english_translation_shankara_gambirananda",            "English: Shankara via Gambirananda",    "en", "translation", 25),
    ("english_translation_abhinavgupta_sankaranarayan",      "English: Abhinavgupta via Sankaranarayan", "en", "translation", 26),
    ("english_translation_ramanujacharya_adidevananda",      "English: Ramanuja via Adidevananda",    "en", "translation", 27),
    ("hindi_commentary_ramsukhdas",                          "Hindi Comm: Swami Ramsukhdas",          "hi", "commentary",  30),
    ("hindi_commentary_chinmayananda",                       "Hindi Comm: Swami Chinmayananda",       "hi", "commentary",  31),
    ("sanskrit_commentary_shankaracharya",                   "Sanskrit Comm: Shankaracharya",         "sa", "commentary",  40),
    ("sanskrit_commentary_ramanujacharya",                   "Sanskrit Comm: Ramanujacharya",         "sa", "commentary",  41),
    ("sanskrit_commentary_madhvacharya",                     "Sanskrit Comm: Madhvacharya",           "sa", "commentary",  42),
    ("sanskrit_commentary_vallabhacharya",                   "Sanskrit Comm: Vallabhacharya",         "sa", "commentary",  43),
    ("sanskrit_commentary_madhusudan_saraswati",             "Sanskrit Comm: Madhusudan Saraswati",   "sa", "commentary",  44),
    ("sanskrit_commentary_sridhara_swami",                   "Sanskrit Comm: Sridhara Swami",         "sa", "commentary",  45),
    ("sanskrit_commentary_abhinavgupta",                     "Sanskrit Comm: Abhinavgupta",           "sa", "commentary",  46),
    ("sanskrit_commentary_anandgiri",                        "Sanskrit Comm: Anandgiri",              "sa", "commentary",  47),
    ("sanskrit_commentary_jayatirtha",                       "Sanskrit Comm: Jayatirtha",             "sa", "commentary",  48),
    ("sanskrit_commentary_vedantadeshikacharya_venkatanatha","Sanskrit Comm: Vedantadeshikacharya",   "sa", "commentary",  49),
    ("sanskrit_commentary_purushottamji",                    "Sanskrit Comm: Purushottamji",          "sa", "commentary",  50),
    ("sanskrit_commentary_neelkanth",                        "Sanskrit Comm: Neelkanth",              "sa", "commentary",  51),
    ("sanskrit_commentary_dhanpati",                         "Sanskrit Comm: Dhanpati",               "sa", "commentary",  52),
]


_RAW_PREFIXES = [
    "मूल श्लोकः", "मूल श्लोक",
    "Hindi Translation By Swami Ramsukhdas",
    "Hindi Translation By Swami Tejomayananda",
    "Hindi Translation Of Sri Shankaracharya's Sanskrit Commentary By Sri Harikrishnadas Goenka",
    "Hindi Translation by Sri Harikrishnadas Goenka",
    "Sanskrit Commentary By Sri Shankaracharya",
    "Hindi Commentary By Swami Chinmayananda",
    "Hindi Commentary By Swami Ramsukhdas",
    "Sanskrit Commentary By Sri Abhinavgupta",
    "Sanskrit Commentary By Sri Ramanujacharya",
    "Sanskrit Commentary By Sri Anandgiri",
    "Sanskrit Commentary By Sri Jayatirtha",
    "Sanskrit Commentary By Sri Madhvacharya",
    "Sanskrit Commentary By Sri Vallabhacharya",
    "Sanskrit Commentary By Sri Madhusudan Saraswati",
    "Sanskrit Commentary By Sri Sridhara Swami",
    "Sanskrit Commentary By Sri Vedantadeshikacharya Venkatanatha",
    "Sanskrit Commentary By Sri Purushottamji",
    "Sanskrit Commentary By Sri Neelkanth",
    "Sanskrit Commentary By Sri Dhanpati",
    "English Translation Of Sri Shankaracharya's Sanskrit Commentary By Swami Gambirananda",
    "English Translation Of Abhinavgupta's Sanskrit Commentary By Dr. S. Sankaranarayan",
    "English Translation Of Abhinavgupta's  Sanskrit Commentary By Dr. S. Sankaranarayan",
    "English Translation Of Ramanujacharya's Sanskrit Commentary By Swami Adidevananda",
    "English Translation Of Ramanujacharya's  Sanskrit Commentary By Swami Adidevananda",
    "English Translation by Shri Purohit Swami",
    "English Translation By Purohit Swami",
    "English Translation By Swami Sivananda",
    "English Translation By Swami Gambirananda",
    "English Translation By By Dr. S. Sankaranarayan",
    "English Translation By Dr. S. Sankaranarayan",
    "English Translation By Swami Adidevananda",
]
# Sort longest-first to avoid prefix-of-prefix matches
PREFIXES_SORTED = sorted(_RAW_PREFIXES, key=len, reverse=True)
# Verse-number markers like "।।2.47।।", "॥2.47॥", "2.47", "2.47.", "2.47 "
VERSE_NUM_RE = re.compile(r"^[।॥\s]*\d+\.\d+(?:-\d+)?[।॥.\s]+")


def strip_label_prefix(text: str, label: str) -> str:
    """Remove the embedded label header and leading verse-number marker."""
    text = text.strip()
    # Remove the label prefix (case-insensitive) up to twice
    for _ in range(2):
        lower = text.lower()
        matched = False
        for p in PREFIXES_SORTED:
            if lower.startswith(p.lower()):
                text = text[len(p):].lstrip()
                matched = True
                break
        if not matched:
            break
    # Strip leading verse-number marker
    m = VERSE_NUM_RE.match(text)
    if m:
        text = text[m.end():].lstrip()
    # Remove a known demo artifact present in two source fields for verse 1.1.
    text = re.sub(r"\s+test by demo\s*$", "", text, flags=re.IGNORECASE)
    return text


def main():
    CHAPTERS_DIR.mkdir(parents=True, exist_ok=True)

    field_keys_in_order = [m[0] for m in FIELD_META]
    fields_meta = [
        {"key": k, "label": lbl, "lang": lang, "type": typ, "order": order}
        for (k, lbl, lang, typ, order) in FIELD_META
    ]

    manifest = {
        "chapters": [],
        "fields": fields_meta,
    }

    for ch, n_verses in CHAPTER_VERSE_COUNTS.items():
        verses_out = []
        for v in range(1, n_verses + 1):
            src = SRC / f"ch{ch:02d}_v{v:02d}.json"
            data = json.loads(src.read_text(encoding="utf-8"))
            fields = {}
            for k in field_keys_in_order:
                f = data.get("fields", {}).get(k)
                if not f:
                    continue
                fields[k] = strip_label_prefix(f["text"], f.get("label", ""))
            # Extract verse_id from mool shloka
            verse_id = data.get("verse_id")
            if not verse_id:
                m = re.search(r"।।\s*(\d+\.\d+(?:-\d+)?)\s*।।?", fields.get("mool_shloka", ""))
                verse_id = m.group(1) if m else f"{ch}.{v}"
            verses_out.append({
                "verse": v,
                "verse_id": verse_id,
                "fields": fields,
            })
        out = {
            "chapter": ch,
            "title": CHAPTER_TITLES[ch],
            "verse_count": n_verses,
            "verses": verses_out,
        }
        out_path = CHAPTERS_DIR / f"{ch:02d}.json"
        out_path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        manifest["chapters"].append({
            "number": ch,
            "title": CHAPTER_TITLES[ch],
            "verse_count": n_verses,
        })
        print(f"Chapter {ch:2d}: {n_verses} verses -> {out_path.stat().st_size // 1024} KB")

    (DST / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Manifest: {(DST / 'manifest.json').stat().st_size} bytes")


if __name__ == "__main__":
    main()
