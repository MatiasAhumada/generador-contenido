"""Acceso de servidor a Cloudflare R2 para imágenes del Estudio."""

from __future__ import annotations

import io
import hashlib
import os
import shutil
import tempfile
from contextvars import ContextVar
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote

import boto3
from botocore.config import Config
from PIL import Image, ImageOps

from nucleo.proyecto import escribir_json, leer_json


class ErrorAlmacenamientoR2(RuntimeError):
    """Fallo seguro al leer o escribir objetos del almacenamiento remoto."""


NOMBRE_MANIFIESTO_R2 = "_r2.json"
_CACHE_REMOTO: ContextVar[Path | None] = ContextVar("delta_r2_temporal", default=None)


@dataclass(frozen=True)
class ConfiguracionR2:
    endpoint: str
    access_key_id: str
    secret_access_key: str
    bucket_name: str
    public_url: str

    @property
    def lista(self) -> bool:
        return all((self.endpoint, self.access_key_id, self.secret_access_key,
                    self.bucket_name, self.public_url))


def configuracion_r2() -> ConfiguracionR2:
    """Lee los nombres de entorno que usa RG-MIGRA para R2."""
    endpoint = (os.environ.get("R2_ENDPOINT") or "").strip().rstrip("/")
    account_id = (os.environ.get("R2_ACCOUNT_ID") or "").strip()
    if not endpoint and account_id:
        endpoint = f"https://{account_id}.r2.cloudflarestorage.com"
    return ConfiguracionR2(
        endpoint=endpoint,
        access_key_id=(os.environ.get("R2_ACCESS_KEY_ID") or "").strip(),
        secret_access_key=(os.environ.get("R2_SECRET_ACCESS_KEY") or "").strip(),
        bucket_name=(os.environ.get("R2_BUCKET_NAME") or "").strip(),
        public_url=(os.environ.get("R2_PUBLIC_URL") or "").strip().rstrip("/"),
    )


def r2_disponible() -> bool:
    return configuracion_r2().lista


def optimizar_imagen(contenido: bytes, calidad: int = 85) -> bytes:
    """Normaliza una imagen válida a WebP sin perder transparencia."""
    try:
        with Image.open(io.BytesIO(contenido)) as original:
            imagen = ImageOps.exif_transpose(original)
            imagen.load()
            if imagen.mode not in ("RGB", "RGBA"):
                tiene_alpha = "A" in imagen.getbands() or "transparency" in imagen.info
                imagen = imagen.convert("RGBA" if tiene_alpha else "RGB")
            salida = io.BytesIO()
            imagen.save(salida, format="WEBP", quality=calidad, method=6)
            return salida.getvalue()
    except Exception as fallo:
        raise ErrorAlmacenamientoR2("El archivo no es una imagen compatible.") from fallo


def _cliente():
    configuracion = configuracion_r2()
    if not configuracion.lista:
        raise ErrorAlmacenamientoR2(
            "R2 no está configurado. Completa las variables R2_* en .env.")
    return boto3.client(
        "s3",
        region_name="auto",
        endpoint_url=configuracion.endpoint,
        aws_access_key_id=configuracion.access_key_id,
        aws_secret_access_key=configuracion.secret_access_key,
        config=Config(signature_version="s3v4", retries={"max_attempts": 3}),
    )


def url_publica(key: str) -> str:
    configuracion = configuracion_r2()
    if not configuracion.public_url:
        raise ErrorAlmacenamientoR2("R2_PUBLIC_URL no está configurada.")
    segmentos = [quote(segmento, safe="") for segmento in key.strip("/").split("/")]
    return f"{configuracion.public_url}/{'/'.join(segmentos)}"


def subir_imagen(contenido: bytes, key: str) -> dict[str, str | int]:
    """Optimiza, escribe en R2 y devuelve únicamente referencia pública."""
    if not key or key.startswith("/") or ".." in key.split("/"):
        raise ErrorAlmacenamientoR2("La ruta de la imagen no es válida.")
    optimizada = optimizar_imagen(contenido)
    configuracion = configuracion_r2()
    try:
        _cliente().put_object(
            Bucket=configuracion.bucket_name,
            Key=key,
            Body=optimizada,
            ContentType="image/webp",
            CacheControl="public, max-age=31536000, immutable",
        )
    except Exception as fallo:
        raise ErrorAlmacenamientoR2("No se pudo guardar la imagen en R2.") from fallo
    return {"key": key, "url": url_publica(key), "bytes": len(optimizada)}


