#!/usr/bin/env python3
import os
import re
import json
import base64
import random
import requests
from io import BytesIO

# Try to import optional packages
try:
    from PIL import Image, ImageDraw, ImageFont, ImageFilter
    HAS_PILLOW = True
except ImportError:
    HAS_PILLOW = False

try:
    from openai import OpenAI
    HAS_OPENAI = True
except ImportError:
    HAS_OPENAI = False

try:
    from scrapegraphai.graphs import SmartScraperGraph
    HAS_SCRAPEGRAPH = True
except ImportError:
    HAS_SCRAPEGRAPH = False

def fetch_linkedin_avatar(linkedin_url):
    if not linkedin_url or "linkedin.com" not in linkedin_url:
        return None
    print(f"🔍 Intentando extraer foto de perfil real desde LinkedIn: {linkedin_url}...")
    
    # Extract username from LinkedIn URL
    username_match = re.search(r'linkedin\.com/in/([^/?#\s]+)', linkedin_url)
    username = username_match.group(1) if username_match else None
    
    # --- STAGE 1: Unavatar.io ---
    if username:
        unavatar_url = f"https://unavatar.io/linkedin/{username}?fallback=false"
        try:
            res = requests.get(unavatar_url, timeout=5)
            if res.status_code == 200:
                return unavatar_url
        except Exception:
            pass
            
    # --- STAGE 2: Microlink API ---
    try:
        microlink_url = f"https://api.microlink.io/?url={linkedin_url}"
        res = requests.get(microlink_url, timeout=5)
        if res.status_code == 200:
            data = res.json()
            img_info = data.get("data", {}).get("image")
            if img_info:
                img_url = img_info.get("url") if isinstance(img_info, dict) else img_info
                if img_url:
                    return img_url
    except Exception:
        pass

    # --- STAGE 3: Direct Scrape fallback ---
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8"
    }
    try:
        res = requests.get(linkedin_url, headers=headers, timeout=5)
        if res.status_code == 200:
            html = res.text
            match = re.search(r'<meta\s+[^>]*property=["\']og:image["\']\s+[^>]*content=["\']([^"\']+)["\']', html, re.IGNORECASE)
            if not match:
                match = re.search(r'<meta\s+[^>]*content=["\']([^"\']+)["\']\s+[^>]*property=["\']og:image["\']', html, re.IGNORECASE)
            if match:
                return match.group(1).replace("&amp;", "&")
            
            # Try twitter:image
            match = re.search(r'<meta\s+[^>]*name=["\']twitter:image["\']\s+[^>]*content=["\']([^"\']+)["\']', html, re.IGNORECASE)
            if match:
                return match.group(1).replace("&amp;", "&")
    except Exception:
        pass

    return None

# Load config
CONFIG_PATH = os.path.join(os.path.dirname(__file__), "config.json")

def load_config():
    with open(CONFIG_PATH, "r") as f:
        return json.load(f)

# Mock data for USS Faculty of Rehabilitation & Quality of Life
MOCK_POSTS = {
    "Tania Gutiérrez": [
        {
            "url": "https://www.linkedin.com/posts/taniagutierrez-uss_rehabilitacion-innovacion-social",
            "text": "En la Facultad de Ciencias de la Rehabilitación y Calidad de Vida de la USS formamos líderes capaces de transformar comunidades mediante innovación social y tecnológica. Integramos investigación de frontera y vinculación con el medio.",
            "tema": "Innovación en Rehabilitación",
            "categoria": "Investigación"
        }
    ],
    "Dr. Álvaro Muñoz": [
        {
            "url": "https://www.linkedin.com/posts/alvaromunoz-uss_10-propuestas-actividad-fisica-chile",
            "text": "Salud en movimiento: Presentamos '10 propuestas para aumentar los niveles de actividad física en Chile'. Un aporte fundamental desde la kinesiología y la política pública para combatir el sedentarismo en el país.",
            "tema": "10 Propuestas Actividad Física",
            "categoria": "Investigación"
        }
    ],
    "Dra. Sandra Castillo": [
        {
            "url": "https://www.linkedin.com/posts/sandracastillo-uss_lactancia-materna-reconocimiento",
            "text": "Muy honrada por el reconocimiento obtenido en el Congreso Internacional de Lactancia Materna por nuestro trabajo sobre el impacto nutricional y la calidad de vida en lactantes. Un premio al esfuerzo de todo el equipo de Nutrición de la USS.",
            "tema": "Premio Lactancia Materna",
            "categoria": "Premio"
        }
    ],
    "Dra. Pamela Valenzuela": [
        {
            "url": "https://www.linkedin.com/posts/pamelavalenzuela-uss_audiology-postgraduate-program",
            "text": "Abiertas las postulaciones para el Magíster Clínico en Audiología y Equilibrio. Un programa semipresencial interdisciplinario diseñado para fonoaudiólogos y profesionales de la rehabilitación.",
            "tema": "Magíster Audiología y Equilibrio",
            "categoria": "Diplomado"
        }
    ]
}

