# Automatización de Instagram · Facultad de Ciencias de la Rehabilitación y Calidad de Vida (USS)

Este proyecto automatiza el pipeline de publicación del Instagram de la Facultad de Ciencias de la Rehabilitación y Calidad de Vida de la Universidad San Sebastián (USS), alimentándose de las actividades académicas y publicaciones profesionales compartidas por sus profesores en LinkedIn.

---

## 🚀 Arquitectura del Pipeline

El sistema funciona en las siguientes etapas integradas:
1. **Scraping de LinkedIn:** Monitorea los perfiles LinkedIn de los profesores activos registrados en la base de datos.
2. **Clasificación y Caption (LLM):** Clasifica la publicación en una de cuatro categorías de la facultad (`Investigación`, `Diplomado`, `Conferencia`, `Premio`) y redacta el copy de Instagram en español formal usando **Minimax** (`MiniMax-M3`).
3. **Generación de Imagen:** Genera un visual de fondo conceptual con **OpenAI DALL-E** (`gpt-image-2`).
4. **Composición de Diseño (Pillow):** Superpone un diseño de tarjeta institucional "News Card" de estilo esmerilado que incluye la categoría, el titular, el avatar del docente y su respectivo cargo y departamento.
5. **Worker API & Base de Datos:** Los posts se guardan en estado "pendiente" en la base de datos Cloudflare D1 local y las imágenes en Cloudflare R2.
6. **Dashboard Interactivo:** Un panel web local en Vite permite revisar, editar, rechazar o aprobar en masa (patrón de mosaico) las publicaciones antes de que se envíen a Instagram Business mediante Make.com.

---

## 🛠️ Requisitos e Instalación

### 1. Requisitos Previos
* Node.js (v18 o superior)
* Python 3 y pip

### 2. Configurar el Backend (Cloudflare Workers + D1 + R2)
1. Ve al directorio `backend/`:
   ```bash
   cd backend
   npm install
   ```
2. Inicializa la base de datos D1 local desde la carpeta raíz:
   ```bash
   npx wrangler d1 execute linkedin-instagram-db --local --file=schema.sql
   ```
3. Ejecuta el backend local de Wrangler:
   ```bash
   npx wrangler dev --port 8788
   ```

### 3. Configurar el Frontend (Vite Dashboard)
1. Ve al directorio `frontend/`:
   ```bash
   cd frontend
   npm install
   ```
2. Ejecuta el servidor de desarrollo de Vite:
   ```bash
   npm run dev
   ```
   El panel estará disponible en [http://localhost:3000](http://localhost:3000).

### 4. Configurar el Scraper (Python)
1. Ve al directorio `scraper/`:
   ```bash
   cd scraper
   pip install -r requirements.txt
   ```
2. Crea el archivo `config.json` basándote en la plantilla `config.json.template` e ingresa tus credenciales de API para OpenAI y Minimax:
   ```bash
   cp config.json.template config.json
   ```
3. Ejecuta el pipeline de scraping y generación:
   ```bash
   python3 scrape_and_gen.py
   ```

---

## 🎨 Paleta de Colores y Plantillas USS

El feed se compone automáticamente en un **patrón de mosaico** visual basado en cuatro categorías fijas:
* **Investigación:** Fondo Azul USS (`#002F6C`), acento dorado (`#FDB813`) y marca de agua sutil de microscopio.
* **Diplomados y Magísteres:** Fondo Gris Frío USS (`#F0F4F8`), acento azul y marca de agua de birrete.
* **Conferencias:** Fondo Azul Medio (`#003B80`), acento dorado y marca de agua de micrófono.
* **Premios y Reconocimientos:** Fondo Blanco (`#F8F9FA`), acento azul y marca de agua de trofeo.

---

## 🔒 Licencia
Este proyecto es de uso exclusivo e institucional para la Universidad San Sebastián.