def descargar_objeto(key: str, destino: str) -> str:
    """Descarga un objeto a una ruta temporal para el motor de imagen/render."""
    if not key or key.startswith("/") or ".." in key.split("/"):
        raise ErrorAlmacenamientoR2("La ruta remota no es válida.")
    try:
        _cliente().download_file(configuracion_r2().bucket_name, key, destino)
    except Exception as fallo:
        raise ErrorAlmacenamientoR2("No se pudo recuperar la imagen desde R2.") from fallo
    return destino


def borrar_objeto(key: str) -> None:
    """Elimina un objeto remoto cuando una operación del dominio lo requiere."""
    if not key or key.startswith("/") or ".." in key.split("/"):
        raise ErrorAlmacenamientoR2("La ruta remota no es válida.")
    try:
        _cliente().delete_object(Bucket=configuracion_r2().bucket_name, Key=key)
    except Exception as fallo:
        raise ErrorAlmacenamientoR2("No se pudo eliminar la imagen de R2.") from fallo


def contexto_temporal():
    """Reserva un directorio temporal que se elimina al terminar el trabajo."""
    from contextlib import contextmanager

    @contextmanager
    def administrar():
        with tempfile.TemporaryDirectory(prefix="delta-r2-") as temporal:
            marca = _CACHE_REMOTO.set(Path(temporal))
            try:
                yield Path(temporal)
            finally:
                _CACHE_REMOTO.reset(marca)

    return administrar()


def _ruta_version(proyecto, paso_id: str, version: int | None = None) -> Path:
    if version is None:
        version = proyecto.version_activa(paso_id)
    if version is None:
        return Path(proyecto.ruta_paso(paso_id))
    return Path(proyecto.ruta_paso(paso_id, version))


def _leer_mapa(ruta_version: Path) -> dict[str, str]:
    ficha = leer_json(str(ruta_version / NOMBRE_MANIFIESTO_R2), {})
    objetos = ficha.get("objetos") if isinstance(ficha, dict) else None
    if not isinstance(objetos, dict):
        return {}
    return {str(ruta): str(key) for ruta, key in objetos.items()
            if isinstance(ruta, str) and isinstance(key, str)}


def guardar_imagenes_directorio(proyecto, paso_id: str, carpeta: str | Path) -> dict[str, int]:
    """Sube las imágenes del trabajo y libera sus copias persistentes."""
    if not r2_disponible():
        return {"subidas": 0, "bytes": 0}
    raiz = Path(carpeta)
    if not raiz.is_dir():
        return {"subidas": 0, "bytes": 0}
    mapa = _leer_mapa(raiz)
    subidas = 0
    bytes_subidos = 0
    formatos = {".png", ".jpg", ".jpeg", ".webp", ".jfif"}
    for archivo in raiz.rglob("*"):
        if not archivo.is_file() or archivo.suffix.lower() not in formatos:
            continue
        relativa = archivo.relative_to(raiz).as_posix()
        contenido = archivo.read_bytes()
        huella = hashlib.sha256(optimizar_imagen(contenido)).hexdigest()
        key = f"as-video-studio/{proyecto.id}/imagenes/{huella}.webp"
        if mapa.get(relativa) != key:
            resultado = subir_imagen(contenido, key)
            mapa[relativa] = str(resultado["key"])
            bytes_subidos += int(resultado["bytes"])
            subidas += 1
    escribir_json(str(raiz / NOMBRE_MANIFIESTO_R2), {"objetos": mapa})
    for relativa in mapa:
        archivo = raiz / Path(relativa)
        try:
            archivo.resolve().relative_to(raiz.resolve())
        except ValueError:
            continue
        try:
            archivo.unlink()
        except FileNotFoundError:
            pass
    return {"subidas": subidas, "bytes": bytes_subidos}


def guardar_imagenes_version(proyecto, paso_id: str, version: int) -> dict[str, int]:
    """Sube las imágenes de una versión y libera sus copias persistentes."""
    return guardar_imagenes_directorio(
        proyecto, paso_id, _ruta_version(proyecto, paso_id, version))


