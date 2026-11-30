"""Primera superficie Python para el flujo operativo del estudio."""

from __future__ import annotations

from pathlib import Path
from typing import Any
import json
import copy
import importlib
from urllib.parse import quote

from nicegui import app, ui
from nicegui.events import UploadEventArguments

from interfaz.api import ErrorInterfaz, pedir, subir_imagen
from interfaz.tema import aplicar_tema, barra_regreso, selector_tema


PASOS_UI = [
    ('encargo', 'Encargo', 'Define la idea, el estilo y el material.'),
    ('guion', 'Guion', 'Prepara y ajusta la narración.'),
    ('voz', 'Voz', 'Genera y revisa la toma de voz.'),
    ('imagenes', 'Imágenes', 'Construye y afina cada plano.'),
    ('video', 'Vídeo', 'Monta, reproduce y revisa el resultado.'),
]
PASO_DETALLE_UI = {'encargo': 'ingesta', 'guion': 'guion', 'voz': 'voz',
                   'imagenes': 'assets', 'video': 'render'}

app.add_static_file(local_file=Path(__file__).resolve().parent / 'recursos' / 'logo-delta.png',
                    url_path='/brand/logo-delta.png')


def _estado_css(estado: str) -> str:
    """Traduce los estados del grafo a las variantes visuales de marca."""
    if estado == 'listo':
        return 'dl-status dl-status--ok'
    if estado == 'ejecutando':
        return 'dl-status dl-status--running'
    if estado == 'error':
        return 'dl-status dl-status--error'
    if estado == 'obsoleto':
        return 'dl-status dl-status--stale'
    return 'dl-status dl-status--pending'


def _estado_texto(estado: str) -> str:
    etiquetas = {
        'listo': 'Al día',
        'ejecutando': 'En proceso',
        'error': 'Necesita atención',
        'obsoleto': 'Por actualizar',
        'bloqueado': 'Bloqueado',
        'pendiente': 'Sin generar',
    }
    return etiquetas.get(estado, 'Sin generar')


def _estado_pestana(pestana: str, estados: dict[str, str]) -> str:
    """Resume los pasos del grafo que componen una estación visible."""
    mapa = {
        'encargo': ('ingesta', 'brief'),
        'guion': ('guion',),
        'voz': ('voz', 'revision_audio'),
        'imagenes': ('assets',),
        'video': ('callouts', 'render'),
    }
    prioridad = ('error', 'ejecutando', 'obsoleto', 'bloqueado', 'pendiente', 'listo')
    encontrados = [estados.get(paso, 'pendiente') for paso in mapa.get(pestana, ())]
    return next((estado for estado in prioridad if estado in encontrados), 'pendiente')


def _boton_asistente(pid: str = '') -> None:
    """Abre el asistente del motor sin exponer secretos ni lanzar llamadas solo."""
    async def abrir() -> None:
        try:
            estado = await pedir('/api/asistente')
        except ErrorInterfaz as fallo:
            ui.notify(str(fallo), type='negative')
            return
        with ui.dialog() as dialogo, ui.card().classes('dl-card w-full max-w-2xl p-4 sm:p-6'):
            with ui.row().classes('w-full items-center justify-between gap-3'):
                with ui.column().classes('gap-0'):
                    ui.label('Asistente Delta Labs').classes('dl-display text-xl font-bold')
                    ui.label(estado.get('motivo') or 'Tu sesión de Codex, el proyecto y el estado visible del flujo.') \
                        .classes('dl-muted text-xs leading-5')
                ui.button(icon='close', on_click=dialogo.close).props('flat round')
            historial = ui.column().classes('max-h-[52vh] w-full gap-3 overflow-y-auto py-4')
            caja = ui.textarea('Escribe una pregunta', placeholder='¿Qué está pasando en este paso?') \
                .props('autogrow').classes('dl-input w-full')
            id_charla: str | None = None

            async def pintar() -> None:
                if not id_charla:
                    return
                try:
                    charla = await pedir(f'/api/asistente/charlas/{id_charla}')
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')
                    return
                historial.clear()
                with historial:
                    for turno in charla.get('turnos', []):
                        quien = 'Tú' if turno.get('quien') == 'usuario' else 'Delta Labs'
                        with ui.card().classes('dl-turno w-full p-3'):
                            ui.label(quien).classes('dl-accent text-xs font-bold')
                            ui.label(str(turno.get('texto') or 'Pensando…')).classes('whitespace-pre-wrap text-sm leading-6')
                if charla.get('ocupada'):
                    ui.timer(1.5, pintar, once=True)

            async def nueva() -> None:
                nonlocal id_charla
                try:
                    respuesta = await pedir('/api/asistente/charlas', 'POST', {})
                    id_charla = str(respuesta.get('id') or '')
                    await pintar()
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            async def enviar() -> None:
                if not str(caja.value or '').strip():
                    return
                if not estado.get('listo') and not estado.get('simulado'):
                    ui.notify(str(estado.get('motivo') or 'Conecta Codex antes de preguntar.'), type='warning')
                    return
                if not id_charla:
                    await nueva()
                try:
                    await pedir(f'/api/asistente/charlas/{id_charla}/mensajes', 'POST', {
                        'texto': str(caja.value).strip(), 'proyecto': pid,
                        'pantalla': {'pestana': 'asistente'}})
                    caja.value = ''
                    await pintar()
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            with ui.row().classes('w-full flex-wrap justify-between gap-2'):
                ui.button('Nueva charla', icon='add_comment', on_click=nueva).props('flat') \
                    .classes('dl-secondary px-3')
                ui.button('Enviar', icon='send', on_click=enviar).classes('dl-primary px-4')
            await nueva()
        dialogo.open()

    ui.button(icon='forum', on_click=abrir).props('round').classes(
        'fixed bottom-5 right-5 z-50 h-14 w-14 shadow-lg dl-primary')


def _archivos_en(valor: Any, ruta: str = '') -> list[tuple[str, str]]:
    """Encuentra salidas reproducibles dentro de los manifiestos del motor."""
    soportadas = {'.png', '.jpg', '.jpeg', '.webp', '.mp4', '.webm', '.wav', '.mp3', '.m4a', '.ogg'}
    encontrados: list[tuple[str, str]] = []
    if isinstance(valor, dict):
        for clave, item in valor.items():
            encontrados.extend(_archivos_en(item, f'{ruta}.{clave}' if ruta else str(clave)))
    elif isinstance(valor, list):
        for indice, item in enumerate(valor):
            encontrados.extend(_archivos_en(item, f'{ruta}[{indice}]'))
    elif isinstance(valor, str) and Path(valor).suffix.lower() in soportadas:
        if (not valor.startswith(('http://', 'https://', '/'))
                and not Path(valor).is_absolute() and '..' not in Path(valor).parts):
            encontrados.append((ruta, valor.replace('\\', '/')))
    return encontrados


