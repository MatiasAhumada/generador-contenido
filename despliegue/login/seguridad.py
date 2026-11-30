"""Hash de claves y firma de las sesiones del acceso Delta Labs."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import unicodedata


N_SCRYPT = 32768
R_SCRYPT = 8
P_SCRYPT = 1
LONGITUD_HASH = 64
MAX_MEMORIA = 96 * 1024 * 1024
SENUELO = 'scrypt$32768$8$1$00$00'
ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#%+=?'


def hash_password(password: str) -> str:
    """Guarda una contraseña compatible con los hashes previos del servicio."""
    if not isinstance(password, str) or len(password) < 12:
        raise ValueError('La contraseña debe tener al menos 12 caracteres.')
    salt = secrets.token_bytes(16)
    derivada = hashlib.scrypt(unicodedata.normalize('NFKC', password).encode('utf-8'),
                             salt=salt, n=N_SCRYPT, r=R_SCRYPT, p=P_SCRYPT,
                             dklen=LONGITUD_HASH, maxmem=MAX_MEMORIA)
    return f'scrypt${N_SCRYPT}${R_SCRYPT}${P_SCRYPT}${salt.hex()}${derivada.hex()}'


def verificar_password(password: str, almacenada: str) -> bool:
    """Comprueba scrypt en tiempo constante y rechaza formatos inválidos."""
    if not isinstance(password, str) or not isinstance(almacenada, str):
        return False
    partes = almacenada.split('$')
    if len(partes) != 6 or partes[0] != 'scrypt':
        return False
    try:
        n, r, p = (int(partes[1]), int(partes[2]), int(partes[3]))
        sal = bytes.fromhex(partes[4])
        esperado = bytes.fromhex(partes[5])
        if not (n >= 2 and n & (n - 1) == 0 and r > 0 and p > 0 and sal and esperado):
            return False
        calculado = hashlib.scrypt(unicodedata.normalize('NFKC', password).encode('utf-8'),
                                  salt=sal, n=n, r=r, p=p, dklen=len(esperado),
                                  maxmem=MAX_MEMORIA)
    except (ValueError, OverflowError, MemoryError):
        return False
    return hmac.compare_digest(calculado, esperado)


def generar_password(longitud: int = 24) -> str:
    """Genera una contraseña robusta, evitando caracteres ambiguos."""
    return ''.join(secrets.choice(ALFABETO) for _ in range(longitud))


def firmar_id_sesion(session_id: str, secreto: str) -> str:
    """Firma la cookie con el formato compatible con cookie-signature de Express."""
    valor = f's:{session_id}'
    digest = hmac.new(secreto.encode('utf-8'), valor.encode('utf-8'), hashlib.sha256).digest()
    firma = base64.b64encode(digest).decode('ascii').rstrip('=')
    return f'{valor}.{firma}'


def leer_id_sesion(cookie: str, secreto: str) -> str | None:
    """Devuelve el id si la firma Express coincide."""
    if not cookie.startswith('s:') or '.' not in cookie:
        return None
    valor, firma = cookie.rsplit('.', 1)
    esperada = firmar_id_sesion(valor[2:], secreto).rsplit('.', 1)[1]
    if not hmac.compare_digest(firma, esperada):
        return None
    return valor[2:]
