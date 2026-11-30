#!/usr/bin/env python3
"""Administra cuentas del acceso Delta Labs desde la consola del servidor."""

from __future__ import annotations

import argparse
import getpass
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from base_datos import (actualizar_password, crear_usuario, eventos_recientes,
                        limpiar_bloqueo, listar_usuarios, usuario_por_nombre,
                        usuarios_activos)
import base_datos
from seguridad import generar_password, hash_password, verificar_password


def _parsear() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Gestiona cuentas del Video Studio.')
    parser.add_argument('accion', choices=('poner', 'create', 'passwd', 'list', 'unlock', 'log'))
    parser.add_argument('cuenta', nargs='?')
    parser.add_argument('--password')
    parser.add_argument('--password-stdin', action='store_true')
    parser.add_argument('--name')
    parser.add_argument('--email')
    parser.add_argument('--role', default='user', choices=('user', 'admin'))
    parser.add_argument('--limite', type=int, default=50)
    return parser.parse_args()


def _leer_password(argumentos: argparse.Namespace) -> tuple[str, bool]:
    if argumentos.password_stdin:
        password = sys.stdin.readline().rstrip('\r\n')
        if not password:
            raise ValueError('No llegó una contraseña por la entrada estándar.')
        return password, False
    if argumentos.password:
        return argumentos.password, False
    if sys.stdin.isatty():
        return getpass.getpass('Contraseña: '), False
    return generar_password(), True


def _exigir_unica(password: str, salvo_id: int | None) -> None:
    for cuenta in usuarios_activos():
        if cuenta['id'] == salvo_id:
            continue
        if verificar_password(password, cuenta['password_hash']):
            raise ValueError(f"Esa contraseña ya la usa la cuenta {cuenta['username']!r}: elige otra.")


def _imprimir_password(password: str, generada: bool) -> None:
    if generada:
        print(f'Contraseña generada: {password}')
        print('Guárdala ahora; no volverá a mostrarse.')
    else:
        print('Contraseña aplicada.')


def main() -> int:
    argumentos = _parsear()
    try:
        base_datos.inicializar()
        if argumentos.accion == 'list':
            for usuario in listar_usuarios():
                estado = 'si' if usuario['is_active'] else 'no'
                print(f"{usuario['id']:>4}  {usuario['username']:<18} {usuario['role']:<8} activa={estado}  "
                      f"último acceso={usuario['last_login_at'] or '-'}")
            return 0

        if argumentos.accion == 'log':
            for evento in eventos_recientes(max(1, min(argumentos.limite, 500))):
                resultado = 'OK' if evento['success'] else 'FALLO'
                print(f"{evento['at']} {resultado:<5} {evento['username'] or '-':<18} "
                      f"{evento['ip'] or '-':<40} {evento['reason'] or ''}")
            return 0

        if argumentos.accion == 'unlock':
            limpiar_bloqueo()
            if argumentos.cuenta:
                usuario = usuario_por_nombre(argumentos.cuenta)
                if not usuario:
                    raise ValueError(f'No existe la cuenta {argumentos.cuenta!r}.')
                limpiar_bloqueo(int(usuario['id']))
            print('Acceso desbloqueado.')
            return 0

        if not argumentos.cuenta:
            raise ValueError('Falta el nombre de la cuenta.')
        usuario = usuario_por_nombre(argumentos.cuenta)
        if argumentos.accion == 'create' and usuario:
            raise ValueError(f'La cuenta {argumentos.cuenta!r} ya existe.')
        if argumentos.accion in ('passwd',) and not usuario:
            raise ValueError(f'No existe la cuenta {argumentos.cuenta!r}.')
        if argumentos.accion not in ('create', 'passwd', 'poner'):
            raise ValueError('Acción de cuenta desconocida.')

        password, generada = _leer_password(argumentos)
        password_hash = hash_password(password)
        _exigir_unica(password, int(usuario['id']) if usuario else None)
        if usuario:
            actualizar_password(int(usuario['id']), password_hash)
            print(f"Contraseña actualizada para {usuario['username']}.")
        else:
            user_id = crear_usuario(argumentos.cuenta, password_hash,
                                    argumentos.name, argumentos.email, argumentos.role)
            print(f'Cuenta creada: {argumentos.cuenta} (id {user_id}, rol {argumentos.role}).')
        limpiar_bloqueo()
        _imprimir_password(password, generada)
        return 0
    except (ValueError, OSError) as fallo:
        print(f'Error: {fallo}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
