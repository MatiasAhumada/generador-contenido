"""Tokens visuales y estilos de Delta Labs para la interfaz Python."""

from nicegui import ui
from nicegui.elements.dark_mode import DarkMode


# El acceso del VPS comparte esta preferencia con el estudio.
COOKIE_TEMA = 'delta_labs_tema'


ESTILOS = r"""
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap');
:root {
  color-scheme: light;
  --dl-bg: #f9f9ff;
  --dl-surface: #ffffff;
  --dl-soft: #f2f3fd;
  --dl-soft-2: #ecedf8;
  --dl-text: #191b23;
  --dl-muted: #625d70;
  --dl-line: #dedbea;
  --dl-accent: #541bce;
  --dl-primary-bg: #541bce;
  --dl-accent-line: #c8b9f2;
  --dl-accent-soft: #eee7ff;
  --dl-dot: #6d3fe626;
  --dl-green: #147454;
  --dl-green-bg: #e1f3eb;
  --dl-amber: #9a5b00;
  --dl-amber-bg: #fff2db;
  --dl-red: #b3261e;
  --dl-red-bg: #fde8e7;
  --dl-bar: #f9f9fff0;
  --dl-dock: #fffffff5;
  --dl-shadow: #311f570c;
  --dl-shadow-hover: #311f5714;
  font-family: Inter, sans-serif;
  color: var(--dl-text);
  background: var(--dl-bg);
}
:root[data-dl-tema="oscuro"] {
  color-scheme: dark;
  --dl-bg: #14111c;
  --dl-surface: #201b2c;
  --dl-soft: #292237;
  --dl-soft-2: #30283e;
  --dl-text: #f4effa;
  --dl-muted: #bcb2cb;
  --dl-line: #443952;
  --dl-accent: #c4b2ff;
  --dl-primary-bg: #6d3bda;
  --dl-accent-line: #7259a5;
  --dl-accent-soft: #34264a;
  --dl-dot: #b99dff33;
  --dl-green: #9be2be;
  --dl-green-bg: #19382e;
  --dl-amber: #f5ca80;
  --dl-amber-bg: #3b2c1b;
  --dl-red: #ffb2ba;
  --dl-red-bg: #42242e;
  --dl-bar: #14111cf0;
  --dl-dock: #201b2cf5;
  --dl-shadow: #0003;
  --dl-shadow-hover: #0005;
}
html, body, body.body--light, body.body--dark {
  min-height: 100%;
  background: var(--dl-bg);
  color: var(--dl-text);
  font-family: Inter, sans-serif;
}
h1, h2, h3, .dl-display { font-family: 'Plus Jakarta Sans', sans-serif; }
.q-page { min-height: 100vh; }
.dl-shell { max-width: 1320px; width: 100%; margin: 0 auto; padding: 16px; }
.dl-topbar { position: sticky; top: 0; z-index: 20; background: var(--dl-bar); backdrop-filter: blur(16px); border-bottom: 1px solid var(--dl-line); }
.dl-card { background: var(--dl-surface); border: 1px solid var(--dl-line); border-radius: 16px; box-shadow: 0 8px 28px var(--dl-shadow); }
.dl-card:hover { border-color: var(--dl-accent-line); box-shadow: 0 12px 32px var(--dl-shadow-hover); }
.dl-eyebrow { color: var(--dl-muted); font-size: 11px; letter-spacing: .12em; font-weight: 700; text-transform: uppercase; }
.dl-tab-strip { overflow-x: auto; scrollbar-width: none; }
.dl-tab-strip::-webkit-scrollbar { display: none; }
.dl-tab { min-height: 48px; white-space: nowrap; }
.dl-input .q-field__control { border-radius: 10px; }
.dl-status { border-radius: 999px; padding: 5px 10px; font-size: 11px; font-weight: 700; }
.dl-status--ok { background: var(--dl-green-bg); color: var(--dl-green); }
.dl-status--running { background: var(--dl-accent-soft); color: var(--dl-accent); }
.dl-status--error { background: var(--dl-red-bg); color: var(--dl-red); }
.dl-status--stale, .dl-status--pending { background: var(--dl-amber-bg); color: var(--dl-amber); }
.dl-primary { background: var(--dl-primary-bg); color: white; border-radius: 10px; font-weight: 700; min-height: 46px; }
.q-btn.dl-secondary { background: var(--dl-surface) !important; color: var(--dl-accent) !important; border: 1px solid var(--dl-accent-line); border-radius: 10px; min-height: 44px; }
.dl-muted { color: var(--dl-muted); }
.dl-accent { color: var(--dl-accent); }
.dl-danger { color: var(--dl-red); }
.dl-error-card { border-color: var(--dl-red); }
.q-card.dl-turno { background: var(--dl-accent-soft); }
.dl-divider { border-bottom: 1px solid var(--dl-line); }
.dl-tema { color: var(--dl-accent); min-width: 44px; min-height: 44px; }
.dl-hero-grid { background-image: radial-gradient(var(--dl-dot) 1px, transparent 1px); background-size: 18px 18px; }
.dl-stage-card { border-top: 3px solid #6d3fe6; }
.dl-mobile-dock { position: fixed; bottom: 0; left: 0; right: 0; z-index: 30; background: var(--dl-dock); border-top: 1px solid var(--dl-line); padding-bottom: env(safe-area-inset-bottom); }
[data-dl-tema="oscuro"] .text-primary { color: var(--dl-accent) !important; }
[data-dl-tema="oscuro"] .nicegui-code pre { background: var(--dl-soft); }
@media (min-width: 640px) { .dl-shell { padding: 24px 28px; } }
@media (min-width: 1024px) { .dl-shell { padding: 28px 48px; } }
@media (max-width: 639px) {
  .dl-shell { padding: 12px 14px 92px; }
  .dl-mobile-hide { display: none !important; }
  .q-btn { min-height: 44px; }
  .q-field__control { min-height: 48px; }
}
.dl-topbar > .dl-shell, .dl-shell.dl-backbar { padding-block: 12px; }
"""


