#!/usr/bin/env python3
"""
Genere :
 - tutorials/list.json et projects/list.json : la liste des PDF de chaque section et leurs annexes
 - resources/carousel/list.json : la liste des images du carrousel d'accueil ( qui sont triees par nom, on peut 01 02 etc).

Lancee automatiquement par GitHub Actions a chaque commit sur main
(voir .github/workflows/deploy.yml).
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]  # racine du site
PDF_FOLDERS = ["tutorials", "projects"]
CAROUSEL_FOLDER = ROOT / "resources" / "carousel"
IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".gif"]
SECTIONS = {
    "tutorials": [
        "basics",
        "tools-software",
        "components"
    ],
    "projects": [
        "actuel", 
        "passe"
    ],
}
IGNORED_NAMES = {".gitkeep", ".ds_store", "thumbs.db"}

def is_ignored(path):
    return path.name.startswith(".") or path.name.lower() in IGNORED_NAMES


def generate_pdf_list(folder_name, subsections):
    folder = ROOT / folder_name
    if not folder.is_dir():
        print(f"(folder {folder_name}/ not found, skipped)")
        return

    def rel(path):
        return path.relative_to(folder).as_posix()

    entries = []
    for sub in subsections:
        section_dir = folder / sub if sub else folder
        if not section_dir.is_dir():
            print(f"(folder {folder_name}/{sub} not found, skipped)")
            continue

        for child in sorted(section_dir.iterdir()):
            if is_ignored(child):
                continue

            # Cas 1 : PDF seul
            if child.is_file() and child.suffix.lower() == ".pdf":
                entries.append({"pdf": rel(child), "section": sub,
                                "images": [], "attachments": []})

            # Cas 2 : dossier contenant un PDF
            elif child.is_dir():
                files = sorted(f for f in child.iterdir() if f.is_file() and not is_ignored(f))
                pdfs = [f for f in files if f.suffix.lower() == ".pdf"]
                if not pdfs:
                    print(f"  ! no PDF in {rel(child)}/, ignored")
                    continue
                images = [f for f in files if f.suffix.lower() in IMAGE_EXTENSIONS]
                attachments = [f for f in files if f not in images and f != pdfs[0]]
                entries.append({
                    "pdf": rel(pdfs[0]),
                    "section": sub,
                    "images": [rel(f) for f in images],
                    "attachments": [rel(f) for f in attachments],
                })

    (folder / "list.json").write_text(
        json.dumps(entries, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"{len(entries)} article(s) in {folder_name}/list.json")
    for e in entries:
        print(" -", e["pdf"], f"({len(e['images'])} image(s), {len(e['attachments'])} attachment(s))")


def generate_carousel_list():
    if not CAROUSEL_FOLDER.is_dir():
        print("(resources/carousel/ folder not found, skipped)")
        return

    images = sorted(
        f.name for f in CAROUSEL_FOLDER.iterdir()
        if f.is_file() and f.suffix.lower() in IMAGE_EXTENSIONS
    )
    (CAROUSEL_FOLDER / "list.json").write_text(
        json.dumps(images, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"{len(images)} image(s) in resources/carousel/list.json")
    for name in images:
        print(" -", name)


for folder_name, subsections in SECTIONS.items():
    generate_pdf_list(folder_name, subsections)
generate_carousel_list()
