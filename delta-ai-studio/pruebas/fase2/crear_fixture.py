import json
import os
import sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
root.mkdir(parents=True, exist_ok=True)
os.environ["DATA_DIR"] = str(root / "access")
sys.path.insert(0, str(Path(__file__).resolve().with_name("legado")))

from base_datos import inicializar, crear_usuario, registrar_evento
from seguridad import hash_password
from estado import Estado, PASOS
from proyecto import Proyecto, huella

ALICE_PASSWORD = "clave sintética Nº1!"
BOB_PASSWORD = "clave sintética Nº2!"
OFFSET = "-03:00"


def put(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")


def produce(project, owner):
    state = Estado(project)
    script = {"texto": f"Una idea de {owner}", "fracción": 1e-7, "entero_float": 1.0,
              "menos_cero": -0.0, "a": 3, "𐀀": True, "": False}
    state.set_params("ingesta", script)
    state.completar("ingesta", {"texto": script["texto"]})
    state.completar("brief", {"duracion": 30})
    state.set_params("guion", {"bloques": [{"texto": "guion inicial"}]})
    state.completar("guion", {"archivo": "pasos/guion/v1/guion.json"})
    put(Path(project.raiz) / "pasos/guion/v1/guion.json", {"texto": owner})
    state.completar("voz", {"duracion": 3.0})
    state.set_params("guion", {"bloques": [{"texto": "corrección manual"}]})
    state.set_params("assets", {"calidad": "medium", "unidades": {"escena:1": {"angulo": 1.0}, "escena:2": {"angulo": 2.0}}})
    image_dir = Path(project.raiz) / "pasos/assets"
    first = image_dir / "v1" / "uno.png"
    second = image_dir / "v1" / "dos.png"
    state.completar("assets", {"archivo": str(first)}, {
        "escena:1": {"archivo": str(first), "numero": -0.0},
        "escena:2": {"archivo": str(second), "numero": 1.0},
    })
    first.write_bytes(f"{owner}: primera versión".encode())
    second.write_bytes(f"{owner}: segunda escena".encode())
    state.set_params("assets", {"calidad": "medium", "unidades": {"escena:1": {"angulo": 1.0}, "escena:2": {"angulo": 3.0}}})
    next_image = image_dir / "v2" / "uno.png"
    state.completar("assets", {"archivo": str(next_image)}, {"escena:1": {"archivo": str(next_image)}})
    next_image.write_bytes(f"{owner}: segunda versión".encode())
    estados = {row["id"]: {"firma": state.firma(row["id"]), "estado": state.estado_de(row["id"])} for row in PASOS}
    result = {"estados": estados, "unidades_obsoletas": state.unidades_obsoletas("assets"),
              "python_huella": huella(script), "imagen": f"{owner}: segunda versión"}

    state_file = Path(project.raiz) / "estado.json"
    document = json.loads(state_file.read_text(encoding="utf-8"))
    versions = document["pasos"]["assets"]["versiones"]
    old = image_dir / "_versiones" / "v1.json"
    versions[0]["unidades"] = json.loads(old.read_text(encoding="utf-8"))
    versions[0].pop("n_unidades")
    old.unlink()
    put(state_file, document)
    (Path(project.raiz) / "bitacora.jsonl").write_text('{"evento":"fixture"}\n', encoding="utf-8")
    (Path(project.raiz) / "coste.jsonl").write_text('{"usd":0.0123}\n', encoding="utf-8")
    return result


inicializar()
alice_id = crear_usuario("Alice", hash_password(ALICE_PASSWORD), "Alicia", None, "admin")
crear_usuario("Bob", hash_password(BOB_PASSWORD), "Bob", None, "user")
registrar_evento("Alice", alice_id, "127.0.0.1", "fixture", True, "ok")
manifest = {"origen": "phase2-fixture", "acceso": "access/app.db", "offsetLocal": OFFSET, "estudios": []}
expected = {}
for owner in ("Alice", "Bob"):
    base = root / owner
    projects = base / "proyectos"
    expected[owner] = produce(Proyecto.crear(str(projects), "Demo"), owner)
    item = {"usuario": owner, "proyectos": f"{owner}/proyectos"}
    if owner == "Alice":
        removed = Proyecto.crear(str(projects), "Apartado")
        trash = projects / "_papelera"
        trash.mkdir()
        Path(removed.raiz).rename(trash / "apartado__20261127T140000")
        workshop = Proyecto.crear(str(projects), "Taller fixture")
        workshop.config["taller_de_preset"] = True
        workshop.guardar_config()
        bank = base / "banco" / "presets" / "estilo_fixture"
        bank.mkdir(parents=True)
        (bank / "referencia.png").write_bytes(b"imagen sintetica del preset")
        preset = {"id": "estilo_fixture", "tipo": "canal", "nombre": "Estilo fixture",
                  "creado": "2026-11-28T15:00:00", "miniatura": "referencia.png",
                  "datos": {"guion": {"idioma_salida": "es"}, "origen": {"taller": workshop.id},
                  "voz": {"voz_id": "voz-fixture", "hueco_minimo": 0.0},
                  "estilo": {"calidad": "high", "referencias": ["referencia.png"]}}}
        put(base / "presets.json", {"presets": [preset], "papelera": []})
        put(base / "ajustes.json", {"calidad_imagen": "medium", "onboarding_visto": False})
        put(base / "estadisticas.json", {"version_formato": 2, "pasos": {"guion": [
            {"fecha": "2026-11-29T12:00:00", "segundos": 12.5, "tamano": 100, "ok": True,
             "ajuste": {"modelo": "claude-sonnet-4", "esfuerzo": "low"}, "proyecto": "demo"}
        ]}})
        put(base / "recetas.json", {"recetas": [{"id": "rc1", "nombre": "Receta fixture", "pestana": "guion",
                                                "tareas": {}, "ajustes": {}}], "por_defecto": {"guion": "rc1"}})
        item.update(presets="Alice/presets.json", bancoPresets="Alice/banco/presets",
                    ajustes="Alice/ajustes.json", recetas="Alice/recetas.json",
                    estadisticas="Alice/estadisticas.json")
    manifest["estudios"].append(item)

put(root / "manifest.json", manifest)
put(root / "expected.json", expected)
print("Fixtures sintéticos preparados.")