def _montar_editor_params(params: dict[str, Any]):
    """Genera controles Python según el tipo de cada parámetro del paso."""
    editores: dict[str, tuple[str, Any, Any]] = {}
    with ui.grid(columns=1).classes('w-full gap-3 sm:grid-cols-2'):
        for clave, valor in params.items():
            etiqueta = str(clave).replace('_', ' ').capitalize()
            if isinstance(valor, bool):
                control = ui.switch(etiqueta, value=valor).classes('py-2')
                editores[clave] = ('bool', control, None)
            elif isinstance(valor, (int, float)):
                control = ui.number(etiqueta, value=valor).classes('dl-input w-full')
                editores[clave] = ('number', control, type(valor))
            elif isinstance(valor, str) and len(valor) <= 160 and '\n' not in valor:
                control = ui.input(etiqueta, value=valor).classes('dl-input w-full')
                editores[clave] = ('text', control, None)
            elif isinstance(valor, str):
                control = ui.textarea(etiqueta, value=valor).props('autogrow').classes('dl-input w-full')
                editores[clave] = ('text', control, None)
            else:
                control = ui.textarea(etiqueta + ' · JSON',
                                      value=json.dumps(valor, ensure_ascii=False, indent=2)) \
                    .props('autogrow spellcheck=false').classes('dl-input w-full font-mono text-xs')
                editores[clave] = ('json', control, None)

    def leer() -> dict[str, Any]:
        salida: dict[str, Any] = {}
        for clave, (tipo, control, original) in editores.items():
            valor = control.value
            if tipo == 'json':
                salida[clave] = json.loads(str(valor or 'null'))
            elif tipo == 'number':
                salida[clave] = original(valor) if valor is not None else None
            else:
                salida[clave] = valor
        return salida

    return leer


def _params_iniciales(paso: str, actuales: dict[str, Any]) -> dict[str, Any]:
    """Completa proyectos nuevos con los defaults que declara cada paso."""
    modulos = {
        'ingesta': 'pasos.p1_ingesta', 'brief': 'pasos.p2_brief',
        'guion': 'pasos.p3_guion', 'revision_audio': 'pasos.p5_revision_audio',
        'assets': 'pasos.p6_assets', 'callouts': 'pasos.p7_callouts',
        'render': 'pasos.p8_render',
    }
    base: dict[str, Any] = {}
    modulo = modulos.get(paso)
    if modulo:
        try:
            base = copy.deepcopy(getattr(importlib.import_module(modulo), 'PARAMS_POR_DEFECTO', {}))
        except (ImportError, AttributeError):
            base = {}
    base.update(actuales if isinstance(actuales, dict) else {})
    return base


async def _proyectos() -> list[dict[str, Any]]:
    respuesta = await pedir('/api/proyectos')
    return respuesta.get('proyectos', [])


def _nuevo_estilo(recargar, catalogo: dict[str, Any]) -> None:
    """Crea un estilo Delta Labs usando las mismas tareas de canal del motor."""
    imagenes: list[str] = []
    idiomas = catalogo.get('idiomas') or [{'valor': 'es', 'nombre': 'Español'}]
    ritmos = catalogo.get('ritmos') or []
    opciones_idioma = {item['valor']: item['nombre'] for item in idiomas}
    opciones_ritmo = {item['id']: item['nombre'] for item in ritmos}
    ritmo_default = catalogo.get('ritmo_por_defecto') or next(iter(opciones_ritmo), None)

    with ui.dialog() as dialog, ui.card().classes('dl-card w-full max-w-2xl p-5 sm:p-7'):
        ui.label('Nuevo estilo de canal').classes('dl-display text-2xl font-bold')
        ui.label('Define una identidad visual y narrativa que puedas reutilizar en tus videos.') \
            .classes('dl-muted text-sm leading-6')
        nombre = ui.input('Nombre del estilo', placeholder='Ej. Delta Labs · Editorial').classes('dl-input w-full')
        tono = ui.textarea('Tono del guion', placeholder='Cómo quieres que suene la narración…') \
            .props('autogrow').classes('dl-input w-full')
        voz = ui.textarea('Descripción de la voz', placeholder='Grave, pausada, cercana…') \
            .props('autogrow').classes('dl-input w-full')
        voz_id = ui.input('ID de tu voz en Cartesia', placeholder='Opcional').classes('dl-input w-full')
        estilo_prompt = ui.textarea('Indicaciones visuales (opcional)',
                                    placeholder='Qué debe mantenerse o cambiar en las referencias…') \
            .props('autogrow').classes('dl-input w-full')
        idioma = ui.select(opciones_idioma, value='es', label='Idioma').classes('dl-input w-full')
        ritmo = ui.select(opciones_ritmo, value=ritmo_default, label='Ritmo de edición').classes('dl-input w-full')
        ui.label('Imágenes que representan el estilo').classes('mt-2 text-sm font-semibold')
        ui.label(f"Sube hasta {catalogo.get('max_imagenes_estilo', 24)} referencias en PNG, JPG o WebP.") \
            .classes('dl-muted text-xs')
        lista_imagenes = ui.label('Aún no hay imágenes.').classes('dl-muted text-xs')

        async def cargar_imagen(evento: UploadEventArguments) -> None:
            try:
                respuesta = await subir_imagen(evento.file.name, await evento.file.read(),
                                               evento.file.content_type or 'application/octet-stream')
                nuevas = [str(ficha.get('nombre')) for ficha in respuesta.get('imagenes', [])]
                imagenes.extend(nuevas)
                lista_imagenes.set_text(f'{len(imagenes)} imagen(es) preparadas para el estilo.')
                for aviso in respuesta.get('avisos', []):
                    ui.notify(str(aviso), type='warning')
            except ErrorInterfaz as fallo:
                ui.notify(str(fallo), type='negative')

        ui.upload(on_upload=cargar_imagen, multiple=True, auto_upload=True,
                  max_files=int(catalogo.get('max_imagenes_estilo', 24)),
                  max_file_size=10 * 1024 * 1024, label='Elegir imágenes') \
            .props('accept=.png,.jpg,.jpeg,.webp').classes('w-full')

        def encargo() -> dict[str, Any]:
            return {'nombre': str(nombre.value or '').strip(),
                    'idioma': idioma.value or 'es', 'ritmo': ritmo.value or ritmo_default,
                    'estilo_imagenes': list(imagenes),
                    'estilo_prompt': str(estilo_prompt.value or '').strip(),
                    'tono_prompt': str(tono.value or '').strip(),
                    'voz_prompt': str(voz.value or '').strip() or
                    ('Usar mi voz con un tono natural y cercano.' if voz_id.value else ''),
                    'voz_id': str(voz_id.value or '').strip()}

        async def planificar() -> None:
            try:
                respuesta = await pedir('/api/presets-light/plan', 'POST', encargo())
                plan = respuesta.get('plan') or {}
                tareas = plan.get('tareas') or []
                segundos = float(plan.get('segundos') or 0)
                nombres_tareas = ', '.join(str(tarea.get('nombre') or tarea.get('id')) for tarea in tareas)
                confirmacion = ui.dialog()
                with confirmacion, ui.card().classes('dl-card w-full max-w-lg p-6'):
                    ui.label('Revisa el plan').classes('dl-display text-xl font-bold')
                    ui.label(f"{len(tareas)} tareas · {len(imagenes)} referencias · ~{max(1, round(segundos / 60))} min") \
                        .classes('mt-2 text-sm font-semibold')
                    ui.label(nombres_tareas or 'El motor no devolvió tareas para este estilo.') \
                        .classes('dl-muted text-xs leading-5')
                    ui.label('La estimación de tiempo usa el historial del motor. Los costes dependen de las tareas que el servidor confirme.') \
                        .classes('dl-muted mt-2 text-xs leading-5')

                    async def generar_estilo() -> None:
                        try:
                            salida = await pedir('/api/presets-light', 'POST', encargo())
                            trabajo_id = str(salida.get('trabajo_id') or '')
                            confirmacion.close()
                            dialog.close()
                            ui.notify('El estilo se está generando.', type='positive')
                            ui.navigate.to(f'/trabajo/{trabajo_id}')
                        except ErrorInterfaz as fallo:
                            ui.notify(str(fallo), type='negative')

                    with ui.row().classes('mt-4 w-full justify-end gap-2'):
                        ui.button('Volver', on_click=confirmacion.close).props('flat').classes('dl-secondary px-4')
                        ui.button('Generar estilo', icon='auto_awesome', on_click=generar_estilo) \
                            .classes('dl-primary px-4')
                confirmacion.open()
            except ErrorInterfaz as fallo:
                ui.notify(str(fallo), type='negative')

        with ui.row().classes('mt-4 w-full justify-end gap-2'):
            ui.button('Cancelar', on_click=dialog.close).props('flat').classes('dl-secondary px-4')
            ui.button('Revisar plan', icon='fact_check', on_click=planificar).classes('dl-primary px-4')
    dialog.open()


