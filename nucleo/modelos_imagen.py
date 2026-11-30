"""Capacidades y tarifas de referencia para el motor de OpenRouter."""

MODELO_POR_DEFECTO = "bytedance-seed/seedream-5-0-flash"
MODELOS_OPENROUTER = {
    MODELO_POR_DEFECTO: {
        "nombre": "Seedream 5.0 Flash", "referencias": 14,
        "precios": {"1K": 0.018, "2K": 0.018},
    },
    "bytedance-seed/seedream-4.5": {
        "nombre": "Seedream 4.5", "referencias": 14,
        "precios": {"1K": 0.04, "2K": 0.04},
    },
    "black-forest-labs/flux-3-image-klein": {
        "nombre": "FLUX 3 Image Klein", "referencias": 10,
        "precios": {"1K": 0.009, "2K": 0.014}, "formato": "png",
    },
}


def resolucion_openrouter(calidad):
    return "1K" if calidad == "low" else "2K"


def precio_openrouter(modelo, calidad):
    return MODELOS_OPENROUTER[modelo]["precios"][resolucion_openrouter(calidad)]
