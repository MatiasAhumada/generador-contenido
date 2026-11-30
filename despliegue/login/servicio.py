"""Servicio Python de acceso privado y panel inicial de Delta Labs."""

from __future__ import annotations

import asyncio
import hmac
import html
import json
import os
import re
import secrets
import time
from collections import defaultdict, deque
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response

import base_datos as db
from seguridad import SENUELO, firmar_id_sesion, generar_password, hash_password, leer_id_sesion, verificar_password


APP_URL = os.environ.get('APP_URL', '').strip()
ORIGENES = [item.strip().rstrip('/') for item in
            os.environ.get('APP_ORIGENES', APP_URL).split(',') if item.strip()]
SECRETO = os.environ.get('SESSION_SECRET', '')
COOKIE = os.environ.get('SESSION_NAME', 'svi.sid')
MAX_EDAD_MS = int(os.environ.get('SESSION_MAX_AGE_MS', str(12 * 60 * 60 * 1000)))
COOKIE_SEGURA = os.environ.get('SECURE_COOKIES', 'true').lower() in ('1', 'true', 'yes', 'on')
MAX_FALLOS = int(os.environ.get('MAX_FAILED_ATTEMPTS', '8'))
MINUTOS_BLOQUEO = int(os.environ.get('LOCKOUT_MINUTES', '15'))
HOSTINGER_ID = os.environ.get('HOSTINGER_VPS_ID', '').strip()
HOST = os.environ.get('HOST', '127.0.0.1')
PUERTO = int(os.environ.get('PORT', '3000'))
RAIZ = Path(__file__).resolve().parents[2]
LOGO = Path(__file__).resolve().parent / 'assets' / 'logo-delta.png'

if len(SECRETO) < 32:
    raise RuntimeError('Falta SESSION_SECRET o tiene menos de 32 caracteres.')

db.inicializar()
app = FastAPI(title='Delta Labs · Acceso', docs_url=None, redoc_url=None)
_intentos_por_ip: dict[str, deque[float]] = defaultdict(deque)


CSS = """
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap');
:root{color-scheme:light;--fondo:#f9f9ff;--superficie:#fff;--tinta:#191b23;--suave:#625d70;--linea:#dedbea;--violeta:#541bce;--violeta2:#6d3fe6;--boton:#541bce;--realce:#eee7ff;--halo:#eee7ff;--error-fondo:#fde8e7;--error-tinta:#8c1d18;--error-linea:#f5c4c0;--exito-fondo:#e1f3eb;--exito-tinta:#147454;--sombra:#30114c12}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(circle at 8% 8%,var(--halo) 0,transparent 33%),var(--fondo);color:var(--tinta);font:16px Inter,system-ui,sans-serif}h1,h2,h3{font-family:'Plus Jakarta Sans',Inter,sans-serif}a{color:var(--violeta)}.wrap{min-height:100vh;display:grid;place-items:center;padding:24px 16px}.stack{width:min(100%,460px)}.brand{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 auto 26px}.mark{width:54px;height:54px;object-fit:contain;flex-shrink:0}.brand-text{font-size:12px;font-weight:800;letter-spacing:.16em}.brand-text small{display:block;margin-top:4px;color:var(--suave);font-size:10px;letter-spacing:.15em}.card{background:var(--superficie);border:1px solid var(--linea);border-radius:20px;padding:28px 24px;box-shadow:0 22px 70px var(--sombra)}.eyebrow{font-size:11px;letter-spacing:.15em;text-transform:uppercase;color:var(--suave);font-weight:700}.title{font-size:28px;line-height:1.2;margin:8px 0}.lead{color:var(--suave);line-height:1.6;margin:0 0 22px;font-size:14px}.field{display:grid;gap:8px;margin:18px 0}.field label{font-size:13px;font-weight:600}.field input{height:50px;border:1px solid var(--linea);border-radius:10px;padding:0 14px;background:var(--fondo);color:var(--tinta);font:inherit;outline:none}.field input:focus{border:2px solid var(--violeta);box-shadow:0 0 0 4px #6d3fe626}.button{display:inline-flex;align-items:center;justify-content:center;width:100%;min-height:48px;border:0;border-radius:10px;background:var(--boton);color:#fff;text-decoration:none;font:600 14px Inter,sans-serif;cursor:pointer;padding:0 18px}.button:hover{background:var(--violeta2)}.button.secondary{background:var(--realce);color:var(--violeta)}.error{background:var(--error-fondo);color:var(--error-tinta);border:1px solid var(--error-linea);border-radius:10px;padding:12px 14px;margin:16px 0;font-size:13px}.foot{text-align:center;margin:18px 0;color:var(--suave);font-size:12px}.help{margin-top:18px;border-top:1px solid var(--linea);padding-top:15px}.help summary{font-size:13px;font-weight:600;cursor:pointer}.help p,.help li{font-size:12px;line-height:1.6;color:var(--suave)}.help ol{padding-left:20px}.help code{color:var(--violeta);font-weight:600}.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;width:min(100%,1160px);margin:auto;padding:18px}.top .brand{justify-content:flex-start;margin:0}.portal{width:min(100%,1160px);margin:0 auto;padding:18px 16px 40px}.hero{padding:24px 0 30px}.hero h1{font-size:clamp(30px,5vw,52px);line-height:1.12;max-width:760px;margin:10px 0}.hero p{color:var(--suave);line-height:1.7;max-width:650px}.tiles{display:grid;grid-template-columns:1fr;gap:14px}.tile{background:var(--superficie);border:1px solid var(--linea);border-radius:16px;padding:20px}.tile h2{font-size:18px;margin:10px 0}.tile p{color:var(--suave);font-size:13px;line-height:1.6}.tile .icon{width:42px;height:42px;border-radius:12px;background:var(--realce);color:var(--violeta);display:grid;place-items:center;font-size:20px}.tag{display:inline-flex;padding:6px 10px;border-radius:999px;background:var(--exito-fondo);color:var(--exito-tinta);font-size:11px;font-weight:700}.who{font-size:13px;color:var(--suave)}@media(min-width:700px){.card{padding:36px}.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.portal{padding:28px 32px 54px}.hero{padding:46px 0 54px}}
"""