async def _nuevo_video(estilos: list[dict[str, Any]], elegido: str = '') -> None:
    """Convierte el encargo en un proyecto y arranca la escritura."""
    try:
        catalogo = await pedir('/api/ajustes-cli')
    except ErrorInterfaz as fallo:
        ui.notify(str(fallo), type='negative')
        return
    opciones_estilo = {str(e['id']): e['nombre'] for e in estilos}
    modelos = {m['id']: m['nombre'] for m in catalogo['modelos']}
    esfuerzos = {e['id']: e['nombre'] for e in catalogo['esfuerzos']}
    defecto = catalogo['por_defecto']
    with ui.dialog() as dialog, ui.card().classes('dl-card w-full max-w-lg p-5 sm:p-7'):
        ui.label('Creá tu próximo video').classes('dl-display text-2xl font-bold')
        material = ui.textarea('Idea o material', placeholder='Ej. Una tienda pierde pedidos por atender todo desde WhatsApp…') \
            .props('autogrow').classes('dl-input w-full')
        estilo = ui.select({'': 'Elegir después', **opciones_estilo}, label='Estilo y voz',
                           value=elegido).classes('dl-input w-full')
        with ui.grid(columns=1).classes('w-full gap-2 sm:grid-cols-2'):
            modelo = ui.select(modelos, value=defecto['modelo'], label='Modelo de Codex') \
                .classes('dl-input w-full')
            esfuerzo = ui.select(esfuerzos, value=defecto['esfuerzo'], label='Razonamiento') \
                .classes('dl-input w-full')
            formato = ui.select({'vertical': 'Vertical · 9:16', 'horizontal': 'Horizontal · 16:9'},
                                 value='vertical', label='Formato').classes('dl-input w-full')
            duracion = ui.number('Duración (segundos)', value=30, min=10, max=3600, step=5) \
                .classes('dl-input w-full')
        with ui.expansion('Más opciones').classes('w-full'):
            nombre = ui.input('Nombre del video', placeholder='Opcional').classes('dl-input w-full')
            guion_propio = ui.switch('El material ya es el guion')
            indicaciones = ui.textarea('Indicaciones para el guion').classes('dl-input w-full')

        async def crear() -> None:
            idea = str(material.value or '').strip()
            if not idea:
                ui.notify('Describe el material antes de crear el video.', type='warning')
                return
            segundos = int(duracion.value or 30)
            if not 10 <= segundos <= 3600:
                ui.notify('La duración debe estar entre 10 y 3600 segundos.', type='warning')
                return
            boton.disable()
            nuevo_pid = ''
            try:
                ruta = (f'/api/presets-light/{estilo.value}/video'
                        if estilo.value else '/api/proyectos')
                titulo = str(nombre.value or '').strip() or ' '.join(idea.split())[:60]
                if not any(letra.isalnum() for letra in titulo):
                    titulo = 'Nuevo video Delta Labs'
                resultado = await pedir(ruta, 'POST', {
                    'nombre': titulo,
                    'duracion_objetivo_s': segundos,
                    'formato': formato.value,
                    'material': idea,
                    'modelo': modelo.value,
                    'esfuerzo': esfuerzo.value,
                    'perfil': 'delta_corto' if segundos <= 90 else '',
                    'guion_propio': bool(guion_propio.value),
                    'indicaciones': str(indicaciones.value or '').strip(),
                })
                nuevo_pid = str((resultado.get('proyecto') or {}).get('id') or '')
                if not nuevo_pid:
                    raise ErrorInterfaz('El motor no devolvió el proyecto creado.')
                trabajo = await pedir(f'/api/proyectos/{nuevo_pid}/generar', 'POST',
                                      {'tanda': 'guion', 'modo': 'pendientes'})
                dialog.close()
                ui.navigate.to(f"/trabajo/{trabajo['trabajo_id']}")
            except ErrorInterfaz as fallo:
                ui.notify(str(fallo), type='negative')
                if nuevo_pid:
                    dialog.close()
                    ui.navigate.to(f'/proyecto/{nuevo_pid}')
            finally:
                boton.enable()

        with ui.row().classes('mt-4 w-full justify-end gap-2'):
            ui.button('Cancelar', on_click=dialog.close).props('flat').classes('dl-secondary px-4')
            boton = ui.button('Escribir guion', icon='edit_note', on_click=crear).classes('dl-primary px-4')
    dialog.open()


