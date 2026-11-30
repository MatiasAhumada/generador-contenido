"""Cliente interno para reutilizar la API de generación ya existente."""

from __future__ import annotations

import os
from typing import Any

import httpx


_BASE_URL = os.environ.get('DELTA_STUDIO_API', 'http://127.0.0.1:8020').rstrip('/')


def _base_url() -> str:
    """Lee el endpoint en el momento de la petición, tras parsear CLI/env."""
    return os.environ.get('DELTA_STUDIO_API', _BASE_URL).rstrip('/')


class ErrorInterfaz(RuntimeError):
    """Respuesta de API que la interfaz puede explicar a la persona."""


async def pedir(ruta: str, metodo: str = 'GET', cuerpo: dict[str, Any] | None = None) -> Any:
    """Consulta la API de la app sin duplicar lógica de negocio en la vista."""
    try:
        async with httpx.AsyncClient(base_url=_base_url(), timeout=30.0) as cliente:
            respuesta = await cliente.request(metodo, ruta, json=cuerpo)
    except httpx.HTTPError as fallo:
        raise ErrorInterfaz('No se pudo conectar con el motor del estudio.') from fallo

    try:
        datos = respuesta.json()
    except ValueError:
        datos = {}
    if respuesta.is_error:
        mensaje = datos.get('error') or datos.get('mensaje') or 'No se pudo completar la acción.'
        raise ErrorInterfaz(str(mensaje))
    return datos


async def subir_imagen(nombre: str, contenido: bytes, tipo: str) -> Any:
    """Sube una imagen al buzón temporal que ya usa la generación de estilos."""
    try:
        async with httpx.AsyncClient(base_url=_base_url(), timeout=60.0) as cliente:
            respuesta = await cliente.post('/api/presets-light/imagenes',
                                           files={'imagen': (nombre, contenido, tipo)})
    except httpx.HTTPError as fallo:
        raise ErrorInterfaz('No se pudo subir la imagen al estudio.') from fallo
    try:
        datos = respuesta.json()
    except ValueError:
        datos = {}
    if respuesta.is_error:
        raise ErrorInterfaz(str(datos.get('error') or 'No se pudo guardar la imagen.'))
    return datos
