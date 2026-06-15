-- Database schema for USS Facultad de Ciencias de la Rehabilitación y Calidad de Vida Instagram Automation

-- Drop tables if they exist
DROP TABLE IF EXISTS posts;
DROP TABLE IF EXISTS profesores;

-- Create profesores table
CREATE TABLE profesores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    linkedin_url TEXT NOT NULL UNIQUE,
    cargo TEXT DEFAULT 'Académico',
    departamento TEXT DEFAULT 'Rehabilitación y Calidad de Vida',
    contexto TEXT DEFAULT '',
    avatar_url TEXT DEFAULT 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&h=150&fit=crop',
    color TEXT DEFAULT '#002F6C', -- Azul USS
    activo INTEGER DEFAULT 1, -- 0 = Pausado, 1 = Activo
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Create posts table
CREATE TABLE posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profesor_id INTEGER REFERENCES profesores(id),
    fuente_original_url TEXT,
    fuente_texto_original TEXT,
    tema_inspirado TEXT,
    categoria TEXT CHECK(categoria IN ('Investigación', 'Diplomado', 'Conferencia', 'Premio')) DEFAULT 'Investigación',
    caption_generado TEXT NOT NULL,
    image_url TEXT,
    image_key TEXT,
    estado TEXT CHECK(estado IN ('pendiente', 'aprobado', 'descartado', 'publicado')) DEFAULT 'pendiente',
    fecha_programada DATETIME,
    fecha_publicacion DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Insert actual profesores of the USS Faculty
INSERT INTO profesores (nombre, linkedin_url, cargo, departamento, contexto, avatar_url, color, activo) VALUES
('Tania Gutiérrez', 'https://www.linkedin.com/in/taniagutierrez-uss', 'Decana de la Facultad', 'Ciencias de la Rehabilitación', 'Líder en innovación social, tecnología y rehabilitación física interdisciplinaria.', 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&h=150&fit=crop', '#002F6C', 1),
('Dr. Álvaro Muñoz', 'https://www.linkedin.com/in/alvaromunoz-uss', 'Director de Escuela de Kinesiología', 'Kinesiología', 'Especialista en actividad física y kinesiología musculoesquelética. Autor del informe de actividad física en Chile.', 'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=150&h=150&fit=crop', '#FDB813', 1),
('Dra. Sandra Castillo', 'https://www.linkedin.com/in/sandracastillo-uss', 'Académica Investigadora', 'Nutrición y Dietética', 'Investigadora en lactancia materna y nutrición infantil. Lidera el proyecto de riesgo cardiometabólico CARDIOKIDS.', 'https://images.unsplash.com/photo-1594824813573-246434de83fb?w=150&h=150&fit=crop', '#002F6C', 1),
('Dra. Pamela Valenzuela', 'https://www.linkedin.com/in/pamelavalenzuela-uss', 'Coordinadora de Postgrado', 'Fonoaudiología', 'Especialista en audiología y equilibrio. Lidera proyectos de reinserción social juvenil con enfoque interdisciplinario.', 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150&h=150&fit=crop', '#F0F4F8', 1);

-- Insert initial mock posts based on actual USS news/publications
INSERT INTO posts (profesor_id, fuente_original_url, tema_inspirado, categoria, caption_generado, estado, fecha_programada) VALUES
(1, 'https://www.linkedin.com/posts/taniagutierrez-uss_rehabilitacion-innovacion-social', 'Mensaje de la Decana', 'Investigación', 'Un mensaje de nuestra decana Tania Gutiérrez: En la Facultad de Ciencias de la Rehabilitación y Calidad de Vida de la USS formamos líderes capaces de transformar comunidades mediante innovación social y tecnológica. Integramos investigación de frontera y vinculación con el medio.', 'pendiente', NULL),
(2, 'https://www.linkedin.com/posts/alvaromunoz-uss_10-propuestas-actividad-fisica-chile', '10 Propuestas Actividad Física', 'Investigación', 'Salud en movimiento: El director de la Escuela de Kinesiología, Dr. Álvaro Muñoz, presenta "10 propuestas para aumentar los niveles de actividad física en Chile". Un aporte fundamental desde la kinesiología y la política pública para combatir el sedentarismo en el país.', 'pendiente', NULL),
(3, 'https://www.linkedin.com/posts/sandracastillo-uss_lactancia-materna-reconocimiento', 'Premio Lactancia Materna', 'Premio', 'Orgullo USS: La Dra. Sandra Castillo obtiene un importante reconocimiento en el Congreso Internacional de Lactancia Materna por su investigación de frontera sobre nutrición y calidad de vida en la primera infancia. ¡Nuestras felicitaciones por este gran logro académico!', 'aprobado', '2026-06-15 10:00:00'),
(4, 'https://www.linkedin.com/posts/pamelavalenzuela-uss_audiology-postgraduate-program', 'Magíster Audiología y Equilibrio', 'Diplomado', 'Especialización clínica: La coordinadora de postgrado Dra. Pamela Valenzuela anuncia las postulaciones para el Magíster Clínico en Audiología y Equilibrio. Un programa interdisciplinario diseñado para transformar la rehabilitación auditiva.', 'pendiente', NULL);