@ui.page('/')
async def pagina_estudio() -> None:
    """Pinta la galería de proyectos con componentes definidos en Python."""
    modo = aplicar_tema()
    proyectos: list[dict[str, Any]] = []
    catalogo: dict[str, Any] = {}
    error = ''
    try:
        proyectos = await _proyectos()
    except ErrorInterfaz as fallo:
        error = str(fallo)
    try:
        catalogo = await pedir('/api/presets-light')
    except ErrorInterfaz as fallo:
        if not error:
            error = str(fallo)

    async def recargar(nuevo_pid: str | None = None) -> None:
        ui.navigate.to(f'/proyecto/{nuevo_pid}' if nuevo_pid else '/')

    estilos = catalogo.get('presets', [])

    async def crear_video() -> None:
        await _nuevo_video(estilos)

    with ui.element('div').classes('dl-topbar w-full'):
        with ui.row().classes('dl-shell items-center justify-between gap-2'):
            with ui.row().classes('flex-nowrap items-center gap-2'):
                ui.image('/brand/logo-delta.png').props('fit=contain').classes('h-10 w-10 shrink-0')
                with ui.column().classes('gap-0'):
                    ui.label('DELTA LABS').classes('text-xs font-extrabold tracking-[.16em]')
                    ui.label('VIDEO STUDIO').classes('dl-muted text-[10px] font-semibold tracking-[.12em]')
            with ui.row().classes('flex-nowrap items-center gap-1 sm:gap-2'):
                selector_tema(modo)
                ui.button('Configuración', icon='tune', on_click=lambda: ui.navigate.to('/configuracion')) \
                    .props('flat dense').classes('dl-mobile-hide')
                ui.button('Nuevo video', icon='add', on_click=crear_video).classes('dl-primary px-3 sm:px-4')

    with ui.element('main').classes('dl-shell'):
        with ui.row().classes('w-full items-end justify-between gap-4 py-5 sm:py-8'):
            with ui.column().classes('max-w-2xl gap-2'):
                ui.label('ESTUDIO CREATIVO').classes('dl-eyebrow')
                ui.label('Ideas claras. Videos listos.').classes('dl-display text-3xl font-bold leading-tight sm:text-5xl')
                ui.label('Tu espacio de trabajo para convertir una idea en una pieza audiovisual, paso a paso.') \
                    .classes('dl-muted max-w-xl text-sm leading-6 sm:text-base')
            with ui.column().classes('dl-mobile-hide dl-card dl-hero-grid min-w-52 items-start p-4'):
                ui.label(f'{len(proyectos)} proyectos').classes('text-xl font-bold')
                ui.label('Todos tus procesos, en un solo lugar').classes('dl-muted text-xs')

        if error:
            with ui.card().classes('dl-card dl-error-card w-full p-5'):
                ui.label('No pudimos cargar tus proyectos').classes('text-lg font-semibold')
                ui.label(error).classes('dl-muted')
                ui.button('Reintentar', on_click=lambda: ui.navigate.to('/')).classes('dl-secondary px-4')

        with ui.row().classes('w-full items-center justify-between gap-3 pb-3'):
            with ui.column().classes('gap-0'):
                ui.label('Tus estilos').classes('dl-display text-xl font-bold sm:text-2xl')
                ui.label('Identidades visuales y narrativas para repetir un resultado consistente.') \
                    .classes('dl-muted text-sm')
            ui.button('Nuevo estilo', icon='add', on_click=lambda: _nuevo_estilo(recargar, catalogo)) \
                .classes('dl-secondary px-4')

        if estilos:
            with ui.grid(columns=1).classes('mb-8 w-full gap-4 sm:grid-cols-2 xl:grid-cols-3'):
                for estilo in estilos:
                    estilo_id = str(estilo.get('id') or '')
                    with ui.card().classes('dl-card w-full overflow-hidden p-0'):
                        if estilo.get('hay_miniatura'):
                            ui.image(f'/api/presets-canal/{estilo_id}/miniatura') \
                                .classes('h-40 w-full object-cover sm:h-48')
                        with ui.column().classes('w-full gap-2 p-4 sm:p-5'):
                            ui.label(estilo.get('nombre') or estilo_id).classes('truncate text-base font-bold')
                            datos_estilo = estilo.get('datos') or {}
                            origen = datos_estilo.get('origen') or {}
                            ui.label(str(estilo.get('nota') or origen.get('tono_prompt') or 'Estilo listo para usar.')) \
                                .classes('dl-muted line-clamp-2 min-h-10 text-xs leading-5')
                            with ui.row().classes('mt-1 w-full gap-2'):
                                ui.button('Crear video', icon='movie_creation',
                                          on_click=lambda id_estilo=estilo_id:
                                          _nuevo_video(estilos, id_estilo)) \
                                    .classes('dl-primary grow')
                                ui.button(icon='open_in_new',
                                          on_click=lambda id_estilo=estilo_id: ui.navigate.to(f'/estilo/{id_estilo}')) \
                                    .props('flat round').classes('dl-secondary')
        else:
            with ui.card().classes('dl-card mb-8 w-full p-5'):
                ui.label('Todavía no hay estilos de canal.').classes('font-semibold')
                ui.label('Crea un estilo con imágenes de referencia, tono e identidad de voz.') \
                    .classes('dl-muted text-sm')
                ui.button('Crear estilo', icon='add', on_click=lambda: _nuevo_estilo(recargar, catalogo)) \
                    .classes('dl-primary mt-2 px-4')

        with ui.row().classes('w-full items-center justify-between gap-3 pb-3'):
            with ui.column().classes('gap-0'):
                ui.label('Tus videos').classes('dl-display text-xl font-bold sm:text-2xl')
                ui.label('Retoma un proyecto o sigue una generación que quedó en marcha.') \
                    .classes('dl-muted text-sm')
            ui.button('Nuevo video', icon='add', on_click=crear_video) \
                .classes('dl-secondary px-4')

        if proyectos:
            with ui.grid(columns=1).classes('w-full gap-4 sm:grid-cols-2 xl:grid-cols-3'):
                for proyecto in proyectos:
                    pid = str(proyecto.get('id') or '')
                    with ui.card().classes('dl-card w-full p-4 sm:p-5'):
                        with ui.row().classes('w-full items-start justify-between gap-2'):
                            with ui.column().classes('min-w-0 gap-1'):
                                ui.label(proyecto.get('nombre') or pid).classes('truncate text-base font-bold')
                                ui.label(f'Actualizado {proyecto.get("actualizado") or "recientemente"}') \
                                    .classes('dl-muted text-xs')
                            ui.icon('movie_edit').classes('dl-accent text-2xl')
                        with ui.row().classes('mt-4 w-full gap-2'):
                            ui.button('Abrir proyecto', icon='arrow_forward',
                                      on_click=lambda proyecto_id=pid: ui.navigate.to(f'/proyecto/{proyecto_id}')) \
                                .classes('dl-primary w-full')
        elif not error:
            with ui.card().classes('dl-card w-full items-center p-7 text-center sm:p-10'):
                ui.icon('movie_creation').classes('dl-accent text-4xl')
                ui.label('Tu próximo video empieza aquí').classes('dl-display text-xl font-bold')
                ui.label('Crea un proyecto para organizar el guion, la voz, las imágenes y el montaje.') \
                    .classes('dl-muted max-w-lg text-sm leading-6')
                ui.button('Escribir mi primera idea', icon='edit_note', on_click=crear_video) \
                    .classes('dl-primary px-5')
    _boton_asistente()


@ui.page('/estilo/{preset_id}')
async def pagina_estilo(preset_id: str) -> None:
    """Edita los valores reutilizables del estilo sin tocar la generación."""
    barra_regreso('/', 'Volver a estilos', aplicar_tema())
    try:
        catalogo = await pedir('/api/presets-light')
    except ErrorInterfaz as fallo:
        ui.notify(str(fallo), type='negative')
        return
    ficha = next((p for p in catalogo.get('presets', []) if str(p.get('id')) == preset_id), None)
    if not ficha:
        ui.label('Este estilo ya no está disponible.').classes('dl-shell dl-muted')
        return
    datos = ficha.get('datos') or {}
    voz_actual = datos.get('voz') or {}
    guia_actual = (datos.get('guion') or {}).get('instrucciones') or ''
    origen = datos.get('origen') or {}
    idiomas = {i.get('valor'): i.get('nombre', i.get('valor')) for i in catalogo.get('idiomas', [])}
    ritmos = {r.get('id'): r.get('nombre', r.get('id')) for r in catalogo.get('ritmos', [])}
    with ui.element('main').classes('dl-shell'):
        with ui.row().classes('w-full items-center justify-between gap-3'):
            with ui.column().classes('gap-1'):
                ui.label('ESTILO DE CANAL').classes('dl-eyebrow')
                ui.label(ficha.get('nombre') or preset_id).classes('dl-display text-3xl font-bold')
                ui.label('Edita las decisiones que se aplican a los nuevos videos de este estilo.') \
                    .classes('dl-muted text-sm')
        if ficha.get('hay_miniatura'):
            ui.image(f'/api/presets-canal/{preset_id}/miniatura') \
                .classes('mt-5 max-h-72 w-full rounded-2xl object-cover sm:max-w-2xl')
        with ui.card().classes('dl-card mt-5 w-full max-w-3xl p-5 sm:p-7'):
            ui.label('Identidad del canal').classes('text-lg font-bold')
            nombre = ui.input('Nombre del estilo', value=ficha.get('nombre') or '').classes('dl-input w-full')
            idioma = ui.select(idiomas, value=origen.get('idioma') or 'es', label='Idioma') \
                .classes('dl-input w-full')
            ritmo = ui.select(ritmos, value=origen.get('ritmo') or catalogo.get('ritmo_por_defecto'),
                              label='Ritmo de edición').classes('dl-input w-full')
            instrucciones = ui.textarea('Guía de tono para el guion', value=guia_actual) \
                .props('autogrow').classes('dl-input w-full')
            voz = ui.textarea('Configuración avanzada de voz (JSON)',
                              value=json.dumps(voz_actual, ensure_ascii=False, indent=2)) \
                .props('autogrow spellcheck=false').classes('dl-input w-full font-mono text-xs')

            async def guardar() -> None:
                try:
                    datos_voz = json.loads(str(voz.value or '{}'))
                    if not isinstance(datos_voz, dict):
                        raise ValueError('La configuración de voz debe ser un objeto JSON.')
                    resultado = await pedir(f'/api/presets-light/{preset_id}', 'PUT', {
                        'nombre': str(nombre.value or '').strip(),
                        'idioma': idioma.value,
                        'ritmo': ritmo.value,
                        'instrucciones': str(instrucciones.value or '').strip(),
                        'voz': datos_voz,
                    })
                    ui.notify('Estilo guardado.', type='positive')
                    if resultado.get('trabajo_id'):
                        ui.navigate.to(f"/trabajo/{resultado['trabajo_id']}")
                except (json.JSONDecodeError, ValueError) as fallo:
                    ui.notify(f'Configuración inválida: {fallo}', type='warning')
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            async def escuchar_voz() -> None:
                try:
                    datos_voz = json.loads(str(voz.value or '{}'))
                    resultado = await pedir(f'/api/presets-light/{preset_id}/voz/previsualizar', 'POST',
                                            {'voz_id': datos_voz.get('voz_id'), 'segundos': 12})
                    ui.navigate.to(f"/trabajo/{resultado['trabajo_id']}")
                except (json.JSONDecodeError, ValueError) as fallo:
                    ui.notify(f'Configuración de voz inválida: {fallo}', type='warning')
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            async def duplicar() -> None:
                try:
                    salida = await pedir(f'/api/presets-light/{preset_id}/duplicar', 'POST', {
                        'nombre': str(nombre.value or '').strip() + ' (copia)'})
                    ui.notify('Estilo duplicado con su taller de edición.', type='positive')
                    ui.navigate.to(f"/estilo/{salida['preset']['id']}")
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            with ui.row().classes('mt-4 flex-wrap gap-2'):
                ui.button('Guardar cambios', icon='save', on_click=guardar).classes('dl-primary px-4')
                ui.button('Escuchar voz', icon='play_arrow', on_click=escuchar_voz).classes('dl-secondary px-4')
                ui.button('Duplicar estilo', icon='content_copy', on_click=duplicar).classes('dl-secondary px-4')
        with ui.card().classes('dl-card mt-4 w-full max-w-3xl p-5'):
            ui.label('Material de origen').classes('font-bold')
            ui.label(str(origen.get('estilo_prompt') or 'Las referencias originales se guardan con el taller.')) \
                .classes('dl-muted text-sm leading-6')
            ui.label(f"{len(origen.get('muestras') or [])} referencias visuales conservadas") \
                .classes('dl-muted text-xs')
    _boton_asistente()