# La cookie coincide con la que lee el estudio en interfaz/tema.py.
CSS += """
:root[data-dl-tema="oscuro"] {
  color-scheme: dark;
  --fondo: #14111c;
  --superficie: #201b2c;
  --tinta: #f4effa;
  --suave: #bcb2cb;
  --linea: #443952;
  --violeta: #c4b2ff;
  --violeta2: #7849e2;
  --boton: #6d3bda;
  --realce: #34264a;
  --halo: #291d43;
  --error-fondo: #42242e;
  --error-tinta: #ffb2ba;
  --error-linea: #78394a;
  --exito-fondo: #19382e;
  --exito-tinta: #9be2be;
  --sombra: #0005;
}
.acceso-cabecera { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 20px; }
.acceso-cabecera .brand { margin: 0; }
.selector-tema { width: auto; min-height: 44px; }
"""

CABECERA_TEMA = '<meta name="theme-color" content="#f9f9ff"><script src="/assets/tema.js"></script>'
BOTON_TEMA = '<button class="button secondary selector-tema" type="button" data-selector-tema>Cambiar tema</button>'
SCRIPT_TEMA = """
const raiz = document.documentElement;
const cookieTema = 'delta_labs_tema';
const oscuro = document.cookie.split(';').some(cookie => cookie.trim() === cookieTema + '=oscuro');

function aplicarTema(tema) {
  raiz.dataset.dlTema = tema;
  const oscuro = tema === 'oscuro';
  document.querySelector('meta[name="theme-color"]').content = oscuro ? '#14111c' : '#f9f9ff';
  document.querySelectorAll('[data-selector-tema]').forEach(boton => {
    boton.textContent = oscuro ? 'Modo claro' : 'Modo oscuro';
  });
}

aplicarTema(oscuro ? 'oscuro' : 'claro');
document.addEventListener('DOMContentLoaded', () => aplicarTema(raiz.dataset.dlTema));
document.addEventListener('click', evento => {
  if (!evento.target.closest('[data-selector-tema]')) return;
  const tema = raiz.dataset.dlTema === 'oscuro' ? 'claro' : 'oscuro';
  document.cookie = cookieTema + '=' + tema + '; Path=/; Max-Age=31536000; SameSite=Lax'
    + (location.protocol === 'https:' ? '; Secure' : '');
  aplicarTema(tema);
});
"""


