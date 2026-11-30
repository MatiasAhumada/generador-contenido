"""Entrega temporal del MP4 fuera de las carpetas de proyectos."""

import hashlib
import os
import re
import tempfile
import time
import uuid
from pathlib import Path


VIGENCIA_S = 3600
_ID = re.compile(r"[0-9a-f]{32}")
_NOMBRE = re.compile(r"[0-9a-f]{24}-[0-9a-f]{32}\.mp4")


def _carpeta():
    return Path(tempfile.gettempdir()) / "delta-labs-video-exports"


def _archivo(proyecto, exportacion):
    raiz = os.path.normcase(os.path.abspath(proyecto.raiz))
    clave = hashlib.sha256(os.fsencode(raiz)).hexdigest()[:24]
    return _carpeta() / f"{clave}-{exportacion}.mp4"


def publicar(proyecto, ruta):
    carpeta = _carpeta()
    carpeta.mkdir(mode=0o700, exist_ok=True)
    exportacion = uuid.uuid4().hex
    destino = _archivo(proyecto, exportacion)
    os.utime(ruta, None)
    os.replace(ruta, destino)
    return exportacion


def buscar(proyecto, exportacion):
    if not isinstance(exportacion, str) or not _ID.fullmatch(exportacion):
        return None
    ruta = _archivo(proyecto, exportacion)
    try:
        if ruta.is_file() and time.time() - ruta.stat().st_mtime < VIGENCIA_S:
            return ruta
    except FileNotFoundError:
        pass
    return None


def limpiar():
    carpeta = _carpeta()
    if not carpeta.is_dir():
        return
    # La descarga puede empezar justo antes de expirar la vista. Se deja
    # margen para que el servidor abra el archivo antes de la limpieza.
    limite = time.time() - VIGENCIA_S - 60
    for ruta in carpeta.iterdir():
        if not _NOMBRE.fullmatch(ruta.name):
            continue
        try:
            if ruta.stat().st_mtime < limite:
                ruta.unlink()
        except (FileNotFoundError, PermissionError):
            continue