async def _revisar_plan(pid: str, tanda: str = '', modo: str = 'pendientes') -> None:
    consulta = f'?modo={modo}' + (f'&tanda={tanda}' if tanda else '')
    try:
        plan = await pedir(f'/api/proyectos/{pid}/generar{consulta}')
    except ErrorInterfaz as fallo:
        ui.notify(str(fallo), type='negative')
        return
    impedimentos = plan.get('impedimentos') or []
    if impedimentos:
        ui.notify(str(impedimentos[0]['que']), type='warning')
        return
    tareas = [t for fase in plan.get('fases', []) for t in fase['tareas'] if t['se_hace']]
    if not tareas:
        ui.notify('Esta tanda ya está al día.', type='info')
        return
    coste = plan.get('coste') or {}
    with ui.dialog() as dialogo, ui.card().classes('dl-card w-full max-w-lg p-5'):
        ui.label('Revisá la generación').classes('dl-display text-xl font-bold')
        ui.label(f"{len(tareas)} tareas · {float(plan.get('segundos') or 0) / 60:.1f} min aprox.")
        if coste.get('usd_total'):
            ui.label(f"Imágenes y voz · presupuesto estimado USD {coste['usd_total']:.2f}") \
                .classes('font-semibold')
        ui.label(' · '.join(t['nombre'] for t in tareas)).classes('dl-muted text-sm leading-6')

        async def confirmar() -> None:
            boton.disable()
            try:
                cuerpo = {'modo': modo}
                if tanda:
                    cuerpo['tanda'] = tanda
                respuesta = await pedir(f'/api/proyectos/{pid}/generar', 'POST', cuerpo)
                dialogo.close()
                ui.navigate.to(f"/trabajo/{respuesta['trabajo_id']}")
            except ErrorInterfaz as fallo:
                ui.notify(str(fallo), type='negative')
            finally:
                boton.enable()

        with ui.row().classes('w-full flex-wrap justify-end gap-2'):
            ui.button('Cancelar', on_click=dialogo.close).props('flat').classes('dl-secondary')
            boton = ui.button('Generar', icon='play_arrow', on_click=confirmar).classes('dl-primary px-4')
    dialogo.open()


def _mostrar_exportacion(video: dict[str, Any]) -> None:
    if video.get('vista'):
        with ui.card().classes('dl-card w-full items-start p-4'):
            ui.label('Video listo').classes('dl-display text-xl font-bold')
            ancho, alto = video.get('resolucion') or (16, 9)
            limite = 'max-w-[340px]' if alto > ancho else 'max-w-3xl'
            ui.video(video['vista']).props('preload=metadata playsinline') \
                .classes(f'w-full {limite} rounded-lg bg-black')
            ui.button('Descargar MP4', icon='download',
                      on_click=lambda: ui.download(video['descarga'])).classes('dl-primary px-4')
            if video.get('estado') == 'disponible':
                ui.label('Disponible durante una hora desde que termina el montaje.') \
                    .classes('dl-muted text-sm')
    elif video.get('estado') == 'vencido':
        ui.label('La descarga venció. Generá el montaje de nuevo para obtener otro MP4.') \
            .classes('dl-muted text-sm')


async def _elegir_estilo_de_produccion(pid: str) -> None:
    try:
        catalogo = await pedir('/api/presets-light')
    except ErrorInterfaz as fallo:
        ui.notify(str(fallo), type='negative')
        return
    estilos = {e['id']: e['nombre'] for e in catalogo.get('presets', [])}
    if not estilos:
        ui.notify('Creá un estilo de canal con tus referencias y tu voz en el inicio.', type='warning')
        return
    with ui.dialog() as dialogo, ui.card().classes('dl-card w-full max-w-md p-5'):
        ui.label('Elegí el estilo y la voz').classes('dl-display text-xl font-bold')
        elegido = ui.select(estilos, label='Estilo de canal').classes('dl-input w-full')

        async def aplicar() -> None:
            if not elegido.value:
                return
            try:
                await pedir(f'/api/proyectos/{pid}/presets-canal/{elegido.value}/aplicar?solo_produccion=true',
                            'POST')
                dialogo.close()
                ui.navigate.to(f'/proyecto/{pid}')
            except ErrorInterfaz as fallo:
                ui.notify(str(fallo), type='negative')

        ui.button('Aplicar al video', on_click=aplicar).classes('dl-primary px-4')
    dialogo.open()


async def _ver_planos(pid: str) -> None:
    try:
        datos = await pedir(f'/api/proyectos/{pid}/previsualizacion')
    except ErrorInterfaz as fallo:
        ui.notify(str(fallo), type='warning')
        return
    with ui.dialog() as dialogo, ui.card().classes('dl-card w-full max-w-4xl p-4'):
        with ui.row().classes('w-full items-center justify-between'):
            ui.label('Planos del video').classes('dl-display text-xl font-bold')
            ui.button(icon='close', on_click=dialogo.close).props('flat round aria-label=Cerrar')
        with ui.grid(columns=1).classes('w-full gap-4 sm:grid-cols-2'):
            for escena in datos.get('escenas', []):
                with ui.card().classes('dl-card w-full overflow-hidden p-3'):
                    ruta = escena.get('compuesto') or escena.get('imagen')
                    if ruta:
                        url = f'/a/{pid}/{quote(ruta, safe="/")}?mini=512'
                        ui.image(url).props('fit=contain').classes('max-h-72 w-full rounded-lg')
                    else:
                        ui.label('Imagen pendiente').classes('dl-muted')
                    ui.label(str(escena.get('narracion') or '')).classes('text-sm leading-6')
    dialogo.open()