def aplicar_tema() -> DarkMode:
    """Aplica la paleta Delta Labs y los estilos responsive de la app."""
    oscuro = ui.context.client.request.cookies.get(COOKIE_TEMA) == 'oscuro'
    tema = 'oscuro' if oscuro else 'claro'
    color = '#14111c' if oscuro else '#f9f9ff'
    ui.colors(primary='var(--dl-primary-bg)', secondary='#6b38d4', accent='var(--dl-accent)',
              dark='var(--dl-surface)', dark_page='var(--dl-bg)',
              positive='#147454', warning='#9a5b00', negative='#b3261e')
    ui.add_head_html(f'<style>{ESTILOS}</style>')
    ui.add_head_html(f'<script>document.documentElement.dataset.dlTema = "{tema}";</script>')
    ui.add_head_html(f'<meta name="theme-color" content="{color}">')
    ui.add_head_html('<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">')
    return ui.dark_mode(oscuro)


def selector_tema(modo: DarkMode) -> None:
    """Cambia el tema de la página y guarda la preferencia en el navegador."""
    def cambiar() -> None:
        modo.toggle()
        tema = 'oscuro' if modo.value else 'claro'
        color = '#14111c' if modo.value else '#f9f9ff'
        ui.run_javascript(
            f'document.documentElement.dataset.dlTema = "{tema}";'
            f'document.querySelector(\'meta[name="theme-color"]\').content = "{color}";'
            f'document.cookie = "{COOKIE_TEMA}={tema}; Path=/; Max-Age=31536000; SameSite=Lax"'
            ' + (location.protocol === "https:" ? "; Secure" : "");'
        )
        actualizar_boton()

    def actualizar_boton() -> None:
        icono = 'light_mode' if modo.value else 'dark_mode'
        texto = 'Cambiar a modo claro' if modo.value else 'Cambiar a modo oscuro'
        boton.props(f'icon={icono} aria-label="{texto}" title="{texto}"')

    boton = ui.button(on_click=cambiar).props('flat round').classes('dl-tema shrink-0')
    actualizar_boton()


def barra_regreso(destino: str, etiqueta: str, modo: DarkMode) -> None:
    with ui.row().classes('dl-shell dl-backbar items-center justify-between gap-2'):
        ui.button(etiqueta, icon='arrow_back', on_click=lambda: ui.navigate.to(destino)).props('flat')
        selector_tema(modo)