# Helper to round/crop image to circle
def make_circular(img, size):
    img = img.resize((size, size), Image.Resampling.LANCZOS)
    mask = Image.new('L', (size, size), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.ellipse((0, 0, size, size), fill=255)
    output = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    output.paste(img.convert('RGBA'), (0, 0), mask=mask)
    return output

# Helper to load system TrueType fonts for macOS
def load_font(size, bold=False):
    if bold:
        font_paths = [
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
            "/Library/Fonts/Arial Bold.ttf",
            "/System/Library/Fonts/HelveticaNeue.ttc",
            "/System/Library/Fonts/Helvetica.ttc",
            "/System/Library/Fonts/SFNS.ttf"
        ]
    else:
        font_paths = [
            "/System/Library/Fonts/Supplemental/Arial.ttf",
            "/Library/Fonts/Arial.ttf",
            "/System/Library/Fonts/Helvetica.ttc",
            "/System/Library/Fonts/HelveticaNeue.ttc",
            "/System/Library/Fonts/SFNS.ttf"
        ]
    for path in font_paths:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                continue
    return ImageFont.load_default()

# Create a vertical background gradient canvas based on the category color
def generate_gradient_background(color_hex):
    color_hex = color_hex.lstrip('#')
    try:
        color_rgb = tuple(int(color_hex[i:i+2], 16) for i in (0, 2, 4))
    except Exception:
        color_rgb = (27, 58, 92) # Default Navy USS #1B3A5C

    width, height = 1080, 1080
    img = Image.new('RGB', (width, height))
    draw = ImageDraw.Draw(img)

    for y in range(height):
        ratio = y / height
        # Blend color into very dark slate
        r = int(color_rgb[0] * (1 - ratio * 0.7))
        g = int(color_rgb[1] * (1 - ratio * 0.7))
        b = int(color_rgb[2] * (1 - ratio * 0.7))
        draw.line([(0, y), (width, y)], fill=(r, g, b))

    # Add subtle abstract decorative circles
    overlay = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    o_draw = ImageDraw.Draw(overlay)
    o_draw.ellipse([200, -200, 900, 500], outline=(255, 255, 255, 12), width=2)
    o_draw.ellipse([-150, 450, 350, 950], outline=(255, 255, 255, 8), width=1)
    
    return Image.alpha_composite(img.convert('RGBA'), overlay).convert('RGB')

# Composite full glassmorphic news overlay onto background image
def composite_news_card(bg_img, profesor_name, avatar_url, topic_title, categoria, cargo, departamento):
    if not HAS_PILLOW:
        # Text-only fallback if Pillow fails
        buffered = BytesIO()
        bg_img.save(buffered, format="PNG")
        return base64.b64encode(buffered.getvalue()).decode('utf-8')

    # 1. Download/Load profile image
    avatar_raw = None
    if avatar_url:
        try:
            res = requests.get(avatar_url, timeout=5)
            if res.status_code == 200:
                avatar_raw = Image.open(BytesIO(res.content))
        except Exception as e:
            print(f"⚠️ No se pudo descargar el avatar de {profesor_name} para el fondo: {e}")

    # 2. Determine background image
    if avatar_raw:
        # If we have an avatar, use it as blurred background
        canvas_bg = avatar_raw.resize((1080, 1080), Image.Resampling.LANCZOS)
        canvas_bg = canvas_bg.filter(ImageFilter.GaussianBlur(radius=25))
        # Tint with semi-transparent navy/slate overlay
        overlay_tint = Image.new('RGBA', (1080, 1080), (15, 23, 42, 140))
        canvas_bg = Image.alpha_composite(canvas_bg.convert('RGBA'), overlay_tint).convert('RGB')
    else:
        # If no avatar, use the passed bg_img (DALL-E background or gradient)
        canvas_bg = bg_img.resize((1080, 1080), Image.Resampling.LANCZOS)
        overlay_tint = Image.new('RGBA', (1080, 1080), (15, 23, 42, 110))
        canvas_bg = Image.alpha_composite(canvas_bg.convert('RGBA'), overlay_tint).convert('RGB')

    overlay = Image.new('RGBA', (1080, 1080), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # 3. Setup category-specific colors
    cat_lower = (categoria or "").lower()
    if "diplomado" in cat_lower or "docencia" in cat_lower or "magister" in cat_lower:
        highlight_color = (238, 242, 247, 255) # Gris frío #EEF2F7
        text_color = (27, 58, 92, 255)         # Azul marino #1B3A5C
        accent_color = (74, 158, 204, 255)       # Azul claro #4A9ECC
        badge_label = "POSTGRADO"
        watermark_char = "🎓"
    elif "conferencia" in cat_lower or "ponencia" in cat_lower or "charla" in cat_lower or "vinculacion" in cat_lower:
        highlight_color = (74, 158, 204, 255) # Azul claro #4A9ECC
        text_color = (27, 58, 92, 255)         # Azul marino #1B3A5C
        accent_color = (27, 58, 92, 255)         # Azul marino
        badge_label = "VINCULACIÓN"
        watermark_char = "🎤"
    elif "premio" in cat_lower or "reconocimiento" in cat_lower:
        highlight_color = (255, 255, 255, 255) # Blanco #FFFFFF
        text_color = (27, 58, 92, 255)         # Azul marino #1B3A5C
        accent_color = (74, 158, 204, 255)       # Azul claro
        badge_label = "RECONOCIMIENTO"
        watermark_char = "🏆"
    else: # Investigación / Paper
        highlight_color = (27, 58, 92, 255)   # Azul marino #1B3A5C
        text_color = (255, 255, 255, 255)       # Blanco #FFFFFF
        accent_color = (74, 158, 204, 255)       # Azul claro #4A9ECC
        badge_label = "INVESTIGACIÓN"
        watermark_char = "🔬"

    # 4. Draw sharp avatar in the center
    avatar_size = 260
    if avatar_raw:
        avatar_sharp = make_circular(avatar_raw, avatar_size)
    else:
        # Create circular monogram avatar
        avatar_sharp = Image.new('RGBA', (avatar_size, avatar_size), (0, 0, 0, 0))
        av_draw = ImageDraw.Draw(avatar_sharp)
        av_draw.ellipse((0, 0, avatar_size, avatar_size), fill=(27, 58, 92, 255))
        font_initial = load_font(100, bold=True)
        initial = profesor_name[5] if "Dra." in profesor_name or "Dr. " in profesor_name else (profesor_name[0] if profesor_name else "P")
        try:
            bbox_i = av_draw.textbbox((0, 0), initial, font=font_initial)
            w_i = bbox_i[2] - bbox_i[0]
            h_i = bbox_i[3] - bbox_i[1]
        except AttributeError:
            w_i, h_i = font_initial.getsize(initial)
        av_draw.text(((avatar_size - w_i)//2, (avatar_size - h_i)//2 - 10), initial, font=font_initial, fill=(255, 255, 255))

    # Draw circular border overlay
    border_thickness = 6
    border_img = Image.new('RGBA', (avatar_size + border_thickness*2, avatar_size + border_thickness*2), (0, 0, 0, 0))
    border_draw = ImageDraw.Draw(border_img)
    border_draw.ellipse((0, 0, border_img.width, border_img.height), outline=accent_color, width=border_thickness)

    # Paste border and avatar
    av_x = (1080 - avatar_size) // 2
    av_y = 120
    overlay.paste(border_img, (av_x - border_thickness, av_y - border_thickness), mask=border_img)
    overlay.paste(avatar_sharp, (av_x, av_y), mask=avatar_sharp)

    # 5. Draw Professor Name Tag (Highlighter style)
    prof_text = f"{profesor_name} · {cargo or 'Académico'}"
    font_prof = load_font(22, bold=True)
    try:
        bbox_prof = draw.textbbox((0, 0), prof_text, font=font_prof)
        w_prof = bbox_prof[2] - bbox_prof[0]
        h_prof = bbox_prof[3] - bbox_prof[1]
    except AttributeError:
        w_prof, h_prof = font_prof.getsize(prof_text)

    prof_x = (1080 - w_prof) // 2
    prof_y = av_y + avatar_size + 50
    draw.rounded_rectangle([prof_x - 16, prof_y - 8, prof_x + w_prof + 16, prof_y + h_prof + 8], radius=8, fill=(27, 58, 92, 255))
    draw.text((prof_x, prof_y), prof_text, font=font_prof, fill=(255, 255, 255, 255))

    # 6. Draw Category Badge
    font_badge = load_font(18, bold=True)
    badge_text = f" {badge_label} {watermark_char} "
    try:
        bbox_b = draw.textbbox((0, 0), badge_text, font=font_badge)
        w_b = bbox_b[2] - bbox_b[0]
        h_b = bbox_b[3] - bbox_b[1]
    except AttributeError:
        w_b, h_b = font_badge.getsize(badge_text)

    bx = (1080 - w_b) // 2
    by = prof_y + h_prof + 40
    draw.rounded_rectangle([bx - 14, by - 6, bx + w_b + 14, by + h_b + 6], radius=6, fill=accent_color)
    draw.text((bx, by), badge_text, font=font_badge, fill=(27, 58, 92, 255) if accent_color != (27, 58, 92, 255) else (255, 255, 255, 255))

    # 7. Draw Headline with Highlighter strips
    font_headline = load_font(40, bold=True)
    headline_y = by + h_b + 60

    words = topic_title.split()
    lines = []
    current_line = []
    max_w = 850

    for word in words:
        test_line = " ".join(current_line + [word])
        try:
            bbox = draw.textbbox((0, 0), test_line, font=font_headline)
            w = bbox[2] - bbox[0]
        except AttributeError:
            w = font_headline.getsize(test_line)[0]
        if w <= max_w:
            current_line.append(word)
        else:
            lines.append(" ".join(current_line))
            current_line = [word]
    if current_line:
        lines.append(" ".join(current_line))

    padding_x = 24
    padding_y = 12
    line_spacing = 15
    current_y = headline_y

    for line in lines:
        try:
            bbox = draw.textbbox((0, 0), line, font=font_headline)
            w = bbox[2] - bbox[0]
            h = bbox[3] - bbox[1]
        except AttributeError:
            w, h = font_headline.getsize(line)

        lx = (1080 - w) // 2
        rect_x0 = lx - padding_x
        rect_y0 = current_y - padding_y
        rect_x1 = lx + w + padding_x
        rect_y1 = current_y + h + padding_y

        draw.rounded_rectangle([rect_x0, rect_y0, rect_x1, rect_y1], radius=8, fill=highlight_color)
        draw.text((lx, current_y), line, font=font_headline, fill=text_color)

        current_y += h + padding_y * 2 + line_spacing

    final_img = Image.alpha_composite(canvas_bg.convert('RGBA'), overlay)

    buffered = BytesIO()
    final_img.convert('RGB').save(buffered, format="PNG")
    return base64.b64encode(buffered.getvalue()).decode('utf-8')

# Generate mock visual card using gradient and news card compositing
def generate_mock_image(profesor_name, topic_title, color_hex, avatar_url, categoria, cargo, departamento):
    bg_img = generate_gradient_background(color_hex)
    return composite_news_card(bg_img, profesor_name, avatar_url, topic_title, categoria, cargo, departamento)

# Generate image using DALL-E, fallback to alternative models, and composite it
def dalle_generate_base64(client_dalle, model, prompt, profesor_name, avatar_url, topic_title, categoria, cargo, departamento):
    try:
        res = client_dalle.images.generate(
            model=model,
            prompt=prompt,
            n=1,
            size="1024x1024"
        )
        if res.data[0].b64_json:
            raw_b64 = res.data[0].b64_json
        else:
            image_url = res.data[0].url
            img_res = requests.get(image_url)
            raw_b64 = base64.b64encode(img_res.content).decode('utf-8')
            
        dalle_img = Image.open(BytesIO(base64.b64decode(raw_b64)))
        return composite_news_card(dalle_img, profesor_name, avatar_url, topic_title, categoria, cargo, departamento)
    except Exception as e:
        err_str = str(e)
        if "does not exist" in err_str or "not_found" in err_str or "not exist" in err_str or "restricted" in err_str or "invalid_value" in err_str:
            alt_model = "dall-e-3" if model == "dall-e-2" else "dall-e-2"
            print(f"⚠️ El modelo {model} no está disponible para esta clave. Reintentando con {alt_model}...")
            res = client_dalle.images.generate(
                model=alt_model,
                prompt=prompt,
                n=1,
                size="1024x1024"
            )
            if res.data[0].b64_json:
                raw_b64 = res.data[0].b64_json
            else:
                image_url = res.data[0].url
                img_res = requests.get(image_url)
                raw_b64 = base64.b64encode(img_res.content).decode('utf-8')
                
            dalle_img = Image.open(BytesIO(base64.b64decode(raw_b64)))
            return composite_news_card(dalle_img, profesor_name, avatar_url, topic_title, categoria, cargo, departamento)
        else:
            raise e

def main():
    print("🚀 Iniciando pipeline de scraping y generación de la Facultad de Ciencias de la Rehabilitación y Calidad de Vida (USS)...")
    
    try:
        config = load_config()
    except Exception as e:
        print(f"❌ Error al cargar configuración config.json: {e}")
        return

    api_url = config.get("api_url", "http://localhost:8788")
    mock_mode = config.get("mock_mode", True)
    
    # 1. Fetch active profesores from Worker
    print(f"📡 Obteniendo profesores desde {api_url}/api/profesores...")
    try:
        res = requests.get(f"{api_url}/api/profesores")
        if res.status_code != 200:
            print(f"❌ Error al consultar profesores: HTTP {res.status_code}")
            return
        profesores = res.json()
    except Exception as e:
        print(f"❌ No se pudo conectar a la API. Asegúrate de que el Worker de Cloudflare esté corriendo. Error: {e}")
        return

    active_profs = [p for p in profesores if p.get("activo") == 1]
    print(f"✓ Encontrados {len(active_profs)} profesores activos para procesar.")

    for prof in active_profs:
        name = prof["nombre"]
        linkedin_url = prof["linkedin_url"]
        cargo = prof.get("cargo", "Académico")
        departamento = prof.get("departamento", "Kinesiología")
        contexto = prof.get("contexto", "")
        color = prof.get("color", "#002F6C")
        prof_id = prof["id"]
        avatar_url = prof.get("avatar_url")

        # Try to fetch live avatar from public LinkedIn profile
        live_avatar = fetch_linkedin_avatar(linkedin_url)
        if live_avatar:
            print(f"📸 Foto de perfil extraída en tiempo real desde LinkedIn: {live_avatar[:70]}...")
            avatar_url = live_avatar

        print(f"\n--- Procesando a: {name} ---")

        # 2. LinkedIn Scraping Phase
        scraped_text = ""
        source_url = linkedin_url
        tema = "Rehabilitación y Calidad de Vida"
        categoria = "Investigación"

        if mock_mode or not config.get("scrapegraph_api_key"):
            print("💡 Modo MOCK activo o sin clave de ScrapeGraph. Simulando scraping...")
            mock_data = MOCK_POSTS.get(name, [{"url": linkedin_url, "text": "Post default sobre rehabilitación.", "tema": "Rehabilitación USS", "categoria": "Investigación"}])[0]
            scraped_text = mock_data["text"]
            source_url = mock_data["url"]
            tema = mock_data["tema"]
            categoria = mock_data["categoria"]
        else:
            print(f"🔍 Scrapeando LinkedIn URL: {linkedin_url} usando ScrapeGraph AI...")
            if HAS_SCRAPEGRAPH:
                try:
                    graph_config = {
                        "llm": {
                            "api_key": config["openai_api_key"],
                            "model": "openai/gpt-4o",
                        },
                        "verbose": False
                    }
                    smart_scraper = SmartScraperGraph(
                        prompt="Extract the text content of the latest post shared by the user, along with its specific topic.",
                        source=linkedin_url,
                        config=graph_config
                    )
                    scraped_result = smart_scraper.run()
                    scraped_text = scraped_result.get("post_text", "")
                    tema = scraped_result.get("topic", "Rehabilitación")
                except Exception as ex:
                    print(f"⚠️ Error de Scraping con ScrapeGraph: {ex}. Usando mock como fallback.")
                    mock_data = MOCK_POSTS.get(name, [{"url": linkedin_url, "text": "Post de respaldo.", "tema": "Respaldo", "categoria": "Investigación"}])[0]
                    scraped_text = mock_data["text"]
                    tema = mock_data["tema"]
                    categoria = mock_data["categoria"]
            else:
                print("⚠️ Librería scrapegraphai no disponible. Usando simulación.")
                mock_data = MOCK_POSTS.get(name, [{"url": linkedin_url, "text": "Post de respaldo.", "tema": "Respaldo", "categoria": "Investigación"}])[0]
                scraped_text = mock_data["text"]
                tema = mock_data["tema"]
                categoria = mock_data["categoria"]

        print(f"📖 Post original extraído: \"{scraped_text[:60]}...\"")

        # 3. Content Generation Phase (Minimax Text API)
        caption_generado = ""
        image_prompt = ""

        minimax_key = config.get("minimax_api_key")
        minimax_url = config.get("minimax_base_url", "https://api.minimax.io/v1")
        minimax_model = config.get("minimax_text_model", "MiniMax-M3")
        openai_key = config.get("openai_api_key")

        if mock_mode or not minimax_key:
            print("💡 Modo MOCK activo o sin clave de Minimax. Simulando generación...")
            if name == "Tania Gutiérrez":
                caption_generado = "Transformando comunidades mediante innovación y cuidado 🤝✨\n\nNuestra decana Tania Gutiérrez comparte la visión de la Facultad de Ciencias de la Rehabilitación y Calidad de Vida de la USS:\n\nFormamos líderes y profesionales de la salud íntegros en Fonoaudiología, Kinesiología, Nutrición, Actividad Física y Terapia Ocupacional, comprometidos con el impacto social y territorial respaldado por investigación de frontera.\n\nÚnete a nuestra misión de transformar la rehabilitación del país.\n\n#RehabilitacionUSS #CalidadDeVida #InnovacionSocial #USS"
                image_prompt = "A warm modern university campus hall with abstract silhouettes of students in medicine and rehabilitation, navy and gold accents, friendly professional lighting"
                tema = "Innovación en Rehabilitación"
                categoria = "Investigación"
            elif name == "Dr. Álvaro Muñoz":
                caption_generado = "10 propuestas para poner a Chile en movimiento 🏃‍♂️🇨🇱\n\nEl Dr. Álvaro Muñoz, Director de la Escuela de Kinesiología, comparte un aporte fundamental para combatir el sedentarismo nacional:\n\nEl informe '10 propuestas para aumentar los niveles de actividad física en Chile' plantea estrategias clave desde la kinesiología y la docencia para mejorar la salud metabólica de nuestra población.\n\nDesliza para conocer las recomendaciones y lee el paper en nuestro LinkedIn.\n\n#KinesiologiaUSS #ActividadFisica #SaludChile #USS"
                image_prompt = "An outdoor athletic running track field with a modern silver stopwatch on it, golden morning sun lighting, active health concept"
                tema = "10 Propuestas Actividad Física"
                categoria = "Investigación"
            elif name == "Dra. Sandra Castillo":
                caption_generado = "Orgullo académico en Nutrición USS 🏆🍼\n\nFelicitamos a la Dra. Sandra Castillo por el merecido reconocimiento en el Congreso Internacional de Lactancia Materna.\n\nSu labor e investigación de frontera sobre el impacto nutricional infantil y el proyecto de riesgo cardiometabólico CARDIOKIDS en Valdivia continúan elevando los estándares de la salud pediátrica y la calidad de vida familiar.\n\n#NutricionUSS #LactanciaMaterna #CalidadDeVida #OrgulloUSS"
                image_prompt = "An elegant golden award trophy sitting on a polished slate base, soft dark navy and warm gold bokeh lights background"
                tema = "Premio Lactancia Materna"
                categoria = "Premio"
            else:
                caption_generado = "Postgrados con impacto clínico y territorial 🎓👂\n\nLa coordinadora de postgrados Dra. Pamela Valenzuela anuncia las postulaciones para el Magíster Clínico en Audiología y Equilibrio USS.\n\nUn programa semipresencial interdisciplinario de excelencia diseñado para formar a fonoaudiólogos y kinesiólogos en el tratamiento avanzado del equilibrio y la audición humana.\n\nInscripciones abiertas en el link de la bio.\n\n#FonoaudiologiaUSS #PostgradosUSS #AudiologiaYEquilibrio"
                image_prompt = "A modern clean audiology exam room setup, with premium silver tuning forks and hearing measurement instruments, soft corporate design"
                tema = "Magíster Audiología y Equilibrio"
                categoria = "Diplomado"
        else:
            print(f"🧠 Generando caption e imagen con Minimax ({minimax_model})...")
            if HAS_OPENAI:
                try:
                    client = OpenAI(api_key=minimax_key, base_url=minimax_url)
                    system_prompt = (
                        "Eres un redactor experto de la Oficina de Comunicaciones de la Facultad de Ciencias de la Rehabilitación y Calidad de Vida de la USS (Universidad San Sebastián).\n"
                        "Tu labor es escribir publicaciones profesionales pero dinámicas y humanas para Instagram, inspiradas en las actividades, papers, investigaciones, docencia y vinculación con el medio de los profesores.\n"
                        "Debes incorporar la visión institucional: transformación social, vinculación con el medio, rehabilitación clínica e impacto territorial.\n"
                        "IMPORTANTE: Genera contenido propio inspirado en el post original, NUNCA dupliques el texto textualmente (DMCA compliance)."
                    )
                    user_prompt = (
                        f"Profesor original: {name}\n"
                        f"Cargo: {cargo}\n"
                        f"Departamento/Carrera: {departamento}\n"
                        f"Contexto/Bio del profesor: {contexto}\n"
                        f"Texto original del post de LinkedIn:\n\"\"\"\n{scraped_text}\n\"\"\"\n\n"
                        "Genera una respuesta en formato JSON estrictamente estructurado con las siguientes claves:\n"
                        "1. \"caption\": El caption completo redactado para Instagram en español formal, con emojis oportunos y hashtags institucionales (incluyendo #USS y la especialidad).\n"
                        "2. \"image_prompt\": Un prompt muy descriptivo para DALL-E (en inglés) que simbolice conceptualmente el tema, usando tonos corporativos USS (Azul Marino #002F6C, Amarillo #FDB813, Gris Frío #F0F4F8).\n"
                        "3. \"tema\": Un titular de la noticia sumamente corto e impactante (máximo 30-38 caracteres) para imprimir en el visual.\n"
                        "4. \"categoria\": Clasifica el post estrictamente en una de estas 4 categorías según corresponda: 'Investigación', 'Diplomado', 'Conferencia', 'Premio'."
                    )
                    
                    try:
                        response = client.chat.completions.create(
                            model=minimax_model,
                            response_format={"type": "json_object"},
                            messages=[
                                {"role": "system", "content": system_prompt},
                                {"role": "user", "content": user_prompt}
                            ]
                        )
                    except Exception as json_format_err:
                        response = client.chat.completions.create(
                            model=minimax_model,
                            messages=[
                                {"role": "system", "content": system_prompt + " IMPORTANTE: Tu respuesta debe ser estrictamente un objeto JSON válido, sin bloques de código Markdown (sin ```json)."},
                                {"role": "user", "content": user_prompt}
                            ]
                        )
                    
                    raw_content = response.choices[0].message.content.strip()
                    
                    # Strip reasoning tokens if present
                    content = raw_content
                    if "<think>" in content:
                        parts = content.split("</think>", 1)
                        if len(parts) > 1:
                            content = parts[1].strip()
                        else:
                            content = content.replace("<think>", "").strip()
                            
                    # Extract JSON from markdown code block if present
                    if "```json" in content:
                        parts = content.split("```json", 1)
                        content = parts[1].split("```", 1)[0].strip()
                    elif "```" in content:
                        parts = content.split("```", 1)
                        content = parts[1].split("```", 1)[0].strip()
                    else:
                        content = content.strip()
                    
                    gen_data = json.loads(content)
                    caption_generado = gen_data.get("caption", "")
                    image_prompt = gen_data.get("image_prompt", "")
                    tema = gen_data.get("tema", tema)
                    categoria = gen_data.get("categoria", categoria)
                except Exception as e:
                    print(f"❌ Error al consultar Minimax: {e}. Usando mock como fallback.")
                    caption_generado = f"Publicación de la Facultad de Ciencias de la Rehabilitación USS sobre {name}."
                    image_prompt = "Clean rehabilitation care conceptual illustration"
            else:
                print("⚠️ OpenAI SDK no disponible. Usando simulación.")
                caption_generado = f"Publicación de la Facultad de Ciencias de la Rehabilitación USS sobre {name}."
                image_prompt = "Clean rehabilitation care conceptual illustration"

        print(f"✓ Caption generado exitosamente ({len(caption_generado)} caracteres). Categoría: {categoria}")

        # 4. Image Generation Phase (DALL-E with Pillow fallback)
        img_b64 = ""
        if mock_mode or not openai_key:
            print(f"🎨 Creando visual en base64 para: {tema}...")
            img_b64 = generate_mock_image(name, tema, color, avatar_url, categoria, cargo, departamento)
        else:
            print(f"🎨 Generando imagen con DALL-E...")
            if HAS_OPENAI:
                try:
                    client_dalle = OpenAI(api_key=openai_key)
                    model_to_use = config.get("image_model", "gpt-image-2")
                    img_b64 = dalle_generate_base64(client_dalle, model_to_use, image_prompt, name, avatar_url, tema, categoria, cargo, departamento)
                except Exception as e:
                    print(f"⚠️ Falló la generación de DALL-E: {e}. Usando visual de respaldo.")
                    img_b64 = generate_mock_image(name, tema, color, avatar_url, categoria, cargo, departamento)
            else:
                img_b64 = generate_mock_image(name, tema, color, avatar_url, categoria, cargo, departamento)

        # 5. Push to Cloudflare Worker API
        print("📤 Enviando post generado a la API de Cloudflare Worker...")
        payload = {
            "profesor_id": prof_id,
            "fuente_original_url": source_url,
            "fuente_texto_original": scraped_text,
            "tema_inspirado": tema,
            "categoria": categoria,
            "caption_generado": caption_generado,
            "image_base64": img_b64
        }
        
        try:
            post_res = requests.post(f"{api_url}/api/posts", json=payload)
            if post_res.status_code == 200:
                post_data = post_res.json()
                print(f"🎉 ¡Post registrado con éxito! ID asignado: {post_data.get('id')} - Image URL: {post_data.get('image_url')}")
            else:
                print(f"❌ Error al registrar post en API: HTTP {post_res.status_code} - {post_res.text}")
        except Exception as e:
            print(f"❌ Error de red al comunicarse con el Worker: {e}")

    print("\n🏁 Pipeline terminado.")

if __name__ == "__main__":
    main()