@ui.page('/proyecto/{pid}')
async def pagina_proyecto(pid: str) -> None:
    """Presenta las cinco estaciones del flujo existente sin cambiar el motor."""
    modo = aplicar_tema()
    try:
        ficha = await pedir(f'/api/proyectos/{pid}')
    except ErrorInterfaz as fallo:
        ui.notify(str(fallo), type='negative')
        barra_regreso('/', 'Volver a proyectos', modo)
        return

    pasos = {paso['id']: paso for paso in ficha.get('pasos', [])}
    estados = {id_paso: paso.get('estado', 'pendiente') for id_paso, paso in pasos.items()}
    proyecto = ficha.get('proyecto', ficha)
    nombre = proyecto.get('nombre') or pid
    video = ficha.get('video') or {}
    version_guion = (pasos.get('guion') or {}).get('version')
    borrador = {}
    if version_guion:
        try:
            borrador = await pedir(f'/a/{pid}/pasos/guion/v{version_guion}/guion.json')
        except ErrorInterfaz:
            ui.notify('No pudimos leer el borrador del guion.', type='warning')
    estilo = ((pasos.get('assets') or {}).get('params') or {}).get('estilo') or {}

    with ui.element('div').classes('dl-topbar w-full'):
        with ui.row().classes('dl-shell flex-nowrap items-center gap-2 sm:gap-3'):
            ui.button(icon='arrow_back', on_click=lambda: ui.navigate.to('/')).props('flat round')
            ui.image('/brand/logo-delta.png').props('fit=contain').classes('h-9 w-9 shrink-0')
            with ui.column().classes('min-w-0 grow gap-0'):
                ui.label('DELTA LABS · VIDEO STUDIO').classes('dl-eyebrow')
                ui.label(nombre).classes('max-w-full truncate font-bold')
            selector_tema(modo)
            ui.button('Ajustes', icon='tune', on_click=lambda: ui.navigate.to('/configuracion')) \
                .props('flat').classes('dl-mobile-hide')

    with ui.element('main').classes('dl-shell'):
        _mostrar_exportacion(video)
        with ui.row().classes('my-4 w-full flex-wrap items-center gap-2'):
            if estilo.get('referencias'):
                ui.button('Generar video completo', icon='movie_creation',
                          on_click=lambda: _revisar_plan(pid)).classes('dl-primary px-4')
            else:
                ui.button('Elegir estilo y voz', icon='palette',
                          on_click=lambda: _elegir_estilo_de_produccion(pid)).classes('dl-primary px-4')
            if ficha.get('trabajos'):
                trabajo_id = ficha['trabajos'][0]['id']
                ui.button('Ver generación en curso', icon='schedule',
                          on_click=lambda: ui.navigate.to(f'/trabajo/{trabajo_id}')) \
                    .classes('dl-secondary px-4')
        ui.label('FLUJO DE PRODUCCIÓN').classes('dl-eyebrow mt-4')
        ui.label('Cada etapa conserva su estado y sus versiones.').classes('dl-muted mb-5 text-sm')
        with ui.tabs().classes('dl-tab-strip w-full') as tabs:
            tab_nodes = {}
            for step_id, step_name, _description in PASOS_UI:
                state = ' · ' + _estado_texto(_estado_pestana(step_id, estados))
                tab_nodes[step_id] = ui.tab(step_name + state).classes('dl-tab')
        inicial = 'video' if video.get('vista') else 'guion' if borrador else 'encargo'
        with ui.tab_panels(tabs, value=tab_nodes[inicial]).classes('w-full bg-transparent'):
            for step_id, step_name, description in PASOS_UI:
                with ui.tab_panel(tab_nodes[step_id]).classes('px-0 py-4'):
                    with ui.card().classes('dl-card dl-stage-card w-full p-5 sm:p-7'):
                        with ui.row().classes('w-full items-center justify-between gap-3'):
                            with ui.column().classes('gap-1'):
                                ui.label(step_name).classes('dl-display text-2xl font-bold')
                                ui.label(description).classes('dl-muted text-sm')
                            estado_actual = _estado_pestana(step_id, estados)
                            ui.label(_estado_texto(estado_actual)).classes(_estado_css(estado_actual))
                        ui.separator().classes('my-4')
                        if step_id == 'encargo':
                            texto = ((pasos.get('ingesta') or {}).get('params') or {}).get('texto')
                            ui.label(texto or 'Elegí una idea para el video.').classes('text-sm leading-6')
                        elif step_id == 'guion':
                            if borrador.get('guion'):
                                ui.label(borrador.get('titulo') or 'Borrador').classes('font-semibold')
                                for bloque in borrador['guion']:
                                    ui.label(str(bloque.get('texto') or '')).classes('text-sm leading-6')
                            else:
                                ui.label('El borrador aparece acá cuando Codex termina.').classes('dl-muted text-sm')
                        elif step_id == 'voz':
                            ui.label('Revisa la locución antes de continuar con los planos.').classes('dl-muted text-sm')
                        elif step_id == 'imagenes':
                            ui.label('Genera los planos pendientes y revisa cada resultado.').classes('dl-muted text-sm')
                        else:
                            ui.label('Monta el video, escucha el audio y revisa el resultado final.').classes('dl-muted text-sm')
                        async def generar(tanda: str = step_id) -> None:
                            tanda_api = {'encargo': 'guion', 'guion': 'guion', 'voz': 'voz',
                                         'imagenes': 'video', 'video': 'render'}[tanda]
                            await _revisar_plan(pid, tanda_api)
                        with ui.row().classes('mt-5 flex-wrap gap-2'):
                            ui.button(f'Generar {step_name.lower()}', icon='auto_awesome',
                                      on_click=generar).classes('dl-primary px-5')
                            ui.button('Ver detalles del paso', icon='tune',
                                      on_click=lambda paso=PASO_DETALLE_UI[step_id]:
                                      ui.navigate.to(f'/proyecto/{pid}/paso/{paso}')) \
                                .classes('dl-secondary px-4')
                            if step_id == 'imagenes' and (pasos.get('assets') or {}).get('version'):
                                ui.button('Ver planos', icon='collections',
                                          on_click=lambda: _ver_planos(pid)).classes('dl-secondary px-4')
                            if step_id == 'encargo':
                                ui.button('Ajustar objetivo', icon='edit_note',
                                          on_click=lambda: ui.navigate.to(f'/proyecto/{pid}/paso/brief')) \
                                    .classes('dl-secondary px-4')
    _boton_asistente(pid)


