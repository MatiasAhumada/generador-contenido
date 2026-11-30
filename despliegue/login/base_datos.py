"""Persistencia SQLite compatible con la base de cuentas existente."""

from __future__ import annotations

import json
import os
import sqlite3
import time
from pathlib import Path
from typing import Any


RAIZ_DATOS = Path(os.environ.get('DATA_DIR') or Path(__file__).resolve().parent / 'datos')
RUTA_APP = RAIZ_DATOS / 'app.db'
RUTA_SESIONES = RAIZ_DATOS / 'sessions.db'


def _abrir(ruta: Path) -> sqlite3.Connection:
    RAIZ_DATOS.mkdir(parents=True, exist_ok=True)
    conexion = sqlite3.connect(ruta, timeout=5.0)
    conexion.row_factory = sqlite3.Row
    conexion.execute('PRAGMA journal_mode=WAL')
    conexion.execute('PRAGMA foreign_keys=ON')
    conexion.execute('PRAGMA busy_timeout=5000')
    return conexion


def inicializar() -> None:
    """Crea las mismas tablas y columnas, sin reemplazar datos del usuario."""
    with _abrir(RUTA_APP) as conexion:
        conexion.execute('PRAGMA foreign_keys=ON')
        conexion.executescript('''
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              username TEXT NOT NULL UNIQUE COLLATE NOCASE,
              display_name TEXT,
              email TEXT,
              password_hash TEXT NOT NULL,
              role TEXT NOT NULL DEFAULT 'user',
              is_active INTEGER NOT NULL DEFAULT 1,
              failed_attempts INTEGER NOT NULL DEFAULT 0,
              locked_until TEXT,
              last_login_at TEXT,
              created_at TEXT NOT NULL DEFAULT (datetime('now')),
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS login_events (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              username TEXT,
              user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
              ip TEXT,
              user_agent TEXT,
              success INTEGER NOT NULL,
              reason TEXT,
              at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE INDEX IF NOT EXISTS idx_login_events_at ON login_events(at DESC);
            CREATE TABLE IF NOT EXISTS bloqueo (
              id INTEGER PRIMARY KEY CHECK(id=1),
              failed_attempts INTEGER NOT NULL DEFAULT 0,
              locked_until TEXT,
              updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            INSERT OR IGNORE INTO bloqueo (id) VALUES (1);
        ''')
    with _abrir(RUTA_SESIONES) as conexion:
        conexion.execute('''CREATE TABLE IF NOT EXISTS sessions (
            sid TEXT PRIMARY KEY,
            sess TEXT NOT NULL,
            expired INTEGER NOT NULL
        )''')
        conexion.execute('CREATE INDEX IF NOT EXISTS idx_sessions_expired ON sessions(expired)')


def usuarios_activos() -> list[dict[str, Any]]:
    with _abrir(RUTA_APP) as conexion:
        filas = conexion.execute('SELECT * FROM users WHERE is_active=1 ORDER BY id').fetchall()
    return [dict(fila) for fila in filas]


def usuario_por_id(user_id: int) -> dict[str, Any] | None:
    with _abrir(RUTA_APP) as conexion:
        fila = conexion.execute('SELECT * FROM users WHERE id=?', (user_id,)).fetchone()
    return dict(fila) if fila else None


def listar_usuarios() -> list[dict[str, Any]]:
    with _abrir(RUTA_APP) as conexion:
        filas = conexion.execute('''SELECT id, username, display_name, email, role,
            is_active, last_login_at, created_at FROM users ORDER BY id''').fetchall()
    return [dict(fila) for fila in filas]


def usuario_por_nombre(username: str) -> dict[str, Any] | None:
    with _abrir(RUTA_APP) as conexion:
        fila = conexion.execute('SELECT * FROM users WHERE username=?', (username,)).fetchone()
    return dict(fila) if fila else None


def crear_usuario(username: str, password_hash: str, display_name: str | None,
                  email: str | None, role: str) -> int:
    with _abrir(RUTA_APP) as conexion:
        cursor = conexion.execute('''INSERT INTO users(username,display_name,email,password_hash,role)
            VALUES(?,?,?,?,?)''', (username, display_name, email, password_hash, role))
        return int(cursor.lastrowid)


def actualizar_password(user_id: int, password_hash: str) -> None:
    with _abrir(RUTA_APP) as conexion:
        conexion.execute('''UPDATE users SET password_hash=?,failed_attempts=0,locked_until=NULL,
            updated_at=datetime('now') WHERE id=?''', (password_hash, user_id))


def contar_usuarios() -> int:
    with _abrir(RUTA_APP) as conexion:
        return int(conexion.execute('SELECT COUNT(*) FROM users').fetchone()[0])