@app.middleware('http')
async def cabeceras_seguras(request: Request, call_next):
    respuesta = await call_next(request)
    respuesta.headers['Content-Security-Policy'] = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    respuesta.headers['Referrer-Policy'] = 'same-origin'
    respuesta.headers['X-Content-Type-Options'] = 'nosniff'
    respuesta.headers['X-Frame-Options'] = 'DENY'
    respuesta.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
    return respuesta


def _ip(request: Request) -> str:
    forwarded = request.headers.get('x-forwarded-for', '')
    if forwarded:
        return forwarded.split(',')[0].strip()[:80]
    return request.client.host if request.client else ''


def _sesion(request: Request) -> tuple[str | None, dict]:
    cookie = request.cookies.get(COOKIE, '')
    session_id = leer_id_sesion(cookie, SECRETO)
    if not session_id:
        return None, {}
    datos = db.leer_sesion(session_id)
    return (session_id, datos) if datos else (None, {})


def _token_csrf(sesion: dict) -> str:
    token = sesion.get('csrfToken')
    if not token:
        token = secrets.token_urlsafe(32)
        sesion['csrfToken'] = token
    return token


def _cookie(respuesta: Response, session_id: str, edad_ms: int = MAX_EDAD_MS) -> None:
    respuesta.set_cookie(COOKIE, firmar_id_sesion(session_id, SECRETO),
                         max_age=max(1, edad_ms // 1000), path='/',
                         secure=COOKIE_SEGURA, httponly=True, samesite='lax')


def _limpiar_cookie(respuesta: Response) -> None:
    respuesta.delete_cookie(COOKIE, path='/', secure=COOKIE_SEGURA,
                             httponly=True, samesite='lax')


def _sesion_json(request: Request) -> tuple[str, dict]:
    session_id, datos = _sesion(request)
    if not session_id:
        session_id, datos = secrets.token_urlsafe(32), {}
    return session_id, datos


def _origen_valido(request: Request) -> bool:
    origin = request.headers.get('origin')
    if not origin:
        return True
    try:
        origen_recibido = f'{urlsplit(origin).scheme}://{urlsplit(origin).netloc}'.lower()
        permitidos = ORIGENES or [f'{request.url.scheme}://{request.headers.get("host", "")}']
        return any(origen_recibido == f'{urlsplit(item).scheme}://{urlsplit(item).netloc}'.lower()
                   for item in permitidos)
    except ValueError:
        return False


def _csrf_valido(request: Request, sesion: dict, token: str) -> bool:
    actual = str(sesion.get('csrfToken') or '')
    return bool(actual and token and hmac.compare_digest(actual, token) and _origen_valido(request))


def destino_tras_login(crudo: str, respaldo: str) -> str:
    texto = str(crudo or '').strip()
    if not texto or not texto.startswith('/') or texto.startswith('//'):
        return respaldo
    if re.search(r'[\\\s"\'<>]', texto):
        return respaldo
    ruta = re.split('[?#]', texto, maxsplit=1)[0]
    if ruta in ('/login', '/v2/login') or '/api/' in ruta:
        return respaldo
    return texto


def _limitada(ip: str) -> bool:
    ahora = time.monotonic()
    intentos = _intentos_por_ip[ip]
    while intentos and intentos[0] < ahora - 900:
        intentos.popleft()
    if len(intentos) >= 20:
        return True
    intentos.append(ahora)
    return False


def _auditar(request: Request, username: str | None, user_id: int | None,
             success: bool, reason: str) -> None:
    db.registrar_evento(username, user_id, _ip(request), request.headers.get('user-agent', ''),
                        success, reason)


def _usuario_publico(usuario: dict) -> dict:
    return {'id': usuario['id'], 'username': usuario['username'],
            'displayName': usuario.get('display_name') or usuario['username'],
            'email': usuario.get('email'), 'role': usuario['role'],
            'lastLoginAt': usuario.get('last_login_at')}


def _cuerpo_login(error: str = '', token: str = '', destino: str = '/') -> str:
    error_html = f'<p class="error" role="alert">{html.escape(error)}</p>' if error else ''
    vps = f'https://hpanel.hostinger.com/vps/{HOSTINGER_ID}/overview' \
        if re.fullmatch(r'\d{1,12}', HOSTINGER_ID) else 'https://hpanel.hostinger.com/vps'
    return f'''<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><title>Acceso · Delta Labs</title>
{CABECERA_TEMA}<style>{CSS}</style></head><body><main class="wrap"><div class="stack">
<div class="acceso-cabecera">
<div class="brand"><img class="mark" src="/assets/logo-delta.png" alt="">
<div class="brand-text">DELTA LABS<small>VIDEO STUDIO</small></div></div>{BOTON_TEMA}</div>
<section class="card"><span class="eyebrow">Acceso privado</span><h1 class="title">Tu espacio de trabajo</h1>
<p class="lead">Inicia sesión para continuar con tus proyectos audiovisuales.</p>{error_html}
<form action="/api/login" method="post" autocomplete="on">
<input type="hidden" name="_csrf" value="{html.escape(token, quote=True)}">
<input type="hidden" name="next" value="{html.escape(destino, quote=True)}">
<div class="field"><label for="password">Contraseña</label><input autofocus required type="password" id="password" name="password" autocomplete="current-password"></div>
<button class="button" type="submit">Entrar a Delta Labs</button></form>
<details class="help"><summary>¿Olvidaste tu contraseña?</summary>
<p>La copia se encuentra en el servidor y se consulta desde la consola web del panel de Hostinger.</p>
<ol><li>Abre <a href="{vps}" target="_blank" rel="noopener">tu VPS en Hostinger</a> y entra a Consola web.</li>
<li>Inicia con root y ejecuta <code>estudio-clave</code> para volver a mostrar la clave.</li></ol></details>
</section><p class="foot">Acceso privado · Delta Labs Video Studio</p></div></main></body></html>'''


@app.get('/assets/logo-delta.png')
def logo_delta() -> FileResponse:
    return FileResponse(LOGO, media_type='image/png', headers={'Cache-Control': 'public, max-age=604800'})


@app.get('/assets/tema.js')
def script_tema() -> Response:
    return Response(SCRIPT_TEMA, media_type='text/javascript')


@app.get('/api/csrf')
async def csrf(request: Request) -> JSONResponse:
    session_id, sesion = _sesion_json(request)
    datos = {'ok': True, 'csrfToken': _token_csrf(sesion),
             'recuperacion': {'panel': f'https://hpanel.hostinger.com/vps/{HOSTINGER_ID}/overview'
                              if re.fullmatch(r'\d{1,12}', HOSTINGER_ID) else ''}}
    db.guardar_sesion(session_id, sesion, MAX_EDAD_MS)
    respuesta = JSONResponse(datos)
    _cookie(respuesta, session_id)
    return respuesta


@app.post('/api/login')
async def login(request: Request) -> Response:
    es_json = 'application/json' in request.headers.get('content-type', '')
    if es_json:
        try:
            cuerpo = await request.json()
        except (json.JSONDecodeError, UnicodeDecodeError):
            cuerpo = {}
    else:
        form = await request.form()
        cuerpo = dict(form)
    session_id, sesion = _sesion_json(request)
    token = str(request.headers.get('x-csrf-token') or cuerpo.get('_csrf') or '')
    destino = destino_tras_login(str(cuerpo.get('next') or ''),
                                 '/v2/' if request.url.path.startswith('/v2/') else '/')
    respuesta: Response

    def fallo_http(status: int, mensaje: str) -> Response:
        if es_json or 'application/json' in request.headers.get('accept', ''):
            return JSONResponse({'ok': False, 'error': mensaje}, status_code=status)
        return HTMLResponse(_cuerpo_login(mensaje, _token_csrf(sesion), destino), status_code=status)

    if not _csrf_valido(request, sesion, token):
        respuesta = fallo_http(403, 'Recarga la página e inténtalo de nuevo.')
        db.guardar_sesion(session_id, sesion, MAX_EDAD_MS)
        _cookie(respuesta, session_id)
        return respuesta
    if _limitada(_ip(request)):
        respuesta = fallo_http(429, 'Demasiados intentos desde esta IP. Espera 15 minutos e inténtalo de nuevo.')
        db.guardar_sesion(session_id, sesion, MAX_EDAD_MS)
        _cookie(respuesta, session_id)
        return respuesta

    password = str(cuerpo.get('password') or '')
    if not password:
        _auditar(request, None, None, False, 'campos_vacios')
        respuesta = fallo_http(400, 'Escribe la contraseña.')
        db.guardar_sesion(session_id, sesion, MAX_EDAD_MS)
        _cookie(respuesta, session_id)
        return respuesta
    bloqueado = db.minutos_bloqueo()
    if bloqueado > 0:
        _auditar(request, None, None, False, 'acceso_bloqueado')
        respuesta = fallo_http(429, f'Acceso bloqueado temporalmente. Vuelve a intentarlo en {bloqueado} min.')
        db.guardar_sesion(session_id, sesion, MAX_EDAD_MS)
        _cookie(respuesta, session_id)
        return respuesta

    cuentas = db.usuarios_activos()
    elegida = None
    if not cuentas:
        await asyncio.to_thread(verificar_password, password, SENUELO)
    for cuenta in cuentas:
        coincide = await asyncio.to_thread(verificar_password, password, cuenta.get('password_hash', ''))
        if coincide and elegida is None:
            elegida = cuenta
    if not elegida:
        intentos = db.intento_fallido()
        mensaje = 'Contraseña incorrecta.'
        if intentos >= MAX_FALLOS:
            db.bloquear(MINUTOS_BLOQUEO)
            mensaje = f'Demasiados intentos fallidos. Acceso bloqueado {MINUTOS_BLOQUEO} minutos.'
        _auditar(request, None, None, False, 'password_incorrecta' if cuentas else 'sin_cuentas')
        respuesta = fallo_http(401, mensaje)
        db.guardar_sesion(session_id, sesion, MAX_EDAD_MS)
        _cookie(respuesta, session_id)
        return respuesta

    db.actualizar_login(int(elegida['id']))
    db.limpiar_bloqueo()
    _auditar(request, elegida['username'], int(elegida['id']), True, 'ok')
    nueva_id = secrets.token_urlsafe(32)
    nueva_sesion = {'userId': int(elegida['id']), 'username': elegida['username'],
                    'loggedInAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                    'csrfToken': secrets.token_urlsafe(32)}
    db.guardar_sesion(nueva_id, nueva_sesion, MAX_EDAD_MS)
    if es_json or 'application/json' in request.headers.get('accept', ''):
        respuesta = JSONResponse({'ok': True, 'redirect': destino,
                                  'user': _usuario_publico(elegida)})
    else:
        respuesta = RedirectResponse(destino, status_code=303)
    _cookie(respuesta, nueva_id)
    return respuesta


@app.post('/api/logout')
async def logout(request: Request) -> Response:
    session_id, sesion = _sesion(request)
    form = await request.form() if 'application/x-www-form-urlencoded' in request.headers.get('content-type', '') else {}
    token = str(request.headers.get('x-csrf-token') or form.get('_csrf') or '')
    if not _csrf_valido(request, sesion, token):
        return JSONResponse({'ok': False, 'error': 'Token de seguridad caducado.'}, status_code=403)
    if session_id:
        db.borrar_sesion(session_id)
    es_json = 'application/json' in request.headers.get('accept', '')
    respuesta = JSONResponse({'ok': True, 'redirect': '/login'}) if es_json else RedirectResponse('/login', status_code=303)
    _limpiar_cookie(respuesta)
    return respuesta


@app.get('/api/me')
async def quien_soy(request: Request) -> Response:
    _, sesion = _sesion(request)
    usuario = db.usuario_por_id(int(sesion.get('userId') or 0)) if sesion.get('userId') else None
    if not usuario or not usuario.get('is_active'):
        return JSONResponse({'ok': False, 'error': 'No has iniciado sesión.'}, status_code=401)
    return JSONResponse({'ok': True, 'user': _usuario_publico(usuario),
                         'loggedInAt': sesion.get('loggedInAt')})


@app.get('/api/_auth')
async def comprobar_acceso(request: Request) -> Response:
    _, sesion = _sesion(request)
    usuario_id = sesion.get('userId')
    usuario = db.usuario_por_id(int(usuario_id)) if usuario_id else None
    if not usuario or not usuario.get('is_active'):
        return Response(status_code=401)
    return Response(status_code=200, headers={'X-Studio-User': usuario['username']})


@app.get('/api/health')
async def salud() -> dict:
    return {'ok': True, 'service': 'delta-labs-access', 'users': db.contar_usuarios()}


@app.get('/')
async def raiz(request: Request) -> RedirectResponse:
    _, sesion = _sesion(request)
    return RedirectResponse('/studio' if sesion.get('userId') else '/login', status_code=303)


@app.get('/login', response_class=HTMLResponse)
@app.get('/v2/login', response_class=HTMLResponse)
async def pagina_login(request: Request, next: str = '/') -> Response:
    session_id, sesion = _sesion_json(request)
    if sesion.get('userId'):
        user = db.usuario_por_id(int(sesion['userId']))
        if user and user.get('is_active'):
            destino = destino_tras_login(next, '/v2/' if request.url.path.startswith('/v2/') else '/')
            return RedirectResponse(destino, status_code=303)
    token = _token_csrf(sesion)
    db.guardar_sesion(session_id, sesion, MAX_EDAD_MS)
    respuesta = HTMLResponse(_cuerpo_login(token=token,
                            destino=destino_tras_login(next, '/v2/' if request.url.path.startswith('/v2/') else '/')))
    _cookie(respuesta, session_id)
    return respuesta


@app.get('/studio', response_class=HTMLResponse)
async def pagina_portal(request: Request) -> Response:
    session_id, sesion = _sesion(request)
    user = db.usuario_por_id(int(sesion.get('userId') or 0)) if sesion.get('userId') else None
    if not user or not user.get('is_active'):
        return RedirectResponse('/login?next=%2Fstudio', status_code=303)
    token = _token_csrf(sesion)
    db.guardar_sesion(session_id or '', sesion, MAX_EDAD_MS)
    nombre = html.escape(user.get('display_name') or user['username'])
    hora = html.escape(str(sesion.get('loggedInAt') or ''))
    contenido = f'''<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><title>Studio privado · Delta Labs</title>{CABECERA_TEMA}<style>{CSS}</style></head>
<body><header class="top"><a class="brand" href="/studio"><img class="mark" src="/assets/logo-delta.png" alt=""><span class="brand-text">DELTA LABS<small>VIDEO STUDIO</small></span></a>
<span class="who">{nombre}</span>{BOTON_TEMA}<form action="/api/logout" method="post"><input type="hidden" name="_csrf" value="{html.escape(token, quote=True)}"><button class="button secondary" type="submit">Cerrar sesión</button></form></header>
<main class="portal"><section class="hero"><span class="eyebrow">Studio privado</span><h1>Bienvenido a tu espacio creativo.</h1><p>Tu entorno de trabajo de Delta Labs para llevar cada pieza desde el encargo hasta el video final.</p><span class="tag">Sesión activa · {hora}</span></section>
<section class="tiles"><article class="tile"><div class="icon">▣</div><h2>Producción de video</h2><p>Guion, locución, planos, música y montaje en un flujo operativo conectado.</p><a class="button" href="/">Abrir Video Studio</a></article>
<article class="tile"><div class="icon">⚙</div><h2>Acceso protegido</h2><p>La sesión está protegida por una cookie HttpOnly y caduca automáticamente.</p><span class="tag">Cuenta: {html.escape(user['username'])}</span></article></section>
<p class="foot">Delta Labs · evolución precisa para cada idea</p></main></body></html>'''
    respuesta = HTMLResponse(contenido)
    _cookie(respuesta, session_id or '')
    return respuesta


@app.get('/{ruta:path}', response_class=HTMLResponse)
async def pagina_no_encontrada(ruta: str) -> Response:
    del ruta
    return HTMLResponse(f'''<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No encontrado · Delta Labs</title>{CABECERA_TEMA}<style>{CSS}</style></head><body><main class="wrap"><section class="card"><span class="eyebrow">404 · Delta Labs</span><h1 class="title">Esta dirección no existe.</h1><a class="button" href="/login">Volver al acceso</a>{BOTON_TEMA}</section></main></body></html>''', status_code=404)


if __name__ == '__main__':
    import uvicorn
    uvicorn.run(app, host=HOST, port=PUERTO, log_level='info')