@ui.page('/proyecto/{pid}/paso/{paso}')
async def pagina_detalle_paso(pid: str, paso: str) -> None:
    """Permite revisar y editar parámetros, salidas e historial de un paso."""
    barra_regreso(f'/proyecto/{pid}', 'Volver al flujo', aplicar_tema())
    try:
        detalle = await pedir(f'/api/proyectos/{pid}/pasos/{paso}')
        historial = await pedir(f'/api/proyectos/{pid}/pasos/{paso}/versiones')
    except ErrorInterfaz as fallo:
        ui.notify(str(fallo), type='negative')
        return
    with ui.element('main').classes('dl-shell'):
        ui.label(detalle.get('nombre') or paso).classes('dl-display text-3xl font-bold')
        ui.label(f"Estado: {_estado_texto(detalle.get('estado', 'pendiente'))}").classes('dl-muted')
        ui.label('Parámetros del paso').classes('mt-6 text-lg font-bold')
        with ui.card().classes('dl-card w-full p-4'):
            params_iniciales = _params_iniciales(paso, detalle.get('params') or {})
            leer_params = _montar_editor_params(params_iniciales)
            ui.label('Al guardar, el motor marca como obsoletas las etapas que dependan de estos datos.') \
                .classes('dl-muted mt-2 text-xs leading-5')

            async def guardar_params() -> None:
                try:
                    params = leer_params()
                    await pedir(f'/api/proyectos/{pid}/pasos/{paso}/params', 'PUT', {'params': params})
                    ui.notify('Parámetros guardados.', type='positive')
                except (json.JSONDecodeError, ValueError) as fallo:
                    ui.notify(f'Hay un campo JSON inválido: {fallo}', type='warning')
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            async def ejecutar_paso() -> None:
                try:
                    params = leer_params()
                    dialogo = ui.dialog()
                    with dialogo, ui.card().classes('dl-card w-full max-w-lg p-6'):
                        ui.label('Generar este paso').classes('dl-display text-xl font-bold')
                        ui.label('El motor validará dependencias y tareas antes de empezar. La estimación aparecerá en el flujo de producción.') \
                            .classes('dl-muted mt-2 text-sm leading-6')

                        async def confirmar() -> None:
                            try:
                                salida = await pedir(f'/api/proyectos/{pid}/pasos/{paso}/ejecutar',
                                                     'POST', {'params': params})
                                dialogo.close()
                                ui.navigate.to(f"/trabajo/{salida['trabajo_id']}")
                            except ErrorInterfaz as fallo:
                                ui.notify(str(fallo), type='negative')

                        with ui.row().classes('mt-4 w-full justify-end gap-2'):
                            ui.button('Cancelar', on_click=dialogo.close).props('flat').classes('dl-secondary')
                            ui.button('Confirmar generación', icon='auto_awesome', on_click=confirmar) \
                                .classes('dl-primary px-4')
                    dialogo.open()
                except (json.JSONDecodeError, ValueError) as fallo:
                    ui.notify(f'Hay un campo JSON inválido: {fallo}', type='warning')
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            with ui.row().classes('mt-4 flex-wrap gap-2'):
                ui.button('Guardar parámetros', icon='save', on_click=guardar_params).classes('dl-secondary px-4')
                ui.button('Generar paso', icon='auto_awesome', on_click=ejecutar_paso).classes('dl-primary px-4')
        salidas = detalle.get('salidas') or {}
        ui.label('Salidas de la versión activa').classes('mt-6 text-lg font-bold')
        if salidas:
            with ui.card().classes('dl-card w-full p-4'):
                ui.code(json.dumps(salidas, ensure_ascii=False, indent=2), language='json') \
                    .classes('w-full overflow-auto')
            medios = _archivos_en(salidas)
            if medios:
                with ui.grid(columns=1).classes('mt-3 w-full gap-3 sm:grid-cols-2'):
                    for etiqueta, ruta in medios:
                        version = detalle.get('version')
                        base = f'pasos/{paso}/v{version}/' if version else ''
                        if ruta.startswith('pasos/'):
                            base = ''
                        url = f"/a/{quote(pid, safe='')}/{base}{quote(ruta, safe='/')}"
                        extension = Path(ruta).suffix.lower()
                        with ui.card().classes('dl-card w-full overflow-hidden p-3'):
                            ui.label(f'{etiqueta} · {ruta}').classes('dl-muted truncate text-xs')
                            if extension in {'.png', '.jpg', '.jpeg', '.webp'}:
                                ui.image(url + '?mini=1').classes('max-h-72 w-full rounded-lg object-contain')
                            elif extension in {'.mp4', '.webm'}:
                                ui.video(url).classes('w-full rounded-lg')
                            else:
                                ui.audio(url).classes('w-full')
        else:
            ui.label('Este paso todavía no tiene salidas generadas.').classes('dl-muted text-sm')
        ui.label('Versiones guardadas').classes('mt-6 text-lg font-bold')
        activa = historial.get('activa')
        for version in historial.get('versiones', []):
            numero = version.get('version')
            with ui.card().classes('dl-card mb-2 w-full p-4 sm:flex sm:items-center sm:justify-between'):
                with ui.column().classes('gap-1'):
                    ui.label(f"Versión {numero}" + (' · activa' if numero == activa else '')).classes('font-semibold')
                    ui.label(str(version.get('fecha') or version.get('creado') or version.get('firma') or '')) \
                        .classes('dl-muted text-xs')
                if numero != activa:
                    async def restaurar(v=numero) -> None:
                        try:
                            await pedir(f'/api/proyectos/{pid}/pasos/{paso}/revertir', 'POST', {'version': v})
                            ui.notify(f'Versión {v} restaurada.', type='positive')
                            ui.navigate.to(f'/proyecto/{pid}/paso/{paso}')
                        except ErrorInterfaz as fallo:
                            ui.notify(str(fallo), type='negative')
                    ui.button('Restaurar', icon='restore', on_click=restaurar).classes('dl-secondary px-4')
    _boton_asistente(pid)


@ui.page('/trabajo/{tid}')
async def pagina_trabajo(tid: str) -> None:
    """Mantiene visible el progreso real del gestor, incluso al recargar."""
    barra_regreso('/', 'Volver al estudio', aplicar_tema())
    try:
        trabajo = await pedir(f'/api/trabajos/{tid}')
    except ErrorInterfaz as fallo:
        ui.notify(str(fallo), type='negative')
        return

    with ui.element('main').classes('dl-shell'):
        ui.label('PROCESO DE GENERACIÓN').classes('dl-eyebrow')
        ui.label(trabajo.get('nombre') or 'Generación en curso').classes('dl-display text-2xl font-bold')
        mensaje = ui.label(trabajo.get('publico') or trabajo.get('mensaje') or 'Preparando el trabajo…') \
            .classes('dl-muted mt-2')
        barra = ui.linear_progress(value=float(trabajo.get('progreso') or 0), show_value=True) \
            .classes('mt-5 w-full')
        estado = ui.label(_estado_texto(trabajo.get('estado') or 'ejecutando')) \
            .classes(_estado_css(trabajo.get('estado') or 'ejecutando'))
        error = ui.label(trabajo.get('error') or '').classes('dl-danger text-sm')

        async def cancelar_trabajo() -> None:
            try:
                await pedir(f'/api/trabajos/{tid}/cancelar', 'POST', {})
                ui.notify('La cancelación se aplicará en el siguiente punto seguro.', type='warning')
            except ErrorInterfaz as fallo:
                ui.notify(str(fallo), type='negative')

        ui.button('Cancelar proceso', icon='stop_circle', on_click=cancelar_trabajo) \
            .props('outline').classes('dl-secondary mt-5 px-4')
        pid = str(trabajo.get('proyecto') or '')
        if pid:
            ui.button('Abrir proyecto', icon='arrow_forward',
                      on_click=lambda: ui.navigate.to(f'/proyecto/{pid}')).classes('dl-primary mt-3 px-4')

        async def actualizar() -> None:
            try:
                actual = await pedir(f'/api/trabajos/{tid}')
            except ErrorInterfaz as fallo:
                mensaje.set_text(str(fallo))
                timer.deactivate()
                return
            mensaje.set_text(str(actual.get('publico') or actual.get('mensaje') or 'Procesando…'))
            barra.set_value(float(actual.get('progreso') or 0))
            estado_actual = str(actual.get('estado') or 'ejecutando')
            estado.set_text(_estado_texto(estado_actual))
            estado.classes(replace=_estado_css(estado_actual))
            error.set_text(str(actual.get('error') or ''))
            if estado_actual in ('listo', 'error', 'cancelado'):
                timer.deactivate()
                if estado_actual == 'listo':
                    ui.notify('Proceso finalizado.', type='positive')

        timer = ui.timer(2.0, actualizar)
    _boton_asistente(str(trabajo.get('proyecto') or ''))