def actualizar_login(user_id: int) -> None:
    with _abrir(RUTA_APP) as conexion:
        conexion.execute('''UPDATE users SET failed_attempts=0, locked_until=NULL,
            last_login_at=datetime('now'), updated_at=datetime('now') WHERE id=?''', (user_id,))


def intento_fallido() -> int:
    with _abrir(RUTA_APP) as conexion:
        fila = conexion.execute('SELECT * FROM bloqueo WHERE id=1').fetchone()
        if fila and fila['locked_until']:
            minutos = lock_remaining_minutes(dict(fila))
            if minutos == 0:
                conexion.execute('''UPDATE bloqueo SET failed_attempts=1, locked_until=NULL,
                    updated_at=datetime('now') WHERE id=1''')
                return 1
        conexion.execute('''UPDATE bloqueo SET failed_attempts=failed_attempts+1,
            updated_at=datetime('now') WHERE id=1''')
        nuevo = conexion.execute('SELECT failed_attempts FROM bloqueo WHERE id=1').fetchone()
        return int(nuevo['failed_attempts']) if nuevo else 1


def minutos_bloqueo() -> int:
    with _abrir(RUTA_APP) as conexion:
        fila = conexion.execute('SELECT * FROM bloqueo WHERE id=1').fetchone()
    return lock_remaining_minutes(dict(fila) if fila else {})


def bloquear(minutos: int) -> None:
    with _abrir(RUTA_APP) as conexion:
        conexion.execute('''UPDATE bloqueo SET locked_until=datetime('now', ?),
            updated_at=datetime('now') WHERE id=1''', (f'+{int(minutos)} minutes',))


def limpiar_bloqueo(user_id: int | None = None) -> None:
    with _abrir(RUTA_APP) as conexion:
        conexion.execute('''UPDATE bloqueo SET failed_attempts=0, locked_until=NULL,
            updated_at=datetime('now') WHERE id=1''')
        if user_id:
            conexion.execute('''UPDATE users SET failed_attempts=0, locked_until=NULL,
                updated_at=datetime('now') WHERE id=?''', (user_id,))


def registrar_evento(username: str | None, user_id: int | None, ip: str,
                     user_agent: str, success: bool, reason: str) -> None:
    try:
        with _abrir(RUTA_APP) as conexion:
            conexion.execute('''INSERT INTO login_events
                (username,user_id,ip,user_agent,success,reason)
                VALUES (?,?,?,?,?,?)''',
                (username, user_id, ip or None, user_agent[:300], int(success), reason))
    except sqlite3.Error:
        pass


def eventos_recientes(limite: int = 100) -> list[dict[str, Any]]:
    with _abrir(RUTA_APP) as conexion:
        filas = conexion.execute('''SELECT username,ip,success,reason,at
            FROM login_events ORDER BY id DESC LIMIT ?''', (limite,)).fetchall()
    return [dict(fila) for fila in filas]


def lock_remaining_minutes(fila: dict[str, Any]) -> int:
    hasta = fila.get('locked_until')
    if not hasta:
        return 0
    with _abrir(RUTA_APP) as conexion:
        fila_tiempo = conexion.execute("SELECT CAST((julianday(?) - julianday('now')) * 1440 AS INTEGER)",
                                      (hasta,)).fetchone()
    diferencia = int(fila_tiempo[0] or 0) if fila_tiempo else 0
    return max(0, diferencia + (1 if diferencia > 0 else 0))


def guardar_sesion(session_id: str, datos: dict[str, Any], duracion_ms: int) -> None:
    caduca = int(time.time() * 1000) + duracion_ms
    serializados = json.dumps(datos, ensure_ascii=False, separators=(',', ':'))
    with _abrir(RUTA_SESIONES) as conexion:
        conexion.execute('''INSERT INTO sessions(sid,sess,expired) VALUES(?,?,?)
            ON CONFLICT(sid) DO UPDATE SET sess=excluded.sess,expired=excluded.expired''',
            (session_id, serializados, caduca))
        conexion.execute('DELETE FROM sessions WHERE expired < ?', (int(time.time() * 1000),))


def leer_sesion(session_id: str) -> dict[str, Any] | None:
    with _abrir(RUTA_SESIONES) as conexion:
        fila = conexion.execute('SELECT sess,expired FROM sessions WHERE sid=?', (session_id,)).fetchone()
        if not fila:
            return None
        if int(fila['expired']) < int(time.time() * 1000):
            conexion.execute('DELETE FROM sessions WHERE sid=?', (session_id,))
            return None
    try:
        return json.loads(fila['sess'])
    except (TypeError, json.JSONDecodeError):
        return None


def borrar_sesion(session_id: str) -> None:
    with _abrir(RUTA_SESIONES) as conexion:
        conexion.execute('DELETE FROM sessions WHERE sid=?', (session_id,))