def materializar_version(proyecto, paso_id: str) -> str | None:
    """Copia una versión al scratch del trabajo y baja sus imágenes desde R2."""
    cache = _CACHE_REMOTO.get()
    if cache is None:
        return None
    raiz = _ruta_version(proyecto, paso_id)
    mapa = _leer_mapa(raiz)
    if not mapa:
        return None
    destino = cache / str(proyecto.id) / paso_id / raiz.name
    marca = destino / NOMBRE_MANIFIESTO_R2
    if marca.is_file():
        return str(destino)
    if destino.exists():
        shutil.rmtree(destino, ignore_errors=True)
    shutil.copytree(raiz, destino, ignore=shutil.ignore_patterns(NOMBRE_MANIFIESTO_R2))
    for relativa, key in mapa.items():
        salida = destino / Path(relativa)
        try:
            salida.resolve().relative_to(destino.resolve())
        except ValueError as fallo:
            shutil.rmtree(destino, ignore_errors=True)
            raise ErrorAlmacenamientoR2("El manifiesto de R2 contiene una ruta inválida.") from fallo
        salida.parent.mkdir(parents=True, exist_ok=True)
        descargar_objeto(key, str(salida))
    shutil.copy2(raiz / NOMBRE_MANIFIESTO_R2, marca)
    return str(destino)


def hidratar_trabajo(proyecto, paso_id: str, destino: str) -> int:
    """Restaura temporalmente las imágenes de una versión dentro de trabajo/."""
    raiz = _ruta_version(proyecto, paso_id)
    mapa = _leer_mapa(raiz)
    recuperadas = 0
    carpeta_destino = Path(destino)
    for relativa, key in mapa.items():
        salida = carpeta_destino / Path(relativa)
        try:
            salida.resolve().relative_to(carpeta_destino.resolve())
        except ValueError as fallo:
            raise ErrorAlmacenamientoR2("El manifiesto de R2 contiene una ruta inválida.") from fallo
        if salida.is_file():
            continue
        salida.parent.mkdir(parents=True, exist_ok=True)
        descargar_objeto(key, str(salida))
        recuperadas += 1
    return recuperadas


def hidratar_directorio(origen: str | Path, destino: str | Path) -> int:
    """Repone en una carpeta temporal imágenes descritas por su manifiesto."""
    origen_path = Path(origen)
    destino_path = Path(destino)
    mapa = _leer_mapa(origen_path)
    recuperadas = 0
    for relativa, key in mapa.items():
        salida = destino_path / Path(relativa)
        try:
            salida.resolve().relative_to(destino_path.resolve())
        except ValueError as fallo:
            raise ErrorAlmacenamientoR2("El manifiesto de R2 contiene una ruta inválida.") from fallo
        if salida.is_file():
            continue
        salida.parent.mkdir(parents=True, exist_ok=True)
        descargar_objeto(key, str(salida))
        recuperadas += 1
    return recuperadas


def materializar_directorio(origen: str | Path) -> str | None:
    """Devuelve una copia efímera de una carpeta con sus imágenes remotas."""
    cache = _CACHE_REMOTO.get()
    if cache is None:
        return None
    origen_path = Path(origen)
    mapa = _leer_mapa(origen_path)
    if not mapa:
        return str(origen_path) if origen_path.is_dir() else None
    destino = cache / "carpetas" / hashlib.sha256(
        str(origen_path.resolve()).encode("utf-8")).hexdigest()[:20]
    marca = destino / NOMBRE_MANIFIESTO_R2
    if marca.is_file():
        return str(destino)
    if destino.exists():
        shutil.rmtree(destino, ignore_errors=True)
    shutil.copytree(origen_path, destino,
                    ignore=shutil.ignore_patterns(NOMBRE_MANIFIESTO_R2))
    hidratar_directorio(origen_path, destino)
    shutil.copy2(origen_path / NOMBRE_MANIFIESTO_R2, marca)
    return str(destino)


def url_para_archivo(ruta: str | Path) -> str | None:
    """Encuentra la URL pública asociada a una imagen ya retirada del disco."""
    archivo = Path(ruta)
    for raiz in archivo.parents:
        manifiesto = raiz / NOMBRE_MANIFIESTO_R2
        if not manifiesto.is_file():
            continue
        relativa = archivo.relative_to(raiz).as_posix()
        key = _leer_mapa(raiz).get(relativa)
        if key:
            return url_publica(key)
    return None