@ui.page('/configuracion')
async def pagina_configuracion() -> None:
    """Administra valores, claves de proveedor y cuentas conectadas."""
    barra_regreso('/', 'Volver al estudio', aplicar_tema())
    try:
        import asyncio
        datos, claves, cli = await asyncio.gather(
            pedir('/api/ajustes'), pedir('/api/claves'), pedir('/api/claves/cli'))
    except ErrorInterfaz as fallo:
        ui.notify(str(fallo), type='negative')
        return
    ajustes = datos.get('ajustes', {})
    with ui.element('main').classes('dl-shell'):
        ui.label('Configuración').classes('dl-display text-3xl font-bold')
        ui.label('Valores globales, proveedores y conexiones del motor.').classes('dl-muted')
        with ui.card().classes('dl-card mt-5 w-full max-w-2xl p-5'):
            ui.label('Calidad de imagen').classes('text-lg font-bold')
            calidad = ui.select(datos.get('calidades', []), value=ajustes.get('calidad_imagen'),
                                label='Calidad predeterminada').classes('dl-input w-full')

            async def guardar() -> None:
                cambios = dict(ajustes)
                cambios['calidad_imagen'] = calidad.value
                try:
                    await pedir('/api/ajustes', 'PUT', cambios)
                    ui.notify('Configuración guardada.', type='positive')
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            ui.button('Guardar configuración', on_click=guardar).classes('dl-primary mt-3 px-5')

        with ui.card().classes('dl-card mt-4 w-full max-w-2xl p-5'):
            ui.label('Proveedores y claves').classes('text-lg font-bold')
            ui.label('Las claves guardadas nunca se muestran completas; déjalas vacías para conservarlas.') \
                .classes('dl-muted text-xs leading-5')
            openai_actual = (claves.get('openai') or [{}])[0]
            openai = ui.input('OpenAI · imágenes', password=True, password_toggle_button=True,
                              placeholder=openai_actual.get('cola') or 'Pega una clave nueva') \
                .classes('dl-input w-full')
            openrouter_actual = claves.get('openrouter') or {}
            openrouter = ui.input('OpenRouter · imágenes', password=True,
                                  password_toggle_button=True,
                                  placeholder=openrouter_actual.get('cola') or 'Sin configurar') \
                .classes('dl-input w-full')
            ficha_imagen = claves.get('imagen') or {}
            proveedor = ui.select({'openai': 'OpenAI', 'openrouter': 'OpenRouter'},
                                  value=ficha_imagen.get('proveedor', 'openai'),
                                  label='Proveedor de imágenes').classes('dl-input w-full')
            opciones_modelo = claves.get('modelos_openrouter', {})
            elegido = ficha_imagen.get('modelo')
            modelo = ui.select(opciones_modelo, label='Modelo de OpenRouter',
                               value=elegido if elegido in opciones_modelo
                               else next(iter(opciones_modelo), None)).classes('dl-input w-full')
            modelo.bind_visibility_from(proveedor, 'value', backward=lambda valor: valor == 'openrouter')
            entradas_sueltas = {}
            for servicio, etiqueta in (('cartesia', 'Cartesia · voz'),
                                       ('jamendo', 'Jamendo · música'),
                                       ('freesound', 'Freesound · efectos')):
                ficha = claves.get(servicio) or {}
                entradas_sueltas[servicio] = ui.input(
                    etiqueta, password=True, password_toggle_button=True,
                    placeholder=ficha.get('cola') or ('Sin configurar' if not ficha.get('puesta') else 'Configurada')) \
                    .classes('dl-input w-full')

            async def guardar_claves() -> None:
                payload: dict[str, Any] = {
                    'imagen': {'proveedor': proveedor.value,
                               'modelo': modelo.value if proveedor.value == 'openrouter'
                               else ficha_imagen.get('modelo', '')},
                    'openai': ([{'id': openai_actual.get('id', ''),
                                 'etiqueta': openai_actual.get('etiqueta', ''),
                                 'clave': str(openai.value).strip()}] if openai.value else
                               ([{'id': openai_actual.get('id', ''),
                                  'etiqueta': openai_actual.get('etiqueta', ''),
                                  'clave': '__CONSERVAR__',
                                  'activa': openai_actual.get('activa', True)}]
                                if openai_actual.get('id') else [])),
                    'openrouter': {'clave': str(openrouter.value or '').strip() or
                                   ('__CONSERVAR__' if openrouter_actual.get('puesta') else '')},
                }
                for servicio, entrada in entradas_sueltas.items():
                    ficha = claves.get(servicio) or {}
                    if entrada.value or ficha.get('puesta'):
                        payload[servicio] = {'clave': str(entrada.value or '').strip() or '__CONSERVAR__'}
                try:
                    await pedir('/api/claves', 'PUT', payload)
                    ui.notify('Claves y proveedor guardados.', type='positive')
                    ui.navigate.to('/configuracion')
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            async def probar_claves() -> None:
                try:
                    resultado = await pedir('/api/claves/probar', 'POST', {'codex': False})
                    ui.notify(str(resultado.get('resumen') or 'Prueba terminada; Codex no se ejecutó.'),
                              type='positive' if resultado.get('todo_bien') else 'warning', timeout=8000)
                except ErrorInterfaz as fallo:
                    ui.notify(str(fallo), type='negative')

            with ui.row().classes('mt-3 flex-wrap gap-2'):
                ui.button('Guardar claves', icon='save', on_click=guardar_claves).classes('dl-primary px-4')
                ui.button('Probar proveedores', icon='network_check', on_click=probar_claves) \
                    .classes('dl-secondary px-4')

        with ui.card().classes('dl-card mt-4 w-full max-w-2xl p-5'):
            ui.label('Codex CLI').classes('text-lg font-bold')
            ui.label('El estado de sesión no consume uso. La prueba de una cuenta sí puede consumirlo.') \
                .classes('dl-muted text-sm leading-5')
            for cuenta in cli.get('cuentas', []):
                with ui.row().classes('dl-divider w-full items-center justify-between gap-3 py-3'):
                    with ui.column().classes('min-w-0 gap-1'):
                        ui.label(cuenta.get('etiqueta') or cuenta.get('id')).classes('font-semibold')
                        sesion = cuenta.get('sesion') or {}
                        estado_cli = 'Conectada' if sesion.get('conectada') else 'Sin sesión'
                        ui.label(f"{estado_cli} · {sesion.get('correo') or 'Codex'}").classes('dl-muted text-xs')
                    async def iniciar(c=cuenta) -> None:
                        try:
                            salida = await pedir(f"/api/claves/cli/{c['id']}/entrar", 'POST', {})
                            intento = salida.get('intento') or {}
                            enlace = intento.get('url') or intento.get('verification_uri') or ''
                            codigo = intento.get('codigo') or intento.get('user_code') or ''
                            if enlace:
                                ui.navigate.to(enlace, new_tab=True)
                            ui.notify(f"Abre el enlace de acceso y copia el código {codigo or 'que muestra Codex'}.",
                                      type='info', timeout=12000)
                        except ErrorInterfaz as fallo:
                            ui.notify(str(fallo), type='negative')
                    ui.button('Iniciar sesión', icon='login', on_click=iniciar).classes('dl-secondary')
            if not cli.get('cuentas'):
                ui.label('Conecta Codex desde el servidor con «asvs codex-login».') \
                    .classes('dl-muted text-sm')
    _boton_asistente()
